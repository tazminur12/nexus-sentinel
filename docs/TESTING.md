# Testing — Phase 11

Local QA audit for Nexus Sentinel (Night Watch). **These results are not an official contest score.**

Generated: 2026-12-10 (local). Fixture: `reference/Night_Watch_Night_0.json` (P-03) — never modified to hide failures.

---

## How to run

| Command | Purpose |
| --- | --- |
| `npm run build` | TypeScript / Nest compile |
| `npm run lint` | oxlint type-aware on `src/` + `test/` |
| `npm test` | Unit suites (Jest) |
| `npm run test:e2e` | HTTP E2E (health, validation, decide, synthetic nights) |
| `npm run practice -- [baseUrl]` | Official Night 0 runner (wave-aware, concurrent OOO) |
| `npm run bench -- [baseUrl] [burstSize]` | Latency / concurrency / gap / burst (~30) |

Practice and bench require a live process (`npm run start` or `start:prod`) on the target base URL (default `http://127.0.0.1:3000`).

Artifacts:

- `docs/practice-night0-report.json` — per-delivery scored-field report
- `docs/benchmark-report.json` — latency / burst / memory sample

---

## Official practice (Night 0 / P-03)

Runner: `scripts/run-practice.ts` + `scripts/practice-compare.ts`.

- Respects fixture `waves` including `ooo` order `[4, 3]` via **concurrent** in-flight sends (awaiting seq 4 before sending 3 lets the gap timer abandon 3 → false `STALE_SEQ`).
- Compares HTTP status and scored fields only: `decision`, `reason_codes`, `matched_rules`, `actions`, `balance_after`, `facts`, `error`.
- Does **not** fail on `explanation` (required, unscored).
- Facts compared with **sorted keys** (key order unscored); arrays remain order-sensitive.

### Actual run (this machine)

| Metric | Result |
| --- | --- |
| Total deliveries | 7 |
| Passed | 7 |
| Failed | 0 |
| Timeouts | 0 |
| Overall practice accuracy | **100%** |
| Error-code cases in fixture | none (all 200) |
| Latency p50 / p95 / max | 2.82 / 55.16 / 55.16 ms |

All seq 1–7 matched expected scored bodies. Max latency was the concurrent OOO wave (SIM_SWAP + LOGIN), still ≪ 8 s.

---

## Synthetic hidden-night coverage

Suite: `test/synthetic-nights.e2e-spec.ts` + `test/helpers/synthetic-fixtures.ts`.

Independent of Night 0 expected JSON. Scenarios:

| Scenario | Exercises |
| --- | --- |
| Nested priority + hold capacity + freeze | Rules, consequences, ledger |
| Concurrent INTERNAL + multi-session | Concurrency, isolation, INTERNAL credit |
| Duplicate / payload mismatch / stale after gap | Idempotency, out-of-order |
| Ruleset update + cached duplicate | Rules update, idempotency |
| FRAUD hold release + repeated verdict | Ledger / analyst verdicts |
| Invalid amount + unknown session | Validation |
| Forced compilation failure + cached 422 | Compiler failure path |
| Missing historical facts echoed as null | Facts / features |

Feature registry completeness (all 49 `f.*` + builtins) remains asserted in `src/modules/features/features.service.spec.ts` — not Night-0-specific.

---

## Scoring-oriented audit (local)

Official mark weights (PS) for orientation only — **no claimed official score**:

| Dimension | Weight | Local evidence |
| --- | --- | --- |
| Facts / features | 18 | Registry coverage matrix; synthetic missing-fact echo; unit boundary tests |
| Rule engine | 14 | Deterministic ATO-02/03; priority / stop / aggregation unit + synthetic |
| Concurrency | 12 | Parallel sessions in synthetic + bench (8 starts) |
| Out-of-order | 12 | Night 0 ooo wave; synthetic gap → `STALE_SEQ` |
| Financial consequences | 12 | Freeze, hold capacity override, FRAUD release |
| Ledger | 10 | Money-in credit, INTERNAL, insufficient funds, holds |
| Idempotency | 9 | Exact duplicate cache across rules update; in-flight coalescing unit tests |
| Validation | 7 | validation e2e + synthetic invalid / unknown session |
| Session isolation | 6 | Concurrent sessions with independent balances / rules |

Unresolved PDF ambiguities (documented, not invented as official):

- Multi-match decision aggregation: provisional **DECLINE > HOLD > APPROVE**, reasons in evaluation order with stable dedupe.
- Gap timer: starts when a future seq is blocked; **not** reset by further arrivals; on expiry abandons all missing slots before the lowest buffered seq (see sequencer header comment).

---

## Performance (local bench)

Command: `npm run bench` against `http://127.0.0.1:3000`.

| Metric | Result |
| --- | --- |
| Cold-start `GET /health` | ~23 ms (warm process; true cold Node start higher) |
| Concurrent 8 `SESSION_START` wall | ~6 ms |
| Burst 30 transfers wall | ~15 ms |
| Gap wait sample (`gap_timeout_ms=150`) | ~152 ms |
| Decide latency p50 / p95 / max | 0.45 / 4.7 / 152.1 ms |
| Over 8 s | **0** |
| Error count | **0** |
| Client RSS / heap (approx.) | ~266 / 138 MB |

Server-side heap is not instrumented in this script; RSS above is the **bench client** process. In-memory session maps grow with open nights — avoid redeploys during evaluation.

---

## Automated gate results (this run)

| Check | Result |
| --- | --- |
| `npm run build` | pass |
| `npm run lint` | pass (0 warnings / 0 errors) |
| `npm test` | pass — 20 suites, **193** tests (+ 1 skipped live OpenAI) |
| `npm run test:e2e` | pass — 4 suites, **16** tests |
| `npm run practice` | pass — 7/7 |
| `npm run bench` | pass — 0 errors, 0 over-budget |

---

## Defects found in Phase 11

| Finding | Root cause | Fix |
| --- | --- | --- |
| Synthetic stale-seq assertion flaked | SuperTest does not send until the Test is then’d/awaited; seq 4 never buffered before seq 3 | Start future request via `Promise.resolve(decide(...))` before waiting past gap |
| Practice runner report gaps (pre-11) | Missing latency / timeout / field-level mismatch report | Enhanced `run-practice.ts` + `practice-compare.ts` |

No production pipeline defects required code changes to match Night 0 expected bodies in this audit cycle.

---

## Remaining limitations

1. Live OpenAI compilation path is skipped in CI/unit unless `OPENAI_API_KEY` is set (`compiler.live.spec.ts`). Deterministic parser covers Night 0 / ATO family texts; novel wording still needs the model at deploy time.
2. In-memory state is lost on process restart; single instance only.
3. Aggregation and gap-timer reset semantics remain **team-documented** where PDFs are silent — verify against any organizer clarification.
4. Bench memory figures are client-side; production should monitor host RSS under concurrent nights.
5. No public HTTPS verification in this phase — Phase 12 deployment checklist.

---

## Production readiness (Phase 11 exit)

| Area | Status |
| --- | --- |
| `/health` + `/decide` pipeline | Ready |
| Night 0 practice accuracy | 100% locally |
| Synthetic edge / scoring probes | Covered in E2E |
| Build / lint / unit / E2E | Green |
| Sub-8s latency under burst ~30 | Met locally |
| Secrets | Keep `OPENAI_API_KEY` server-side; `.env` not committed |
| Deploy / public HTTPS / submission | See Phase 12 below |

## Phase 12 — production verification (actual)

| Check | Result |
| --- | --- |
| Base URL | `https://nexus-sentinel-api-production.up.railway.app` |
| `GET /health` | HTTP 200 `{"status":"ok"}` |
| Night 0 practice vs HTTPS | **7/7**, 0 timeouts, accuracy 100%, max ~605 ms |
| Production bench (burst 15) | 0 errors, 0 over 8s; concurrent 8 sessions OK |
| Deployed commit | `95586cd8d32ef59818817ccc5711ae90548c1698` (pinned) |
| Live OpenAI (local suite) | novel rules pass; compile ~4.5s &lt; 8s |
| Schema defect fixed | OpenAI enum budget (was 1010 → 400); ops validated post-response |

Not an official contest score. Keep single replica; avoid redeploys during the 48h evaluation window.
