# Nexus Sentinel — Implementation Plan

Team Nexus-Aura · Night Watch (RUET CSE Fest 2K27, Mission 01)

## 0. Source of truth

Everything below is derived from the official documents in `reference/`:

| Document | What it fixes |
| --- | --- |
| `Night_Watch_Problem_Statement.pdf` | Scenario, API contract (§5), request schema (§7), response schema (§8), bank mechanics (§10), scoring (§11), timing (§6.2, §12) |
| `Night_Watch_Rule_Language.pdf` | The rule language (§1), how the desk speaks (§1.7), compile failure (§1.8), the keyword table (§2) |
| `Night_Watch_Night_0.json` | One practice night (P-03) with the exact expected response to every delivery |

Where this plan and the official documents disagree, **the official documents win**.

The four twists of the contest (Problem Statement §3) drive the whole design:

1. **The rules are spoken and change.** A ruleset arrives as English and can be replaced mid-night.
2. **Money is real.** Balances, holds and freezes must stay correct under concurrency.
3. **The delivery is messy.** Events arrive late, twice, out of order, or never.
4. **Mistakes have consequences.** Every Taka saved or lost is scored.

## 1. Phase roadmap

| Phase | Scope | Exit criterion |
| --- | --- | --- |
| **01 — Foundation** | Fastify, config, module skeleton, `GET /health`, test harness | Build + lint + tests green, `/health` answers `{"status":"ok"}` |
| **02 — Core engine** | Validation, sessions, sequencer, ledger, features, rules, compiler, `/decide` | Night 0 (P-03) reproduces every expected response exactly |
| **03 — Hardening** | Concurrency, out-of-order waves, idempotency, error paths | Night 0 replayed in several wave orders with identical results |
| **04 — Delivery** | Deployment, environment hardening, documentation, demo | Public HTTPS base URL serving both endpoints |

Phases 02–04 are sketched here so the architecture is not designed against a blank
page; only Phase 01 is implemented in this repository state.

## 2. Phase 01 — Foundation (implemented)

### Scope

- NestJS on the Fastify adapter, CommonJS, strict TypeScript.
- `@nestjs/config` with a typed `AppConfig`; every value from the environment.
- The full module skeleton: `health`, `decide`, `compiler`, `rules`, `features`,
  `sessions`, `sequencer`, `ledger`, `validation`, plus `infrastructure/openai`,
  `infrastructure/storage`, `common/*` and `config`.
- `GET /health` returning `{"status":"ok"}` with HTTP 200 (Problem Statement §5).
- OpenAI client infrastructure prepared, **without** rule compilation.
- `.env.example` with safe placeholders; `.env` and all secret-bearing files
  excluded from Git.
- Server binds `0.0.0.0` on the environment-provided port.
- NestJS sample boilerplate removed.
- Unit tests and a health e2e test.
- `docs/IMPLEMENTATION_PLAN.md` and `docs/ARCHITECTURE.md`.

### Explicitly out of scope

- No frontend, no authentication, no external database, no Redis/BullMQ.
- No hardcoded fraud rules and no hardcoded practice-night answers.
- No session-specific configuration hardcoded — `gap_timeout_ms`,
  `hold_capacity_per_hour`, balances and rulesets all come from the grader.
- No fake successful responses for unfinished functionality: the Phase 01
  seams **throw** rather than return a plausible-looking answer.
- Phase 02 is not started by this phase.

### Verification performed

| Check | Result |
| --- | --- |
| `npm run build` | pass |
| `npm run lint` | pass, 0 warnings, 0 errors |
| `npm test` | pass, 5 suites / 26 tests |
| `npm run test:e2e` | pass, 1 suite / 2 tests |
| Live `GET /health` on `0.0.0.0:3131` | `200 {"status":"ok"}`, reachable over the LAN interface |

## 3. Phase 02 — Core engine (planned)

This is where the score is won. The order below follows the order in which the
grader's events depend on each other.

### 3.1 Validation module → `400`/`409` errors

Implements Problem Statement §7 request schema and §8.4 error codes.

| Code | Status | Rule |
| --- | --- | --- |
| `MALFORMED_JSON` | 400 | Body is not valid JSON, or not a JSON object |
| `MISSING_FIELD` | 400 | Required field absent or null |
| `INVALID_FIELD` | 400 | Wrong type or impossible value (non-integer/positive `amount`, unknown `rail`, malformed timestamp) |
| `UNKNOWN_TYPE` | 400 | `type` is not one of the 15 event types |
| `UNKNOWN_SESSION` | 400 | The `session_id` has had no `SESSION_START` |
| `UNKNOWN_ACCOUNT` | 400 | `account_id` (or an `INTERNAL` counterparty) is not in `config.accounts` |
| `PAYLOAD_MISMATCH` | 409 | A known `seq` arrives with a different payload |
| `STALE_SEQ` | 409 | The event arrives after the night moved past its `seq` |

An invalid event **changes no state, is not stored, and does not take its
seq's turn** — the grader may still send a valid event with that seq later.

Validation uses Ajv against a JSON Schema derived from §7. Per-event-type
required-field lists are derived from the §7.3 table, not hardcoded per rule.

### 3.2 Sessions module

`SESSION_START` creates the night: `config.accounts` with their opening
balances, `hold_capacity_per_hour`, `gap_timeout_ms`, `night_start`,
`night_end`. `SESSION_END` closes it. Nights are fully isolated — one
`session_id` maps to one `SessionStore` and nothing leaks between them.

### 3.3 Sequencer module — out-of-order delivery

The grader delivers events out of order, twice, late, or never (§3, §6.2).

- **Seq ordering.** `seq` is the event's identity and its place in the night.
  `ts` is strictly increasing with `seq`; `received_at` carries no order and
  is never used by a rule or a pipeline step.
- **Gap timeout.** When the night waits for a missing `seq`, it waits
  `config.gap_timeout_ms` (1500 ms in every night) and then **gives that
  seq up**. A late copy arriving afterwards is answered `STALE_SEQ`.
  The timeout comes from the session config, never from a constant.
- **Duplicates.** A duplicate delivery (same `seq`, same payload) must be
  answered with **exactly** the response given the first time, even if the
  rules changed since (§6). The stored response is replayed verbatim.
- **Payload mismatch.** Same `seq`, different payload → `409 PAYLOAD_MISMATCH`.

The sequencer decides *when* an event may be processed. Processing order is
always by `seq`, never by arrival.

### 3.4 Ledger module — money and concurrency

Implements Problem Statement §10.1 and §10.4.

- Each `A-` account starts the night with its `config.accounts` balance.
- The **available balance** is what is left after every approved debit, every
  reserved hold and every credit.
- `APPROVE` on a money-out event debits; `HOLD` reserves (lowering the
  available balance until an analyst decides); `DECLINE` changes nothing.
- Money coming in is always credited, even into a frozen account.
- An approved `INTERNAL` transfer credits the receiving account immediately;
  a held one credits it only if an analyst later says `LEGIT`.
- `ANALYST_VERDICT` names an earlier event by `ref_seq`. `FRAUD` releases the
  reserved amount; `LEGIT` captures it (and credits the receiver for an
  `INTERNAL` transfer). In every other case the verdict has no money effect.
- A `FRAUD` verdict on a transfer marks the payee as a confirmed fraudster;
  `counterparty.confirmed_fraud` is then true for every later transfer to it.
- `FREEZE` lasts for the rest of the night and cannot be undone.

**Concurrency.** Up to ~30 requests arrive at once (§6.2). Two requests for
the same account must not both spend the same Taka, so the money effect is
serialised per account (an async mutex per `account_id`, held across the
"check balance → decide → apply" sequence). Different accounts stay
concurrent.

**Hold capacity.** At most `hold_capacity_per_hour` holds per Dhaka hour, by
the hour in which the held event happened. Capacity never comes back during
that hour, not even when an analyst resolves a hold. A HOLD turned into
APPROVE at pipeline step 5 does **not** use capacity.

### 3.5 Features module — the keyword table

Implements Rule Language §2. Every `f.<name>` is computed from the night's
history with these rules (§1.6):

1. History = every valid, non-duplicate event already processed, in `seq` order,
   whatever decision it got. Events never processed (lost, invalid,
   duplicates) are not in it.
2. A feature sees everything that already happened tonight, including events
   from before a `RULES_UPDATE` whose rule first reads it.
3. A past event counts only if it has the same value as the current event at
   the feature's key (account, customer, card, device or payee account). If the
   current event has no value there, the feature is missing.
4. "In the W minutes before this event (both ends included)" means the past
   event's `ts` lies in `[t − W, t]`, where `t` is this event's `ts`. Minutes
   "since" are whole minutes, rounded down.
5. A rule mentioning something the table does not define reads a **missing**
   fact. Never invent one.
6. Features are only computed for events that reach the rule engine
   (pipeline step 4).

The full keyword list is transcribed from Rule Language §2 into a single
declarative table (event-type groupings, key field, counted event types,
window, whether the current event counts, and the value when nothing counts).
Each feature then becomes a generic implementation over that table rather
than hand-written logic, so the table is the single source of truth.

Built-in facts (§1.5) are computed alongside:

| Fact | Value |
| --- | --- |
| `account.balance` | Available balance just before the event (money-out only) |
| `txn.hour` | The Dhaka hour, 0–23 (money-out only) |
| `txn.geo_is_home` | `geo` is exactly `customer.home_geo` (money-out with a `geo`) |
| `txn.amount_pct_of_monthly_avg` | `⌊amount × 100 / max(1, avg_monthly_out)⌋` (money-out only) |
| `counterparty.is_new` | `first_seen is null` (transfer only) |
| `counterparty.first_seen_days` | Days since `first_seen`, on the Dhaka calendar |
| `counterparty.confirmed_fraud` | The payee has a confirmed `FRAUD` verdict |
| `counterparty.mins_since_beneficiary_add` | Full minutes since this customer added this payee |

Event fields are read by dotted path (`event.amount`, `event.customer.segment`,
…). An absent path, or a null value, is missing. An empty string is present.

### 3.6 Compiler module — spoken rules → exact rules

This is the **only** place AI is used. The model links phrases of a rule text
to keywords of the table and emits the exact rule language; the engine that
runs the result is plain deterministic code.

Target shape (Rule Language §1.1):

```json
{
  "id": "R-ATO-02",
  "when": {
    "all": [
      { "fact": "f.mins_since_sim_swap", "op": "lte", "value": 60 },
      { "fact": "counterparty.is_new", "op": "eq", "value": true }
    ]
  },
  "then": { "decision": "DECLINE", "reason": "ACCOUNT_TAKEOVER", "freeze": true },
  "stop": true
}
```

Implementation notes:

- The prompt carries the keyword table and the §1.7 conventions as the
  compiler's contract; the model is told to use only published keywords.
- The response is parsed into the typed `Condition` tree and **validated**:
  unknown fact names, unknown operators, malformed nesting and type errors
  are rejected.
- **Fallback strategy.** A ruleset that will not compile cleanly must not take
  the night down. Plan: compile with the model, validate the output, and on
  failure retry once with the validation errors appended to the prompt. If it
  still fails, answer `422 COMPILATION_FAILED` — never guess.
- §1.8 semantics are explicit:
  - after a failed `SESSION_START` the night exists with its config and
    accounts but **no rules** — every event that reaches the rule engine gets
    the ruleset's default;
  - after a failed `RULES_UPDATE` the **previous ruleset stays in force**.
  - A `422` still takes its seq's turn, and a duplicate of it gets the same
    `422`.
- Compilation counts towards the 8-second budget of that request (§1.8), so
  `OPENAI_TIMEOUT_MS` is kept well below 8000 and a compiled ruleset is
  cached per `session_id` + `version`.

### 3.7 Rules module — evaluation

Evaluates the compiled ruleset in priority order: lower `priority` first,
ties broken by `id` in ascending code-point order (§1.2). A rule with
`enabled: false` is skipped completely.

- Conditions: `{fact, op, value}`, `{all: [...]}`, `{any: [...]}`, `{not: c}`.
  Every condition is exactly true or false; nothing raises an error.
- Operators (§1.4): `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `not_in`,
  `contains_any`, `is_missing`.
- **Missing facts and type mismatches.** For every operator except
  `is_missing`, the leaf is **false** if the fact is missing, null, or of a
  type the operator or value does not accept. This includes `neq` and
  `not_in`. A surrounding `not` turns that false into true, and that is
  intended. Types are strict: booleans are not numbers, so
  `{"fact":"counterparty.is_new","op":"eq","value":1}` never matches.
- `contains_any` compares after Unicode NFC normalisation and lower-casing
  both sides, as a substring test. On a non-string fact it is false. An
  empty-string element matches any present string.
- `in`/`not_in`: an element of a different type never equals the fact. An
  empty array makes `in` false and `not_in` true.
- `is_missing`: true when the fact is missing or null.
- A matching rule with `stop: true` ends the evaluation. A matching rule with
  `stop: false` keeps going. **Every** matched rule is reported in
  `matched_rules`, in evaluation order.

**The `facts` response field.** A response that reached the rule engine
carries the value of every feature and every built-in fact that an **enabled
rule of the live ruleset reads**, computed for that event, with `null` for a
missing value. Do not echo `event.*` fields, disabled rules' facts, or
features no rule reads. Names outside the keyword table are not graded and
may be omitted or `null`. Each value is graded separately.

### 3.8 Decide module — the pipeline

Problem Statement §10.2, in order. The first step that produces a response
ends the pipeline, except that steps 5–7 always follow step 4.

| # | Step | Behaviour |
| --- | --- | --- |
| 1 | Money coming in | Credit the amount; `APPROVE` with `["NONE"]`. No rules. |
| 2 | Frozen account | `DECLINE` with `["ACCOUNT_FROZEN"]` |
| 3 | Funds | Available balance below the amount → `DECLINE` with `["INSUFFICIENT_FUNDS"]` |
| 4 | Rule engine | Evaluate the live ruleset |
| 5 | Hold capacity | HOLD with this hour's capacity used up → `APPROVE` with `["HOLD_CAPACITY_EXCEEDED"]`; `matched_rules` unchanged |
| 6 | Freeze | Final decision is DECLINE and a matched DECLINE rule has `freeze: true` → `actions: [{"type":"FREEZE","account_id":...}]` and the account is frozen; otherwise `actions: []` |
| 7 | Apply and store | Apply the money effect, set `balance_after`, store the response under its `seq` |

Steps 2 and 3 produce `matched_rules: []` and `actions: []` and are stored like
any other response. Non-money events skip all steps and answer exactly:

```json
{"decision":"ACK","reason_codes":["NONE"],"matched_rules":[],"actions":[]}
```

### 3.9 Response shape

```json
{
  "decision": "APPROVE | HOLD | DECLINE | ACK",
  "reason_codes": ["NONE"],
  "matched_rules": [],
  "actions": [],
  "balance_after": 65000,
  "facts": { "f.mins_since_sim_swap": 15 },
  "explanation": "HOLD by R-ATO-03 (ACCOUNT_TAKEOVER); facts: ..."
}
```

- `reason_codes` order matters; `["NONE"]` when there is nothing to report.
- `balance_after` and `explanation` are money-event fields; omit or null
  otherwise.
- `explanation` is required on every money event and is **not scored** — it
  is a faithful, human-readable account of which rule fired and on which
  facts.
- Enum values match exactly, upper case with underscores.

## 4. Phase 03 — Hardening (planned)

- **Concurrency.** Per-account mutex around the money effect; a burst of 30
  requests must never overspend an account.
- **Out-of-order waves.** Replay Night 0 with the `ooo` wave order
  (`[4, 3]`) and with additional shuffles; the responses must be identical,
  because decisions depend on `seq` order and history, not arrival order.
- **Idempotency.** A duplicate must replay the stored response verbatim.
- **Error paths.** One invalid test event has exactly one problem; an
  invalid event changes no state and does not take its seq's turn.
- **Timing.** Every `/decide` answered within 8 s, including events held
  back by the sequencer's gap timeout.

## 5. Phase 04 — Delivery (planned)

- Public HTTPS deployment (the grader calls the service over the internet).
- Environment variables injected by the platform; `.env` never committed.
- Health readiness well inside the 90-second cold-start allowance.
- Uptime across the 48-hour evaluation window.
- Repository README with the architecture, the AI-assisted compilation design
  and the submission links.

## 6. Risk register

| Risk | Mitigation |
| --- | --- |
| AI mistranslates a rule | Strict validation of the compiled output, one retry with the errors, then `422` — never a guessed rule |
| Compilation exceeds the 8 s budget | Model timeout well under 8 s, cached per `session_id` + `version` |
| Concurrent spends overshoot a balance | Serialise the money effect per account |
| Out-of-order delivery corrupts the history | Process strictly in `seq` order; the sequencer gates admission |
| A feature is misread | One declarative keyword table transcribed from §2, not hand-written feature logic |
| A hidden fact or feature is invented | Unknown names read as missing, per §1.4 and §1.6 item 5 |
| A session-specific value is hardcoded | All of it read from `SESSION_START.config` at runtime |
