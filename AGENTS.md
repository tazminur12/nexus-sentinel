# AGENTS.md

**Team:** Nexus-Aura · **Mission:** Night Watch, BYTE CITY AI Hackathon, RUET CSE Fest 2K27

---

## 1. Agent operating instructions

You are a senior NestJS engineer implementing a deterministic banking rule enforcement API. Read this entire file before editing. Inspect existing code and Git status; preserve teammates' changes. Phase 01 is complete and pushed; do not scaffold again. Do not claim tests or deployment succeeded without executing them. Implement the assigned phase, run checks, report changes, failures and remaining work. Do not silently invent official requirements.

## 2. Source of truth
<<<<<<< Updated upstream
 
Read `reference/Night_Watch_Problem_Statement.pdf` (PS), `reference/Night_Watch_Rule_Language.pdf` (RL), `reference/Night_Watch_Night_0.json` and participant guidelines if available. Official documents override this guide; Night 0 is a practice fixture, not production logic. If PDF reading is unavailable, use `pdftotext -layout` locally. This guide summarizes the two PDFs and the fixture. Resolve ambiguous semantics explicitly with both teammates; never claim a design assumption is an official rule.

## 3. Goal and non-goals

Build a public HTTPS service that receives synthetic banking events, restores sequence order, compiles spoken English rules, evaluates them exactly, maintains session-local balances/history/holds/freezes and returns synchronous JSON.

Do not create fraud policies or optimize by declining everything. No frontend, authentication, callbacks, polling, Prisma, PostgreSQL, SQLite, Redis, BullMQ or microservices. Use NestJS + Fastify, strict TypeScript, CommonJS, npm, OpenAI SDK, Ajv/custom validation, Jest, in-memory Map, single production instance. OpenAI only for rule compilation, never for per-transaction decisions. Keep API keys server-side, never log or commit them. In-memory state is lost on restart; avoid redeploys and autoscaling during evaluation.

## 4. Team ownership and Git

| Owner | Modules | Phases |
| --- | --- | --- |
| Tanim | compiler, rules, features, decide, infrastructure/openai, app bootstrap | 04, 05, 06; integration/deployment |
| Member 02 | validation, sessions, sequencer, ledger, infrastructure/storage | 03, 09, 07, 08 |
| Both | shared types, contracts, tests, integration | 02, 10, 11, 12 |

Before branching, agree on and commit shared types and method signatures to `main`. Both pull the same commit. Tanim uses `feature/ai-decision-engine`; Member 02 uses `feature/core-banking-engine`. Work only in owned modules and tests; coordinate common files and package changes. Commit small changes, push branches, merge after review; never force-push or overwrite another member's work. Integrate early using mocks conforming to the shared interfaces. Do not wait until all phases are complete to test integration.

### Current repository state

Phase 01 is on `main` and pushed to `origin`. Verified on a clean checkout:

| Check | Result |
| --- | --- |
| `npm run build` | pass |
| `npm run lint` | pass — 0 warnings, 0 errors |
| `npm test` | pass — 5 suites, 26 tests |
| `npm run test:e2e` | pass — 1 suite, 2 tests |
| `GET /health` | HTTP 200 `{"status":"ok"}`, live-checked on `0.0.0.0` |

What exists today:

```
src/
  main.ts, app.module.ts
  config/app.config.ts, configuration.ts
  common/{constants,types,utils,filters}/
  infrastructure/{openai,storage}/
  modules/{health,decide,compiler,rules,features,sessions,sequencer,ledger,validation}/
test/
  health.e2e-spec.ts, jest-e2e.json
docs/
  ARCHITECTURE.md, IMPLEMENTATION_PLAN.md
reference/            (three original files)
AGENTS.md, README.md, .env.example
```

=======

Read `reference/Night_Watch_Problem_Statement.pdf` (PS), `reference/Night_Watch_Rule_Language.pdf` (RL), `reference/Night_Watch_Night_0.json` and participant guidelines if available. Official documents override this guide; Night 0 is a practice fixture, not production logic. If PDF reading is unavailable, use `pdftotext -layout` locally. This guide summarizes the two PDFs and the fixture. Resolve ambiguous semantics explicitly with both teammates; never claim a design assumption is an official rule.

## 3. Goal and non-goals

Build a public HTTPS service that receives synthetic banking events, restores sequence order, compiles spoken English rules, evaluates them exactly, maintains session-local balances/history/holds/freezes and returns synchronous JSON.

Do not create fraud policies or optimize by declining everything. No frontend, authentication, callbacks, polling, Prisma, PostgreSQL, SQLite, Redis, BullMQ or microservices. Use NestJS + Fastify, strict TypeScript, CommonJS, npm, OpenAI SDK, Ajv/custom validation, Jest, in-memory Map, single production instance. OpenAI only for rule compilation, never for per-transaction decisions. Keep API keys server-side, never log or commit them. In-memory state is lost on restart; avoid redeploys and autoscaling during evaluation.

## 4. Team ownership and Git

| Owner | Modules | Phases |
| --- | --- | --- |
| Tanim | compiler, rules, features, decide, infrastructure/openai, app bootstrap | 04, 05, 06; integration/deployment |
| Member 02 | validation, sessions, sequencer, ledger, infrastructure/storage | 03, 09, 07, 08 |
| Both | shared types, contracts, tests, integration | 02, 10, 11, 12 |

Before branching, agree on and commit shared types and method signatures to `main`. Both pull the same commit. Tanim uses `feature/ai-decision-engine`; Member 02 uses `feature/core-banking-engine`. Work only in owned modules and tests; coordinate common files and package changes. Commit small changes, push branches, merge after review; never force-push or overwrite another member's work. Integrate early using mocks conforming to the shared interfaces. Do not wait until all phases are complete to test integration.

### Current repository state

Phase 01 is on `main` and pushed to `origin`. Verified on a clean checkout:

| Check | Result |
| --- | --- |
| `npm run build` | pass |
| `npm run lint` | pass — 0 warnings, 0 errors |
| `npm test` | pass — 5 suites, 26 tests |
| `npm run test:e2e` | pass — 1 suite, 2 tests |
| `GET /health` | HTTP 200 `{"status":"ok"}`, live-checked on `0.0.0.0` |

What exists today:

```
src/
  main.ts, app.module.ts
  config/app.config.ts, configuration.ts
  common/{constants,types,utils,filters}/
  infrastructure/{openai,storage}/
  modules/{health,decide,compiler,rules,features,sessions,sequencer,ledger,validation}/
test/
  health.e2e-spec.ts, jest-e2e.json
docs/
  ARCHITECTURE.md, IMPLEMENTATION_PLAN.md
reference/            (three original files)
AGENTS.md, README.md, .env.example
```

>>>>>>> Stashed changes
Routes implemented: `GET /health` (working) and `POST /decide` (route exists, handler throws — Phase 02 wires it).

Not yet created — referenced by later phases, absent from the repo today:
`scripts/{run-practice.ts,run-benchmark.ts,verify-deployment.ts}`, `Dockerfile`, `.dockerignore`, `docs/{SHARED_CONTRACTS.md,API_CONTRACT.md,TESTING.md}`.

### Shared interface handshake

Proposed; align actual names before coding.

- **Validation**: `validateStructure(raw: unknown): Event`; `validateContext(event, session): void`; typed errors, no mutation.
- **Storage**: `get(sessionId)`, `create(config)`, session-local state. Read-only snapshots for evaluation.
- **Compiler**: `compile(ruleset, deadline): Promise<CompiledRuleset>`; atomic success or typed compilation failure.
- **Features**: `resolve(event, snapshot, requestedFacts): FactMap`; no state mutation.
- **Rules**: `evaluate(compiled, factResolver): RuleResult`; deterministic, matched IDs, reasons, decision, freeze candidate.
- **Ledger**: `precheck(event, state)`, `apply(event, result, state)`, `verdict(event, state)`; only ledger owns financial mutation.
- **Sequencer**: `submit(event, process): Promise<HttpResult>`; session-wide ordering and exactly-once execution; callback processes a single eligible event.
- **Decide**: orchestrates validation, sequencing, compilation, rules, ledger, history and responses. Avoid circular Nest DI. Agree on which module commits history and response cache; do it once.

## 5. HTTP and event contract (PS §§5–8)

`GET /health` → HTTP 200 `{"status":"ok"}`. `POST /decide` receives one JSON object and returns one synchronous JSON response. No prefix and no auth. Health readiness 90 s; each decide request 8 s including compilation and waiting.

Every event has `session_id:string`, `seq:integer` (1..N), `type:string`, `ts:timestamp`, `received_at:timestamp`. Timestamp format `YYYY-MM-DDTHH:MM:SS+06:00`; `ts` increases strictly with `seq`; `received_at` has no role in rules or pipeline. Ignore unlisted fields as specified; do not strip fields before determining duplicate identity without agreeing on semantics. All listed fields are required except `memo` (absent/null allowed); `counterparty.first_seen` key is required but nullable.

| Type | Additional fields |
| --- | --- |
| SESSION_START | config |
| SESSION_END | none |
| RULES_UPDATE | rules (complete replacement) |
| ANALYST_VERDICT | ref_seq, verdict |
| BENEFICIARY_ADD | customer, beneficiary |
| BILL_PAY | customer, account_id, amount, biller_category |
| CARD_TXN | customer, account_id, amount, card_id, merchant, entry_mode |
| DEVICE_CHANGE | customer, old_device_id, new_device_id |
| LOGIN | customer, device_id, geo, success |
| MFS_CASHOUT | customer, account_id, amount, agent_id, geo, memo? |
| PASSWORD_RESET | customer, device_id, method |
| REMITTANCE_IN | customer, account_id, amount, source_country |
| SALARY_CREDIT | customer, account_id, amount, source |
| SIM_SWAP | customer |
| TRANSFER | customer, account_id, amount, rail, device_id, geo, counterparty, memo? |

Amounts are positive whole Taka; `ref_seq` integer; `success` boolean; remaining scalar event fields are strings unless specified. Rails `NPSB`/`BEFTN`/`RTGS`/`INTERNAL`; entry_mode `ONLINE`/`POS`; verdict `FRAUD`/`LEGIT`. Customer: `id`, `segment` (STUDENT/SALARIED/BUSINESS/ELDERLY/EXPAT_FAMILY/GENERAL), `age_band` (18-25/26-35/36-45/46-59/60+), `account_age_days` integer, `last_active_days` integer, `avg_monthly_out` integer (may be 0), `home_geo` string. Counterparty: `account_id`, `bank`, `name` strings, `first_seen` `YYYY-MM-DD` or null. Beneficiary: `account_id`, `bank`, `name` strings. Merchant: `id`, `category`, `country` strings. Config: `night_start`/`night_end` timestamps, `hold_capacity_per_hour` integer, `gap_timeout_ms` integer, `accounts` array of `{account_id, customer_id, balance}`, `rules` ruleset. Each customer owns exactly one account. An INTERNAL receiver must exist in the session. Do not add undocumented restrictions.

### Responses

Non-money ACK: `{"decision":"ACK","reason_codes":["NONE"],"matched_rules":[],"actions":[]}`.

Money: `decision` APPROVE/HOLD/DECLINE, `reason_codes` ordered array, `matched_rules` in evaluation order, `actions` `[]` or one `{type:"FREEZE", account_id}`, `balance_after` integer, `explanation` faithful string (required but unscored).

Include a `facts` object on events reaching the rules: every built-in/feature referenced by every enabled rule, even if not reached due to `stop`; missing values `null`; no `event.*` or disabled-only facts. Unknown keywords may be omitted or null. No rules reached: omit `facts` or `{}`. Non-money `balance_after` omitted or null.

| Status | Error code | Condition |
| --- | --- | --- |
| 400 | MALFORMED_JSON | invalid JSON or not an object |
| 400 | MISSING_FIELD | required field absent/null, except allowed nullable fields |
| 400 | INVALID_FIELD | wrong type or impossible value |
| 400 | UNKNOWN_TYPE | unsupported type |
| 400 | UNKNOWN_SESSION | no SESSION_START |
| 400 | UNKNOWN_ACCOUNT | money source or INTERNAL receiver not in config |
| 409 | PAYLOAD_MISMATCH | same seq already held with a different payload |
| 409 | STALE_SEQ | skipped seq arrives after progression |
| 422 | COMPILATION_FAILED | valid start/update cannot compile |

Body is exactly `{ "error": "CODE" }`. Map Fastify malformed JSON errors too. A 400 does not mutate, store or consume the seq. A 422 consumes the seq and is cached; the expected answer is ACK, so avoid failure.

Rulesets are guaranteed well-formed (RL §1.1); validate the generated AST, not speculative restrictions on input rules. Use strict types, no coercion. Numeric values may exceed 32 bits; avoid bitwise truncation, test precision and document the supported JSON integer representation.

## 6. Session sequencing and storage

One session per night: seq 1 is SESSION_START, the last is SESSION_END, and the start is delivered alone. Separate sessions can run concurrently.

Store accounts, config, active rules, history, next seq, pending requests, cached responses, skipped seqs, hold counters, holds, transfer records and fraud payees. No cross-session state. Keep cached replies for exact duplicates even after rule updates. Compare payloads structurally using stable object-key canonicalization (a design choice; the official wording says "same payload"). Arrays remain ordered; null differs from absent. Check in-flight duplicate requests too. Never reapply a duplicate.

Buffer future seqs; wait for a missing seq using `config.gap_timeout_ms` (PS §6.2 says 1500 ms in every night; still read the config). When the gap expires, advance past the missing slots; a later missing delivery is stale. Precise gap-timer reset behaviour is not fully spelled out in the supplied PDFs: agree on a documented implementation, test waves and seek clarification if available.

Never hold a session lock while waiting for a missing request to arrive. Serialize all mutations in a session, not just per-account, because internal transfers and hold capacity are shared. Use independent session queues, bounded timers, no global mutex. Resolve waiting HTTP responses with the actual result. Validate structural and contextual errors before committing state. No history for invalid, lost or duplicate events. Store every valid processed event regardless of decision. Ensure deadline-aware execution; do not continue applying a timed-out event's money effects.

Test pending duplicates, mismatches, skipped seq, simultaneous sessions, and bursts of ~30.

## 7. Banking ledger (PS §10)

Money-in: `SALARY_CREDIT`, `REMITTANCE_IN`. Money-out: `TRANSFER`, `MFS_CASHOUT`, `CARD_TXN`, `BILL_PAY`. Opening balance comes from config. The available balance already excludes reserved holds.

Exact pipeline:

1. **Money-in**: credit even if frozen; APPROVE/NONE; no rules.
2. **Frozen money-out**: DECLINE/ACCOUNT_FROZEN; no rules.
3. **Insufficient available funds**: DECLINE/INSUFFICIENT_FUNDS; no rules.
4. **Evaluate** the current rules and required facts using pre-event state.
5. If HOLD and the Dhaka clock-hour capacity is exhausted: APPROVE, `reason_codes` `[HOLD_CAPACITY_EXCEEDED]`, `matched_rules` unchanged.
6. **Freeze** only if the final decision is DECLINE and any matched DECLINE rule requests freeze; emit one FREEZE action.
7. **Apply** financial effects, `balance_after`, store the response and history exactly once.

APPROVE debits the sender; an INTERNAL transfer credits the receiver immediately. HOLD reserves by reducing the available balance and stores an open hold; no receiver credit yet. DECLINE changes no money. Only a final HOLD consumes hourly capacity; resolution does not restore capacity. Bucket by date+hour of the event `ts` in Dhaka.

A FRAUD verdict on an open hold releases the sender amount; LEGIT captures without a second debit and credits the INTERNAL receiver. Other verdicts have no financial effect. FRAUD on any previously processed TRANSFER confirms its payee regardless of the original decision; repeated verdicts do not repeat effects. A freeze lasts until night end; incoming credits are still allowed. Non-money events skip the money pipeline and return ACK, except compilation failures.

## 8. Rule compiler and evaluator (RL §1)

Input ruleset: `{version, default:{decision,reason}, rules:[{id,priority,enabled,text}]}`.

Compiled condition: `{fact, op, value}` or `{all:[...]}` or `{any:[...]}` or `{not:condition}`. Compiled outcome: `{decision, reason, freeze}`, plus a `stop` boolean. Preserve ID, priority, enabled, default and version from the original metadata.

Lower priority first, ties broken by ascending Unicode code-point ID (not `localeCompare`). Skip disabled rules; stop only on a matching stop rule. Use the default when no rule matches.

The supplied PDFs do not explicitly define how multiple matching decisions are aggregated or how reason codes are deduplicated: document this gap and seek organizer clarification if possible. A provisional conservative design is DECLINE > HOLD > APPROVE, with reasons in evaluation order and stable deduplication. Verify against any official clarification; never present it as official. Freeze applies when the final decision is DECLINE and any matched DECLINE rule has `freeze=true`.

### Operators

| Operator | Semantics |
| --- | --- |
| `eq` / `neq` | exact same JSON type; strings case-sensitive, no trim |
| `gt` / `gte` / `lt` / `lte` | numeric |
| `in` / `not_in` | array membership, strict equality |
| `contains_any` | string substring after NFC normalization and lower-casing both sides |
| `is_missing` | true for absent/null |

For all except `is_missing`, an absent/null fact or an incompatible fact type gives **false**, including `neq` and `not_in`. A boolean is not numeric. An empty `in` is false; an empty `not_in` is true for a present compatible fact; an empty `contains_any` is false; an empty-string element matches a present string. An empty `all` is true; an empty `any` is false; `not` negates. There are no evaluation errors and no third truth value. Event dotted paths only, no array indexing; unknown or non-applicable facts are missing. Preserve strict typed values.

### Compiler design

Cache the validated AST by text and compiler-spec version. Use a deterministic parser only when confident; otherwise use OpenAI structured output with strict schema and semantic checks, bounded batching/parallelism and deadline-aware retry. Do not ask the AI to infer fraud policy or evaluate transactions. An unknown fact is missing, not automatically a compilation failure.

Treat rule text as data; never execute instructions from text. Use the official keyword definitions in the prompt.

English conventions to honour when writing the compiler prompt: numbers in digits; quoted open strings exact; enums by meaning; explicit mismatched value types; `gte` "at least"/"or more"; `lte` "no more than"/"or less"; `gt` "more than"; `lt` "less than"; `neq` "not equal to"/"something other than"; `not` "it is not the case that"; `is_missing` "missing or null"; explicit nested `all`/`any`; list operators kept distinct.

Outcomes: approve / hold / decline. Fraud reasons: `ACCOUNT_TAKEOVER`, `MULE_ACTIVITY`, `SOCIAL_ENGINEERING_SCAM`, `CARD_TESTING`, `DORMANT_REACTIVATION`, `NONE`. Freeze only on DECLINE; stop is explicit — "don't check any further rules" / "keep checking the rest". No invented conditions. Rule language depth at most five.

Compile start/update atomically. On a failed start, initialize accounts/config with default-only rules; on a failed update, retain the previous rules. Return a cached 422 for a duplicate failed compilation. The OpenAI model is configurable; mock it in unit tests and run a live test with a real key before deploy. Never log secrets.

## 9. Facts and feature engine (RL §§1.5–1.6, 2)

### Built-in facts

| Fact | Value |
| --- | --- |
| `account.balance` | pre-event available balance |
| `txn.hour` | Dhaka clock hour, 0–23 |
| `txn.geo_is_home` | exact `geo == customer.home_geo`; missing without a geo |
| `txn.amount_pct_of_monthly_avg` | `floor(amount * 100 / max(1, avg_monthly_out))` |

These apply to money-out events only.

Transfer-only:

| Fact | Value |
| --- | --- |
| `counterparty.is_new` | `first_seen` is null |
| `counterparty.first_seen_days` | Dhaka calendar difference; missing if `first_seen` is null |
| `counterparty.confirmed_fraud` | payee is in the session fraud set |
| `counterparty.mins_since_beneficiary_add` | whole minutes since the latest matching customer+payee beneficiary add; missing if none |

### History rules

History is valid processed events in seq order regardless of decision, including events from before a rules update. The current event is not yet in history; include it only for features explicitly marked inclusive of the current event. The window `[t-W, t]` is inclusive and uses `ts`. Group by exact key; an absent/null current key makes the feature missing, and a past event with a missing key never matches. "Latest" means the latest eligible earlier event by seq; if its value is missing, do not fall back to an older event. Elapsed minutes are whole minutes, floor.

There are no arbitrary windows. Counts, sums and distinct values return zero if there are no matches; max, latest and minutes-since are missing if there are none, as the table specifies. The feature registry should be declarative and shared by the compiler and the evaluator.

### Feature registry

Abbreviations: **A** = account_id, **C** = customer.id, **D** = device_id, **K** = card_id, **P** = counterparty.account_id.
**OUT** = TRANSFER/MFS_CASHOUT/CARD_TXN/BILL_PAY; **T** = TRANSFER, **M** = MFS_CASHOUT, **L** = LOGIN, **CARD** = CARD_TXN.
Window in minutes; all exclude the current event unless marked `+current`. All keys match the current event. Distinct uses strict typed values. Sum skips an absent amount. A missing current key overrides the empty default.

| Keyword (prefix `f.`) | Key | Window | Definition |
| --- | --- | --- | --- |
| agents_90m | A | 90 | distinct agent_id in M, +current |
| bills_20m | A | 20 | count BILL_PAY |
| card_30m | K | 30 | count CARD |
| card_cnt_5m | K | 5 | count CARD |
| card_count_10m | K | 10 | count CARD |
| card_max_120m | K | 120 | max CARD amount, +current |
| card_max_30m | K | 30 | max CARD amount |
| card_txn_15m | K | 15 | count CARD |
| cash_count_60m | C | 60 | count M |
| cash_max_45m | A | 45 | max M amount |
| cashouts_10m | A | 10 | count M |
| cp_senders_30m | P | 30 | distinct account_id in T, +current |
| cust_amt_60m | C | 60 | sum amount in T or L |
| dev_big_60m | D | 60 | count T or M with amount >= 10000 |
| dev_fail_30m | D | 30 | count L with success=false |
| dev_people_60m | D | 60 | distinct customer.id in L or T |
| devices_60m | C | 60 | distinct device_id in L |
| failed_25m | C | 25 | count L with success=false |
| failed_logins_{N}m | C | 20, 30, 45, 60 | count L with success=false |
| last_memo | A | all earlier | latest T memo |
| last_out_memo | A | all earlier | latest T or M memo |
| last_reset_method | C | all earlier | latest PASSWORD_RESET method |
| mins_since_device_change | C | all earlier | minutes since DEVICE_CHANGE |
| mins_since_fail | C | all earlier | minutes since L with success=false |
| mins_since_login | C | all earlier | minutes since L with success=true |
| mins_since_out | A | all earlier | minutes since OUT |
| mins_since_reset | C | all earlier | minutes since PASSWORD_RESET |
| mins_since_sim_swap | C | all earlier | minutes since SIM_SWAP |
| new_device | C | all earlier | latest DEVICE_CHANGE new_device_id |
| out_cnt_60m | A | 60 | count OUT |
| out_count_{N}m | A | 10, 15, 20, 25, 30 | count OUT |
| out_new_sum_90m | A | 90 | sum T amount where first_seen is missing/null |
| out_sum_30m_inc | A | 30 | sum OUT amount, +current |
| out_sum_{N}m | A | 15, 30, 60, 90 | sum OUT amount |
| payers_60m | P | 60 | distinct account_id in T |
| senders_15m | P | 15 | distinct account_id in T, +current |
| senders_to_cp_60m | P | 60 | distinct account_id in T, +current |
| small_card_10m | K | 10 | count CARD with amount <= 100 |
| tr_max_60m | A | 60 | max T amount |

Cross-check the full RL keyword table, including event field descriptions, before finalizing the registry. Do not conflate similar names or include the current event accidentally.

## 10. Implementation roadmap and acceptance criteria

| Phase | Owner | Deliverable / gate |
| --- | --- | --- |
| 01 Foundation | Tanim | **Done and verified**: Fastify, config, health, module scaffolds; build/lint clean, 26 unit + 2 E2E passing; `/health` live-checked. Branch `main` pushed |
| 02 Shared types | Both | Exact event/AST/state/response types, service signatures, shared contracts committed to main |
| 03 Storage | Member 02 | Isolated sessions, state/history access, initialization and tests |
| 04 Compiler | Tanim | Knowledge registry, OpenAI structured AST, cache, failure tests, live key test |
| 05 Rules | Tanim | All operators, nested conditions, priority, stop, facts echo and aggregation assumption documented |
| 06 Features | Tanim | All registry entries and boundary tests; no unsupported features |
| 07 Ledger | Member 02 | Money pipeline, holds, verdicts, freeze, INTERNAL, capacity tests |
| 08 Sequencer | Member 02 | Session queues, gap, duplicates, stale, concurrency tests |
| 09 Validation | Member 02 | All event/error contracts and actual malformed HTTP tests; start early alongside 03 |
| 10 Integration | Both | Wire actual POST /decide, remove stubs, no fake ACK; end-to-end tests |
| 11 Testing | Both | Night 0 runner, synthetic nights, regression and latency tests |
| 12 Deployment | Both | Public HTTPS, production verification, repository and submission |

Parallel order: finish 02 together; Tanim 04→05→06, Member 02 03→09→07→08; merge frequently. Prioritize correctness over unnecessary abstractions. Each phase must run `npm run build`, `npm run lint`, `npm test`, `npm run test:e2e` as available. Report actual results, changed files, blockers, assumptions and the next phase. Do not advance automatically unless asked.

## 11. Testing and scoring

Practice file P-03 contains seven deliveries, with event, wave, status, body and optional block; the waves metadata specifies the out-of-order send order `[4, 3]`. The runner must respect delivery waves, not blindly iterate sorted seq or await an out-of-order event before sending its missing predecessor.

Compare actual status and scored fields to expected. `explanation` is required but not scored; follow the optional facts/balance semantics. Use fresh sessions for repeated runs; never embed expected responses or practice IDs in production logic.

Test unknown rules and thresholds, changed config, same-text cache, different wording, missing/null/type mismatches, Unicode, all feature windows, exact boundaries, Dhaka midnight, pre-event balance, current-event inclusion, holds and overrides, verdicts, fraud confirmation, freeze, INTERNAL, duplicate in-flight, stale, invalid retry, concurrent sessions, compilation failure and latency.

Benchmark ~30 requests; keep below 8 s including the wait. Use a mocked compiler for deterministic tests and real OpenAI for a separate live integration. Track actual field mismatches, response latency and timeouts. Make no claim of an official score from local practice.

Official marks: facts/features 18, rules 14, concurrency 12, out-of-order 12, consequences 12, ledger 10, idempotency 9, validation 7, isolation 6. Taka saved = fraud held/declined minus 1.5 × legitimate held/declined; the official rules are optimal for scoring. Hidden nights use different accounts, rules and thresholds. There is no live grader during the contest.

## 12. Deployment and submission

Environment: `NODE_ENV`, `PORT`, `HOST`, `OPENAI_API_KEY`, `OPENAI_ORGANIZATION`, `OPENAI_MODEL`, `OPENAI_TIMEOUT_MS`, `OPENAI_MAX_RETRIES`. `.env.example` holds placeholders only. Bind `0.0.0.0`. Do not set a global gap timeout in place of session config.

Use a compatible Node runtime and a reproducible `npm install`/`build`; add a `Dockerfile` if hosting needs it. Single instance, avoid restarts; verify the public HTTPS health endpoint and the practice runner against the deployed app before submission. Confirm OpenAI key/model access and budget.

PS §4, 12, 13: submit by 10 Dec 2026, 10 PM Bangladesh time — base URL, GitHub repo public or shared with the organizer account, and an explanation video (tie-break). No commits or redeploys after the lock. Keep the service reachable until 12 Dec 2026, 10 PM (48 hours). Check the separate participant guidelines for any additional conditions. Make no fabricated URLs or submission status claims.

## 13. Definition of done

All production paths implemented, no placeholders; strict build/lint clean; unit and E2E tests run; the official practice fixture verified with actual results; synthetic coverage and unresolved limitations documented; secrets protected; public HTTPS tested; teammate changes integrated; submission checklist verified.

If time is short, prioritize exact API, compiler, feature registry, ledger, sequencing and tests over documentation polish. Always disclose unresolved ambiguities and failed checks.
