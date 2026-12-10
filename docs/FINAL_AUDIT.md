# FINAL AUDIT — Nexus Sentinel (Phase 13)

**Team:** Nexus-Aura · **Date:** 2026-12-10 (Asia/Dhaka)  
**Auditor mode:** Read-only first; **no push, no Railway mutate, no credential rotation** in this phase.  
**Readiness:** **READY WITH DOCUMENTED LIMITATIONS**

These results are **not** official competition marks.

---

## 1. Executive summary

Independent re-verification confirms green local gates, live OpenAI suite, local Night 0 7/7, and production `/health` + unique-session `SESSION_START`. Production remains pinned to runtime commit `95586cd`. Tip commit `931b73f` is documentation-only.

No P0 **financial corruption** or **fake ACK** path was found in code review + ledger/sequencer tests.

Highest residual risks for hidden nights:

1. **Multi-match decision aggregation** is not defined in the official PDFs; implementation uses provisional DECLINE > HOLD > APPROVE (**AMBIG / P1**).
2. **Gap-timer reset** is a documented team choice where PS §6.2 is incomplete (**AMBIG / P1**).
3. **Novel-rule compilation latency** (~4 s/rule live) can breach the **8 s** request budget for large/novel SESSION_START or RULES_UPDATE batches (**P1**).
4. Deterministic parser is **family/pattern-based** (ATO-02/03 + simple “at least” amount), not a full RL §1.7 grammar — hidden novel English depends on OpenAI (**P1**).
5. **OpenAI key exposure** in prior agent/chat context remains a **P0 security human task** (rotate before lock; do not print key).

---

## 2. Specification compliance

See `docs/SPEC_COMPLIANCE_MATRIX.md`. Official PDFs were extracted with `pypdf` (`pdftotext` missing on host). Scoring weights in PS §11 match the reported table.

---

## 3. Findings

### P0 — Critical

| ID | Finding | Location | Spec | Root cause | Repro | Expected | Actual | Fix | Regression |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P0-SEC-1 | OpenAI API key was readable in prior session context / risk of leakage | Human ops / `.env` (gitignored) | PS ops / security | Agent read `.env` during Phase 12 deploy wiring | Any log of that session | Key only in host secrets | Exposure risk | **Human:** rotate key, update Railway var, revoke old key **before** submission lock | Confirm old key rejected; `/decide` SESSION_START still compiles |

No P0 ledger double-apply / negative-balance race was evidenced under current single-threaded per-session drain.

### P1 — High

| ID | Finding | Location | Spec | Notes |
| --- | --- | --- | --- | --- |
| P1-AGG-1 | Multi-match `decision` aggregation provisional | `src/modules/rules/decision-aggregate.ts` L7–L18, L27–L33 | RL §1.2 / PS §8.2 | PDF silent; severity hierarchy may be wrong vs first/last-wins |
| P1-GAP-1 | Gap timer not reset on further future arrivals | `sequencer.service.ts` L208–L263, L277–L280 | PS §6.2 | Documented choice; alternate reading exists |
| P1-AI-LAT-1 | Live compile ~4s/rule; many novel rules + retries can exceed 8s | `compiler.service.ts` concurrency 3; `OPENAI_TIMEOUT_MS=6000` | RL §1.8 / PS §12 | Parallelism helps but N≫3 still risky |
| P1-AI-DET-1 | Deterministic path is Night-0-family / amount-at-least heuristics, not full grammar | `deterministic-parser.ts` L115–L205 | RL §1.7 | Wrong family false-positive risk if wording overlaps; most novel → OpenAI |
| P1-PROD-SID-1 | Night 0 fixture session `S-014` already used on prod in-memory | `reference/Night_Watch_Night_0.json` | PS §6 isolation | Re-practice without remap → false failures / polluted state |

### P2 — Medium

| ID | Finding | Location | Notes |
| --- | --- | --- | --- |
| P2-OBS-1 | `@nestjs/observe` dependency unused | `package.json` | Extra dep; not wired (OK for contest) |
| P2-PORT-1 | Dockerfile defaults `PORT=3000`; Railway injects 8080 | `Dockerfile` | Domain must match listen port (already fixed to 8080) |
| P2-BENCH-1 | Client RSS reported in bench ≠ server RSS | `scripts/run-benchmark.ts` | Documented in TESTING.md |
| P2-REPORT-1 | `npm run practice` overwrites `docs/practice-night0-report.json` | scripts | Local re-run during audit dirty’d working tree |

### P3 — Low

| ID | Finding | Notes |
| --- | --- | --- |
| P3-DOC-1 | README Phase 01 stubs historically stale; now updated | Cosmetic |
| P3-PDFTOOL-1 | Host lacks `pdftotext`; audit used `pypdf` | Process note |

---

## 4. Rule compiler accuracy

| Path | Evidence |
| --- | --- |
| Deterministic | Night 0 ATO texts → det; “at least N” amount rules → det |
| Live OpenAI | `compiler.live.spec.ts` 6/6 this audit (~3990–4051 ms) |
| Schema enum budget | `rule-json-schema.spec.ts` enum total = 9 ≤ 1000 |
| Cache | SHA256(`COMPILER_SPEC_VERSION` + text) — no cross-text reuse |
| Atomicity | Ruleset compile throws → no partial set; update retains previous |
| OpenAI data | Rule text + knowledge prompt only (no history/balances) |

**Night 0 practice** uses deterministic compilation, not live OpenAI.

---

## 5. Feature coverage

| Kind | Count | Evidence |
| --- | ---: | --- |
| Built-ins | 8 | `BUILTIN_FACT_NAMES` |
| `f.*` | 49 | `FEATURE_REGISTRY.length` after `{N}` expansion |
| Unimplemented vs keyword list | 0 | `unimplementedOfficialFeatures()` |

Independent RL PDF scrape lists template names (`f.out_count_{N}m`, etc.); expansion matches AGENTS/RL table intent.

---

## 6. Financial integrity

Reviewed `LedgerService` pipeline vs PS §10.2–10.5. Unit coverage includes FRAUD/LEGIT, repeated verdicts, capacity, INTERNAL, freeze. Invariants: safe integer arithmetic; HOLD reserves; DECLINE no money; capacity override clears freeze path by using **final** decision. **No P0 corruption found.**

---

## 7. Concurrency & sequencing

Per-session coordinators; no lock while waiting for gap; duplicates/in-flight/stale covered in unit tests; synthetic e2e covers isolation + stale after gap. Gap reset remains **AMBIG**.

---

## 8. Validation & errors

Error catalog exercised in validation e2e/unit. Malformed JSON mapped via Fastify filter (per architecture). Precedence not exhaustively cross-product tested for every overlapping failure.

---

## 9. Security

| Check | Result |
| --- | --- |
| `.env` gitignored | PASS |
| `.env.example` placeholders | PASS |
| `git grep` for live keys in tree | only test string `sk-123` in filter spec |
| Stack traces in API body | official errors are `{error}` codes |
| Prompt injection | rule text treated as data in user message; system prompt fixed |
| Cross-session | separate session state |
| **Key rotation** | **REQUIRED human action (P0-SEC-1)** |

---

## 10. Local test results (executed this audit)

| Command | Exit | Result |
| --- | ---: | --- |
| `npm run build` | 0 | pass |
| `npm run lint` | 0 | pass (0 issues) |
| `npm test` | 0 | **22 suites, 199 tests** (incl. live OpenAI) |
| `npm run test:e2e` | 0 | **4 suites, 16 tests** |
| `npm run practice` (local :3000) | 0 | **7/7**, 0 timeouts, max ~15 ms |

---

## 11. Production verification (executed this audit)

| Check | Result |
| --- | --- |
| Base URL | https://nexus-sentinel-api-production.up.railway.app |
| `GET /health` | **200** `{"status":"ok"}` |
| Unique `SESSION_START` | **200** ACK (~0.45 s) |
| Runtime pin | `95586cd…` (Railway `commitSha`) |
| Replicas | `ams` **numReplicas: 1** |
| Full Night 0 on prod | **Not re-run** (session `S-014` collision risk); Phase 12 reported 7/7 |

---

## 12. Performance

| Scenario | Sample | Notes |
| --- | --- | --- |
| Local Night 0 | n=7 | p50 ~1.5 ms, max ~15 ms |
| Live compile | n=2 printed | ~4.0–4.1 s each (&lt; 8 s) |
| Phase 12 prod Night 0 | n=7 | max ~605 ms (historical) |
| Phase 12 prod bench | burst 15 | 0 over 8 s (historical) |
| Deadline risk | analytical | `ceil(N/3)*~4s` can exceed 8 s for novel rulesets |

---

## 13. Known limitations

- In-memory state; restart clears nights.  
- Aggregation & gap-timer AMBIG.  
- Novel English → OpenAI dependency + latency.  
- Practice fixture session id unsafe for repeated prod runs.

---

## 14. Unverified

- Organizer GitHub access / private-repo share.  
- Railway credit balance for full 48h.  
- OpenAI org rate limits under grader load.  
- Participant Guidelines PDF (not in `reference/`).  
- Exact multi-match official clarification (none in supplied PDFs).

---

## 15. Recommended fixes (await approval — do not apply to prod yet)

1. **Human:** rotate OpenAI key; update Railway; revoke old.  
2. Add remapping of `session_id` in practice runner for deployed targets.  
3. Harden deadline: refuse/skip OpenAI attempt when remaining &lt; timeout; fail fast to 422 rather than overrun.  
4. Document aggregation choice in submission video/README; seek organizer clarification if available.  
5. Expand deterministic grammar cautiously **or** force OpenAI when family match confidence incomplete (avoid wrong AST).  
6. Optional: add multi-match HOLD+DECLINE unit characterizing current behavior as regression baseline.

---

## 16. Remaining human tasks

See `docs/FINAL_SUBMISSION_CHECKLIST.md`.

---

## 17. Final readiness decision

# READY WITH DOCUMENTED LIMITATIONS

Supported by executed gates, production health, and absence of proven P0 financial/API contract breaks — **contingent on** completing key rotation and submission form/video before the lock, and accepting AMBIG/P1 compile-latency risks on hidden nights.
