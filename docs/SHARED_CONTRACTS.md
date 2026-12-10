# Nexus Sentinel — Shared Contracts (Phase 02)

Team Nexus-Aura · Night Watch (RUET CSE Fest 2K27)

This document is the **authoritative handshake** between `feature/ai-decision-engine`
(Tanim) and `feature/core-banking-engine` (Member 02). Types and service
signatures live in code under `src/common/`; this file records ownership,
behaviour and open specification gaps.

Official sources override this document:

| Source | Role |
| --- | --- |
| `reference/Night_Watch_Problem_Statement.pdf` | API, events, responses, bank mechanics |
| `reference/Night_Watch_Rule_Language.pdf` | AST, operators, facts, features, compile failure |
| `reference/Night_Watch_Night_0.json` | Practice fixture only — never hardcode into production |

---

## 1. Module ownership

| Owner | Modules | Later phases |
| --- | --- | --- |
| Tanim | `compiler`, `rules`, `features`, `decide`, `infrastructure/openai`, app bootstrap | 04, 05, 06; integration/deployment |
| Member 02 | `validation`, `sessions`, `sequencer`, `ledger`, `infrastructure/storage` | 03, 09, 07, 08 |
| Both | `src/common/**`, contracts, tests, integration | 02 (this), 10, 11, 12 |

**Rule:** do not redefine types from `src/common/types` or interfaces from
`src/common/contracts` on a feature branch. Change them on `main` (or a
shared PR) first.

---

## 2. Type modules

| Path | Contents |
| --- | --- |
| `src/common/constants/enums.ts` | Decisions, reasons, rails, entry modes, verdicts, segments, age bands, hold statuses |
| `src/common/constants/event-types.ts` | Closed list of 15 event `type` values |
| `src/common/constants/event-groups.ts` | Money-in / money-out groupings |
| `src/common/constants/protocol.ts` | HTTP / timing protocol constants |
| `src/common/types/event.types.ts` | Envelope, blocks, `SessionConfig`, discriminated `Event` union, money helpers |
| `src/common/types/rule.types.ts` | `RawRuleset`, recursive `Condition`, `CompiledRuleset`, `FactMap`, `RuleResult` |
| `src/common/types/response.types.ts` | `DecideResponse`, `ErrorResponse`, `HttpResult`, `ACK_RESPONSE` |
| `src/common/types/session.types.ts` | `SessionState`, `SessionSnapshot`, holds, fraud, pending, cached responses |
| `src/common/contracts/services.ts` | Nine service interfaces + `LedgerPrecheckResult` |

JSON field names and enum literals match the PDFs exactly (snake_case on the
wire). TypeScript uses the same property names.

**Numeric semantics:** amounts, balances, averages and feature integers are
whole numbers that may exceed 32 bits. Represented as JavaScript `number`
(JSON integer / IEEE double). Supported range: safe integers through
`Number.MAX_SAFE_INTEGER` (2⁵³ − 1). No bitwise truncation.

**Optional / nullable:**

- `memo` — absent or `null` allowed on `TRANSFER` / `MFS_CASHOUT`.
- `counterparty.first_seen` — key required; value `YYYY-MM-DD` or `null`.
- Unlisted fields on events may appear; ignore them (PS §7.2).
- `balance_after` — money only; omit or `null` otherwise.
- `facts` — omit or `{}` when the rule engine was not reached.

---

## 3. Event contract

`Event` is a discriminated union on `type`. After `validateStructure`, callers
use `Event`, not a loose bag of optional fields.

`SESSION_START.config` includes `rules` (PS §7.7). `RULES_UPDATE` carries a
complete replacement `rules` ruleset (RL §1).

Money helpers: `isMoneyInEvent`, `isMoneyOutEvent`, `isMoneyEvent`.

---

## 4. Rule AST contract

Input: `RawRuleset` (`version`, `default`, `rules[].{id,priority,enabled,text}`).

Compiled: `CompiledRuleset` with recursive `Condition`
(`fact/op/value` | `all` | `any` | `not`) and `RuleOutcome`
(`decision`, `reason`, `freeze`).

Official RL §1.1 compiled shape is `{id, when, then, stop}`. We **also**
preserve `priority` and `enabled` on `CompiledRule` so evaluation does not
need a second metadata map.

Compiler cache keys must include `COMPILER_SPEC_VERSION` and rule text.

---

## 5. Session state contract

`StorageService` holds `Map<session_id, SessionState>`.

`SessionSnapshot` is the read-only view for Features and Rules. Ledger,
Sequencer and Sessions mutate `SessionState`.

Factories: `createSessionState`, `toSessionSnapshot` in
`src/infrastructure/storage/session.store.ts`.

Cached responses store HTTP status + body + payload hash for exact duplicate
replay (including cached `422`). Pending deliveries buffer future seqs;
waiter promises stay inside the sequencer implementation.

---

## 6. Service interfaces

Defined in `src/common/contracts/services.ts`. Concrete Nest providers
`implement` them; stubs still throw until the owning phase.

### ValidationService (Member 02 · Phase 09)

| Method | Returns / throws |
| --- | --- |
| `validateStructure(raw)` | `Event` or `400` `MALFORMED_JSON` / `MISSING_FIELD` / `INVALID_FIELD` / `UNKNOWN_TYPE` |
| `validateContext(event, session)` | void or `400` `UNKNOWN_SESSION` / `UNKNOWN_ACCOUNT` |

No state mutation. Does not consume `seq`.

### SessionsService (Member 02 · Phase 03)

| Method | Behaviour |
| --- | --- |
| `create(sessionId, config)` | Opening accounts from config; no compile |
| `get` / `snapshot` / `has` / `end` | Lifecycle accessors |

### StorageService (Member 02 · Phase 03)

| Method | Behaviour |
| --- | --- |
| `get` / `create` / `has` / `remove` / `size` | In-memory registry only |

### CompilerService (Tanim · Phase 04)

| Method | Behaviour |
| --- | --- |
| `compile(ruleset, deadline)` | `Promise<CompiledRuleset>` or `422 COMPILATION_FAILED` |

`deadline` is absolute epoch ms (request budget). Atomic success/failure.
AI for compilation only.

### FeaturesService (Tanim · Phase 06)

| Method | Behaviour |
| --- | --- |
| `resolve(event, snapshot, requestedFacts)` | `FactMap`; unknown → `null`; no mutation |

### RulesService (Tanim · Phase 05)

| Method | Behaviour |
| --- | --- |
| `evaluate(compiled, factResolver)` | `RuleResult`; no banking mutation |

### LedgerService (Member 02 · Phase 07)

| Method | Behaviour |
| --- | --- |
| `precheck(event, snapshot)` | Steps 1–3 / classify; no mutation |
| `apply(event, outcome, state)` | Steps 5–7 via `LedgerApplyInput`; mutates once |
| `verdict(event, state)` | PS §10.4; mutates; returns ACK body |

Hold-capacity override (step 5) must run exactly once — either in Decide
before `apply`, or inside `apply`. Phase 07/10 pick one and keep it.

### SequencerService (Member 02 · Phase 08)

| Method | Behaviour |
| --- | --- |
| `submit(event, process)` | Order, gap, duplicates, cache; returns `HttpResult` |

Never hold the session mutation lock while waiting on a gap timer.

### DecideService (Tanim · Phase 10 wiring)

| Method | Behaviour |
| --- | --- |
| `decide(raw)` | Orchestrates the above; returns `HttpResult` |

**History + response cache:** Sequencer owns response cache and seq admission.
Ledger owns money mutation. Decide commits history once after a successful
process callback (agree in Phase 10: Decide calls into Sessions/Storage to
append history after ledger/compile paths). Do not double-write.

---

## 7. Error and HTTP behaviour

| Status | Code | Consumes seq? | Mutates? |
| --- | --- | --- | --- |
| 400 | `MALFORMED_JSON`, `MISSING_FIELD`, `INVALID_FIELD`, `UNKNOWN_TYPE`, `UNKNOWN_SESSION`, `UNKNOWN_ACCOUNT` | No | No |
| 409 | `PAYLOAD_MISMATCH`, `STALE_SEQ` | N/A (already past / conflict) | No new apply |
| 422 | `COMPILATION_FAILED` | **Yes** | Config/accounts kept; rules per RL §1.8 |

Body is exactly `{ "error": "<CODE>" }`. Fastify malformed JSON maps to
`MALFORMED_JSON`.

Non-money success: `ACK_RESPONSE`.
Money success: `DecideResponse` with `explanation` required (unscored).

---

## 8. Provisional design assumptions (not official)

Documented here because the PDFs are silent or incomplete. Seek organizer
clarification when possible; never present these as official rules.

1. **Multi-match decision aggregation.** Provisional: `DECLINE > HOLD > APPROVE`.
   Reason codes in evaluation order with stable first-seen deduplication.
   Freeze when the **final** decision is `DECLINE` and any matched DECLINE
   rule has `freeze: true`.

2. **Payload equality.** Structural comparison via stable canonical JSON
   (sorted object keys; arrays ordered; `null` ≠ absent). Design choice to
   implement “same payload” (PS §6).

3. **Gap timer reset.** When a buffered future seq arrives while waiting on a
   missing predecessor, precise timer-reset behaviour is underspecified.
   Implementation will be documented in Phase 08 and tested with waves.

4. **Failed SESSION_START rules.** RL §1.8: night exists with config/accounts
   and “no rules” — events reaching the engine get the ruleset **default**.
   We store `compiled_rules: null` and treat default as
   `{ decision, reason }` from the failed input ruleset when available;
   otherwise document the fallback chosen in Phase 04/10.

5. **Who appends history.** Decide orchestrator appends once after processing;
   Sequencer does not re-apply duplicates into history.

---

## 9. What Phase 02 does *not* include

- Full validation, sequencing, ledger, compiler, features or rules logic
- Database / Prisma / Redis
- Hardcoded Night 0 answers or configs
- Fake successful `/decide` responses (stubs still throw)
- Parallel redefinition of these types on feature branches

---

## 10. Verification (Phase 02 exit)

Run from repo root:

```bash
npm run build
npm run lint
npm test
npm run test:e2e
```

Report actual results in the Phase 02 completion note. Do not claim pass
without executing the commands.
