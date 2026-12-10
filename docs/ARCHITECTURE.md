# Nexus Sentinel — Architecture

Team Nexus-Aura · Night Watch (RUET CSE Fest 2K27, Mission 01)

A modular monolith. One NestJS process, Fastify adapter, in-memory state
isolated per `session_id`, no database, no cache, no queue. The service must
answer `POST /decide` within 8 seconds while several nights run in parallel,
so everything that a decision needs is in one process and in memory.

## 1. Request flow

```mermaid
flowchart TD
  Grader["Grader<br/>GET /health, POST /decide"] --> Fastify["Fastify adapter<br/>0.0.0.0:PORT"]
  Fastify --> Filter["ApiExceptionFilter<br/>maps errors to §8.4"]
  Filter --> Health["HealthController<br/>GET /health"]
  Filter --> Decide["DecideController<br/>POST /decide"]
  Decide --> Validation["ValidationService<br/>§7 schema, §8.4 codes"]
  Validation --> Sequencer["SequencerService<br/>seq order, gap timeout,<br/>duplicates, stale seqs"]
  Sequencer --> Sessions["SessionsService<br/>night config and accounts"]
  Sessions --> Ledger["LedgerService<br/>balances, holds, freezes"]
  Ledger --> Features["FeaturesService<br/>f.* keywords and built-in facts"]
  Features --> Rules["RulesService<br/>evaluate live ruleset"]
  Rules --> Compiler["CompilerService<br/>spoken rules to exact rules"]
  Compiler --> OpenAI["OpenAiService<br/>AI for compilation only"]
  Storage["StorageService<br/>session-isolated in-memory state"] --- Sessions
  Storage --- Ledger
  Storage --- Sequencer
```

The four capability modules (`decide`, `compiler`, `rules`, `features`) are
wired into the root module; `storage` and `openai` are infrastructure that the
capability modules depend on.

## 2. Module layout

```
src/
├── app.module.ts              root module, wires everything
├── main.ts                    bootstrap: Fastify + config + filters + listen
├── config/
│   ├── app.config.ts          typed AppConfig, pure function of the environment
│   └── configuration.ts       Nest config factory (namespace "app")
├── common/
│   ├── constants/
│   │   ├── event-types.ts     the 15 event types of §7.3
│   │   ├── enums.ts           decisions, reason codes, rails, entry modes, verdicts
│   │   ├── event-groups.ts    money-in / money-out / outgoing payment groupings
│   │   └── protocol.ts        grader-facing statuses and timing limits
│   ├── types/
│   │   ├── event.types.ts     request, response and error shapes
│   │   └── rule.types.ts      the exact rule language of §1.1
│   ├── utils/
│   │   ├── time.ts            Dhaka clock, timestamp parsing, calendar days
│   │   ├── hash.ts            canonical JSON + payload hash for PAYLOAD_MISMATCH
│   │   └── misc.ts            small shared helpers
│   └── filters/
│       └── api-exception.filter.ts   errors to the §8.4 body
├── infrastructure/
│   ├── openai/                OpenAI SDK client (compilation only)
│   └── storage/               in-memory, session-isolated state
└── modules/
    ├── health/                GET /health
    ├── decide/                POST /decide and the decision pipeline
    ├── validation/            request schema and §8.4 error codes
    ├── sessions/              night lifecycle and isolation
    ├── sequencer/             ordering, gap timeout, duplicates, stale seqs
    ├── ledger/                balances, holds, freezes, analyst verdicts
    ├── features/              the f.* keyword table and built-in facts
    ├── rules/                 evaluation of the live ruleset
    └── compiler/              spoken rules to the exact rule language
```

**Dependency rule.** `common/` and `infrastructure/` never import from
`modules/`. Capability modules import from `common/` and `infrastructure/`.
Modules talk to each other through the Nest DI graph, not by importing
another module's internals.

## 3. The state model

```mermaid
flowchart LR
  subgraph StorageService["StorageService - registry by session_id"]
    S1["SessionStore S-014"]
    S2["SessionStore S-115"]
  end
  S1 --> R["responses by seq<br/>(idempotent replay)"]
  S1 --> P["payload hash by seq<br/>(PAYLOAD_MISMATCH)"]
  S1 --> A["abandoned seqs<br/>(STALE_SEQ)"]
  S1 --> H["event history<br/>in seq order"]
  S1 --> B["balances, holds,<br/>freezes, fraud payees"]
```

One `session_id` is one simulated night. Nights are fully isolated: nothing
carries over from one to another (Problem Statement §5). Several nights run
in parallel, so the registry is keyed by `session_id` and every mutable
structure lives inside the night's own store.

## 4. Decision pipeline

The pipeline follows Problem Statement §10.2 exactly. The first step that
produces a response ends the pipeline, except that steps 5–7 always follow
step 4.

```mermaid
flowchart TD
  Event["Money-out event"] --> S1{"1. Money coming in?"}
  S1 -->|yes| Credit["Credit, APPROVE, [NONE]"]
  S1 -->|no| S2{"2. Account frozen?"}
  S2 -->|yes| DeclineFrozen["DECLINE, ACCOUNT_FROZEN"]
  S2 -->|no| S3{"3. Balance < amount?"}
  S3 -->|yes| DeclineFunds["DECLINE, INSUFFICIENT_FUNDS"]
  S3 -->|no| S4["4. Evaluate live ruleset"]
  S4 --> S5{"5. HOLD, capacity used up?"}
  S5 -->|yes| ApproveCap["APPROVE, HOLD_CAPACITY_EXCEEDED"]
  S5 -->|no| S6{"6. DECLINE with freeze?"}
  S6 -->|yes| Freeze["Add FREEZE action, freeze account"]
  S6 -->|no| S7["7. Apply money effect,<br/>set balance_after, store response"]
  Credit --> S7
  DeclineFrozen --> S7
  DeclineFunds --> S7
  ApproveCap --> S7
  Freeze --> S7
```

Non-money events skip the whole pipeline and answer exactly
`{"decision":"ACK","reason_codes":["NONE"],"matched_rules":[],"actions":[]}`.

## 5. Where AI is used, and where it is not

```mermaid
flowchart LR
  subgraph AI["AI boundary - CompilerService"]
    Text["Rule text in English"] --> Prompt["Prompt + keyword table<br/>+ section 1.7 conventions"]
    Prompt --> Model["OpenAI model"]
    Model --> Json["Exact rule JSON"]
    Json --> Validate["Validate against the<br/>§1 grammar and the keyword table"]
  end
  Validate -->|valid| Rules["RulesService<br/>deterministic evaluation"]
  Validate -->|invalid| Retry["Retry once with<br/>the validation errors"]
  Retry --> Model
  Retry -->|still invalid| Fail["422 COMPILATION_FAILED"]
```

**AI compiles rules; it never decides transactions.** The compiled ruleset is
plain data, and evaluating it is deterministic code. That split is what makes
the engine auditable and fast enough for the 8-second budget.

A ruleset that will not compile is answered `422 COMPILATION_FAILED` — never a
guessed rule. Per Rule Language §1.8, a failed `SESSION_START` leaves the
night with its config and accounts but no rules (events get the default), and
a failed `RULES_UPDATE` leaves the previous ruleset in force. A `422` still
takes its seq's turn, and a duplicate of it gets the same `422`.

## 6. Where the money lives

| Concern | Rule | Source |
| --- | --- | --- |
| Opening balance | `config.accounts[].balance` at `SESSION_START` | §10.1 |
| Available balance | What is left after every approved debit, every reserved hold and every credit | §10.1 |
| `APPROVE` (money out) | Debits the amount | §10.1 |
| `HOLD` | Reserves the amount; lowers the available balance until an analyst decides | §10.1 |
| `DECLINE` | Changes nothing | §10.1 |
| Money in | Always credited, even into a frozen account | §10.1, §10.5 |
| `INTERNAL` transfer | Approved credits the receiver at once; held credits it only on `LEGIT` | §10.1, §10.4 |
| `FRAUD` verdict | Releases the reserved amount; marks the payee as a confirmed fraudster | §10.4 |
| `LEGIT` verdict | Captures the reservation | §10.4 |
| Freeze | Lasts the rest of the night; later money-out events decline, money in still credits | §10.5 |
| Hold capacity | `hold_capacity_per_hour` holds per Dhaka hour; only final HOLDs use it; capacity does not return within that hour | §10.3 |

**Concurrency.** Up to about 30 requests arrive at once (§6.2). The money
effect is serialised per `account_id`: the balance check, the decision and the
apply run under one lock for that account, so two requests can never spend the
same Taka. Different accounts remain concurrent.

## 7. Ordering, duplicates and gaps

The delivery is messy (§3): events arrive late, twice, out of order, or never.

- **`seq` is the identity.** `ts` is strictly increasing with `seq`; a higher
  `seq` always happened later. `received_at` carries no order and is used by
  neither a rule nor a pipeline step.
- **Process in `seq` order, never arrival order.** The sequencer gates
  admission: an event waits until every lower `seq` has been processed.
- **Gap timeout.** When a `seq` is missing, the night waits
  `config.gap_timeout_ms` and then gives that seq up. A late copy arriving
  afterwards is answered `409 STALE_SEQ`. The timeout comes from the session
  config — it is never a constant in the code.
- **Duplicates.** A duplicate delivery is answered with exactly the response
  given the first time, even if the rules changed in between. The stored
  response is replayed verbatim.
- **Payload mismatch.** The same `seq` with a different payload is
  `409 PAYLOAD_MISMATCH`. Payloads are compared by a canonical JSON hash, so
  key order never matters.

## 8. Facts and features

The keyword table (Rule Language §2) is the single source of truth for what a
rule may read. It is transcribed once into a declarative table — event-type
groupings, key field, counted types, window, whether the current event counts,
and the value when nothing counts — and each feature is a generic computation
over that table rather than hand-written logic.

The rules that govern every feature (§1.6):

1. History is every valid, non-duplicate event already processed, in `seq`
   order, whatever decision it got.
2. A feature sees everything that already happened tonight, including events
   from before a `RULES_UPDATE` whose rule first reads it.
3. A past event counts only if it matches the current event at the feature's
   key. If the current event has no value there, the feature is missing.
4. "In the W minutes before this event (both ends included)" means the past
   `ts` lies in `[t − W, t]`. Minutes "since" are whole minutes, rounded down.
5. A rule that mentions something the table does not define reads a **missing**
   fact. Never compute it.
6. Features are computed only for events that reach the rule engine.

Types are strict. A missing fact, a null fact, or a fact of a type the
operator does not accept makes the leaf **false** — including for `neq` and
`not_in`. Booleans are not numbers, so
`{"fact":"counterparty.is_new","op":"eq","value":1}` never matches even when
the payee is new.

## 9. Error handling

Every error the grader sees is one of the §8.4 codes, with the status code
that goes with it. `ApiExceptionFilter` is the single place that turns a
thrown error into a response body, so no code path can leak a stack trace or
an unexpected status.

| Status | Code | Cause |
| --- | --- | --- |
| 400 | `MALFORMED_JSON` | Body is not valid JSON, or not a JSON object |
| 400 | `MISSING_FIELD` | A required field is absent or null |
| 400 | `INVALID_FIELD` | Wrong type or impossible value |
| 400 | `UNKNOWN_TYPE` | `type` is not one of the event types |
| 400 | `UNKNOWN_SESSION` | The session has had no `SESSION_START` |
| 400 | `UNKNOWN_ACCOUNT` | The account is not in `config.accounts` |
| 409 | `PAYLOAD_MISMATCH` | A known `seq` arrives with a different payload |
| 409 | `STALE_SEQ` | The event arrives after the night moved past its `seq` |
| 422 | `COMPILATION_FAILED` | A ruleset could not be compiled (never the expected answer) |

An invalid event (400) changes no state, is not stored, and does not take its
seq's turn. A 422 is different: it does take its seq's turn.

## 10. Configuration

All configuration comes from the environment through `@nestjs/config`, exposed
as a typed `AppConfig` under the `app` namespace.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | Port to bind |
| `HOST` | `0.0.0.0` | Interface to bind — all interfaces, so the grader can reach the service |
| `NODE_ENV` | `development` | Environment name |
| `OPENAI_API_KEY` | *(empty)* | API key for rule compilation. Absent ⇒ compilation fails with 422, the service still starts and serves `/health` |
| `OPENAI_ORGANIZATION` | *(empty)* | Optional organization id |
| `OPENAI_MODEL` | `gpt-4o-mini` | Compilation model |
| `OPENAI_TIMEOUT_MS` | `6000` | Per-call timeout, kept below the 8-second request budget |
| `OPENAI_MAX_RETRIES` | `1` | Retries for a compilation call |

`.env.example` holds the placeholders. `.env` and every other secret-bearing
file are excluded from Git (`.gitignore` covers `.env`, `.env.*` with an
exception for `.env.example`, `*.pem`, `*.key` and `secrets/`).

**Nothing session-specific is configured here.** `gap_timeout_ms`,
`hold_capacity_per_hour`, the accounts, their balances and the rulesets all
arrive per night inside `SESSION_START.config` and `RULES_UPDATE`.

## 11. Design decisions

| Decision | Why |
| --- | --- |
| Modular monolith, one process | The 8-second budget and parallel nights argue against a network hop. One process keeps state in memory with no serialisation cost. |
| Fastify over Express | The stack calls for it; Fastify is also the faster of the two in Nest. |
| In-memory state, no database | Nights are short-lived and fully isolated; nothing survives the process. A database would add latency for no benefit. |
| AI only for compilation | A model reading live events would be non-deterministic, slow and unauditable. The rule language is small and exact; compiling it once and running it deterministically is both faster and safer. |
| One declarative keyword table | Features are graded value by value. A single table keeps the transcription auditable and makes a missing keyword impossible to invent. |
| Per-account locking for money | The only way to guarantee a burst of 30 concurrent requests never overspends an account. |
| Strict typing of the rule language | The compiled output is validated before it runs; a malformed rule is rejected rather than silently mis-evaluated. |
| Errors only from the filter | One place decides what the grader sees, so no path can return an unrecognised status. |

## 12. Current state

Phase 01 is implemented: the project builds, lints clean, the unit and e2e
suites pass, and `GET /health` answers `{"status":"ok"}` over HTTP 200 on
`0.0.0.0`.

The Phase 02 seams — validation, sessions, sequencer, ledger, features, rules
and compiler — are deliberately **throwing** rather than returning a
plausible-looking answer. A half-built rule engine that quietly returns
`APPROVE` would look like success and score zero; an explicit failure is
honest and obvious.
