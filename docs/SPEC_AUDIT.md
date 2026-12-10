# Specification coverage audit (Phase 12)

Source of truth: `reference/Night_Watch_Problem_Statement.pdf`, `reference/Night_Watch_Rule_Language.pdf`, Night 0 fixture. This is a **local audit**, not an official mark sheet.

## Covered

| Area | Evidence |
| --- | --- |
| 15 official event types | `EVENT_TYPES` + validation fixtures for each type |
| Built-ins + 49 `f.*` features | `FEATURE_REGISTRY` length 49; coverage matrix unit test |
| Operators `eq`…`is_missing` | `operators.spec.ts` + condition nesting tests |
| Aggregation (provisional DECLINE>HOLD>APPROVE) | Rules service + docs; PDF silent — documented |
| Missing/null fact semantics | Operator + evaluator unit tests |
| Session sequencing / gap / stale / duplicate | Sequencer unit + synthetic e2e |
| Configurable `gap_timeout_ms` | Sequencer reads session config |
| Atomic ruleset compile / update fallback | Compiler + session-compile-policy |
| Balances, INTERNAL, holds, capacity, freeze, verdicts | Ledger + decide e2e + synthetic |
| Exact error body `{ error }` | Validation + filter e2e |
| Session isolation | Synthetic concurrent sessions |
| OpenAI structured compile + schema enum budget | Live suite + `rule-json-schema.spec.ts` |

## Gaps / limitations (honest)

1. **Aggregation & reason dedupe** — not spelled out in supplied PDFs; provisional team semantics remain.
2. **Gap timer reset** — documented choice (no reset on further future arrivals); seek organizer clarification if available.
3. **Novel English rules** require live OpenAI; deterministic parser covers Night 0 / ATO family and simple amount leaves only.
4. **In-memory only** — restart clears sessions; single instance required during evaluation.
5. **`@nestjs/observe`** is a dependency but **not wired** into `AppModule` (no telemetry keys required).
6. No claim of official contest score from local/production practice runs.

## Night 0 compilation path

Official P-03 rule texts compile via the **deterministic parser** (verified). Live OpenAI is exercised separately with novel wording not present in Night 0.
