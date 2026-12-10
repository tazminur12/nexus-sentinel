# Nexus Sentinel — API Contract (Phase 09)

Sources of truth: `reference/Night_Watch_Problem_Statement.pdf` (§5, §7, §8, §10) and `reference/Night_Watch_Rule_Language.pdf` (§1.1, §1.8).

---

## 1. Endpoints

| Method | Path | Success Status | Response |
| --- | --- | --- | --- |
| `GET` | `/health` | `200` | `{"status":"ok"}` |
| `POST` | `/decide` | `200` | Synchronous JSON decision response |

No URL prefix, no authentication, no callbacks or polling. Per-request `/decide` budget is **8 seconds** (including compilation and out-of-order waiting).

---

## 2. Request Validation Pipeline

Validation is strictly separated into two stages in [validation.service.ts](file:///d:/Projects/nexus-sentinel/src/modules/validation/validation.service.ts) and [event.schemas.ts](file:///d:/Projects/nexus-sentinel/src/modules/validation/event.schemas.ts):

1. **Structural validation (`validateStructure(raw)`)** — runs before any session mutation or sequencing:
   - Verifies body is a plain JSON object (`400 MALFORMED_JSON` otherwise).
   - Verifies `type` is present/non-null (`400 MISSING_FIELD`), a string (`400 INVALID_FIELD`), and one of the 15 official `EVENT_TYPES` (`400 UNKNOWN_TYPE`).
   - Validates against the centralized Ajv schema for that `type` with `coerceTypes: false`, `useDefaults: false`, `removeAdditional: false`, and `additionalProperties: true` (unlisted fields are preserved for canonical payload hashing and ignored by rules, per PS §7.2).
   - Maps Ajv `required` failures and required fields set to `null` to `400 MISSING_FIELD` (PS §8.4).
   - Runs semantic validators for safe integers (`Number.isSafeInteger`, supporting >32-bit amounts/balances up to `2^53 - 1`), real calendar dates (`YYYY-MM-DD`, rejecting impossible dates like `2026-02-30`), and strict ISO-8601 timestamps with valid date/time/offset components.

2. **Contextual validation (`validateContext(event, session)`)** — state-dependent, non-mutating:
   - If `session === null`: only `SESSION_START` with `seq === 1` is permitted; any other type fails with `400 UNKNOWN_SESSION`, and `SESSION_START` with `seq !== 1` fails with `400 INVALID_FIELD`.
   - If `session !== null`:
     - `SESSION_START` at `seq === 1` passes through so the sequencer can replay cached responses or return `409 PAYLOAD_MISMATCH`.
     - Money events (`SALARY_CREDIT`, `REMITTANCE_IN`, `TRANSFER`, `MFS_CASHOUT`, `CARD_TXN`, `BILL_PAY`) must reference an `account_id` declared in `config.accounts` (`400 UNKNOWN_ACCOUNT` otherwise).
     - `TRANSFER` with `rail === "INTERNAL"` must also reference a `counterparty.account_id` in `config.accounts` (`400 UNKNOWN_ACCOUNT` otherwise).

---

## 3. Supported Event Types (PS §7.3)

Every event requires the envelope: `session_id` (non-empty string), `seq` (safe integer ≥ 1), `type`, `ts` (timestamp), `received_at` (timestamp).

| `type` | Additional Required Fields | Optional / Nullable |
| --- | --- | --- |
| `SESSION_START` | `config` (`night_start`, `night_end`, `hold_capacity_per_hour`, `gap_timeout_ms`, `accounts[]`, `rules`) | — |
| `SESSION_END` | *(none)* | — |
| `RULES_UPDATE` | `rules` (`version`, `default.{decision,reason}`, `rules[]`) | — |
| `ANALYST_VERDICT` | `ref_seq`, `verdict` (`FRAUD`/`LEGIT`) | — |
| `BENEFICIARY_ADD` | `customer`, `beneficiary` | — |
| `BILL_PAY` | `customer`, `account_id`, `amount`, `biller_category` | — |
| `CARD_TXN` | `customer`, `account_id`, `amount`, `card_id`, `merchant`, `entry_mode` (`ONLINE`/`POS`) | — |
| `DEVICE_CHANGE` | `customer`, `old_device_id`, `new_device_id` | — |
| `LOGIN` | `customer`, `device_id`, `geo`, `success` (boolean) | — |
| `MFS_CASHOUT` | `customer`, `account_id`, `amount`, `agent_id`, `geo` | `memo` (absent, `null`, or string) |
| `PASSWORD_RESET` | `customer`, `device_id`, `method` | — |
| `REMITTANCE_IN` | `customer`, `account_id`, `amount`, `source_country` | — |
| `SALARY_CREDIT` | `customer`, `account_id`, `amount`, `source` | — |
| `SIM_SWAP` | `customer` | — |
| `TRANSFER` | `customer`, `account_id`, `amount`, `rail` (`NPSB`/`BEFTN`/`RTGS`/`INTERNAL`), `device_id`, `geo`, `counterparty` (`first_seen` key required, `YYYY-MM-DD` or `null`) | `memo` (absent, `null`, or string) |

---

## 4. Official Error Responses (PS §8.4)

Every error response has **exact body** `{"error":"<CODE>"}` — never NestJS's default `{ statusCode, message, error }` object and never stack traces or secrets. Configured via `configureApiErrorHandling(app)` in [api-exception.filter.ts](file:///d:/Projects/nexus-sentinel/src/common/filters/api-exception.filter.ts) and wired in [main.ts](file:///d:/Projects/nexus-sentinel/src/main.ts).

| HTTP Status | Error Code | Trigger | Consumes `seq`? | Mutates State? |
| --- | --- | --- | --- | --- |
| `400` | `MALFORMED_JSON` | Invalid JSON syntax (Fastify `FST_ERR_CTP_INVALID_JSON_BODY` / `FST_ERR_CTP_EMPTY_JSON_BODY` / `FST_ERR_CTP_INVALID_MEDIA_TYPE`), or JSON value is not an object | No | No |
| `400` | `MISSING_FIELD` | Required field is absent or `null` (except nullable `memo` and `counterparty.first_seen`) | No | No |
| `400` | `INVALID_FIELD` | Wrong JSON type (no coercion), non-integer/non-positive amount, invalid enum, invalid timestamp/date, unsafe integer | No | No |
| `400` | `UNKNOWN_TYPE` | `type` string is not one of the 15 official event types | No | No |
| `400` | `UNKNOWN_SESSION` | No `SESSION_START` has initialized `session_id` | No | No |
| `400` | `UNKNOWN_ACCOUNT` | Money `account_id` or `INTERNAL` transfer `counterparty.account_id` not in `config.accounts` | No | No |
| `409` | `PAYLOAD_MISMATCH` | Same `seq` already seen (buffered, in-flight, or finished) with a different canonical payload | N/A | No |
| `409` | `STALE_SEQ` | Event arrives after its `seq` was skipped on `gap_timeout_ms` expiry | N/A | No |
| `422` | `COMPILATION_FAILED` | Valid `SESSION_START` or `RULES_UPDATE` ruleset failed compilation (RL §1.8) | **Yes** (cached) | Keeps config/accounts on start; keeps previous rules on update |

### Error Precedence

1. Fastify JSON parsing / body is plain object → `400 MALFORMED_JSON`
2. `type` field missing/null (`MISSING_FIELD`), non-string (`INVALID_FIELD`), or unknown (`UNKNOWN_TYPE`)
3. Ajv schema & null-required check (`MISSING_FIELD` prioritized over `INVALID_FIELD`)
4. Semantic validators (safe integers, strict timestamps, calendar dates → `INVALID_FIELD`)
5. Contextual checks (`UNKNOWN_SESSION`, `SESSION_START` seq 1, `UNKNOWN_ACCOUNT`)
6. Sequencer admission (`PAYLOAD_MISMATCH`, `STALE_SEQ`)
7. Compilation (`COMPILATION_FAILED`)
