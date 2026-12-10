# Specification compliance matrix (Phase 13)

**Sources:** `Night_Watch_Problem_Statement.pdf` (PS), `Night_Watch_Rule_Language.pdf` (RL), Night 0 fixture.  
**Method:** PDF text extracted via `pypdf` (local `pdftotext` unavailable). Official PDFs override docs/code comments.

Status: `PASS` | `PARTIAL` | `GAP` | `AMBIG` | `UNVERIFIED`

| Spec ref | Requirement | Implementation | Tests | Status |
| --- | --- | --- | --- | --- |
| PS §5 | `GET /health` → 200 `{"status":"ok"}` | `HealthController` | e2e, prod curl | PASS |
| PS §5–8 | `POST /decide` sync JSON, no auth | `DecideController`/`DecideService` | e2e, practice | PASS |
| PS §12 | 8 s decide budget (compile counts) | `DECIDE_TIMEOUT_MS=8000`; OpenAI timeout ≤ remaining | live ~4s; risk if many novel rules | PARTIAL |
| PS §7 | 15 event types + envelopes | `EVENT_TYPES`, validation schemas | validation specs | PASS |
| PS §8.2 | Money / ACK / error bodies; `explanation` unscored | response builders | practice compare | PASS |
| PS §8.2 | `facts` for events reaching rules; no `event.*` | `stripEventFacts`, fact collector | decide/features | PASS |
| PS §8.4 | Error codes 400/409/422 exact `{error}` | `ApiError` filter | validation e2e | PASS |
| PS §6 | Session isolation | per-session Map + coordinators | synthetic e2e | PASS |
| PS §6.2 | Buffer, gap from `config.gap_timeout_ms`, stale, duplicates | `SequencerService` | sequencer specs | PASS |
| PS §6.2 | Gap timer start/reset | Documented: start on blocked future; **not** reset | unit + docs | AMBIG |
| PS §6 | Invalid must not consume seq; 422 does | sequencer comments + tests | sequencer | PASS |
| PS §10.2 | Money pipeline order | `LedgerService.precheck`/`apply` | ledger specs | PASS |
| PS §10.3 | Hold capacity → APPROVE + `HOLD_CAPACITY_EXCEEDED` | ledger apply | ledger/synthetic | PASS |
| PS §10.4–10.5 | Verdicts, freeze, INTERNAL | ledger | ledger specs | PASS |
| PS §11 | Scoring weights 18/14/12/12/12/10/9/7/6 | N/A (grader) | — | PASS (weights match) |
| RL §1.2 | Priority asc, id Unicode, enabled, stop | `rule-order`, `RulesService` | rules specs | PASS |
| RL §1.2–1.4 | Operators + missing/null semantics | `operators.ts` | operators specs | PASS |
| RL §1.2 | Multi-match **decision** aggregation | `decision-aggregate.ts` provisional DECLINE>HOLD>APPROVE | rules | AMBIG |
| RL §1.8 | 422 compile fail; start→default-only; update→retain | `getEffectiveRuleset` + decide | sessions specs | PASS |
| RL §1.7 | English conventions → AST | hybrid compiler | live + deterministic | PARTIAL |
| RL §2 | Full keyword table (builtins + f.*) | registry 8+49 vs RL `{N}` expansions | coverage matrix | PASS |
| RL §1.5–1.6 | History windows, +current, missing keys | `FeaturesService` | features specs | PASS |

## Ambiguities (not invented as official)

### A1 — Multi-match decisions (RL §1.2 / PS §8.2)
**Text:** Stop prevents evaluating later rules; `matched_rules` / `reason_codes` come from matched rules. PDFs do **not** state whether the singular `decision` is severity-ranked, last-wins, or first-wins when several non-stop rules match with different decisions.

**Competing interpretations:**
1. Provisional severity: DECLINE > HOLD > APPROVE (implemented).
2. Last matching rule’s decision wins.
3. First matching rule’s decision wins; later matches only for reasons/ids.

**Consequence:** Hidden nights with overlapping non-stop HOLD+DECLINE rules may diverge.

### A2 — Gap timer reset (PS §6.2)
**Text:** Wait `gap_timeout_ms` for missing seq; nights use 1500 ms; OOO stagger ≤100 ms.

**Implemented:** Timer armed when a future seq is buffered; not reset by further future arrivals; on expiry abandon all missing before lowest buffered.

**Competing:** Reset timer on each new buffered future seq.

**Consequence:** Multi-gap waves may skip earlier or later than another legal reading.
