# Hidden-test readiness (Phase 13)

Not an official score prediction. Night 0 ≠ hidden nights (PS §14).

## Scoring dimensions (PS §11 — verified)

| Dimension | Weight | Evidence | Risk |
| --- | --- | ---: | --- |
| Facts & features | 18 | 8 builtins + 49 `f.*`; coverage matrix; unit boundaries | Medium — window/key edge cases |
| Rule engine | 14 | Operators + stop/priority; **aggregation AMBIG** | High if multi-match conflicts appear |
| Concurrency | 12 | Session coordinators; synthetic dual-session | Medium |
| Out-of-order | 12 | Sequencer + Night 0 ooo; gap AMBIG | Medium–High |
| Consequences (Taka) | 12 | Rules effect scoring | High if compile wrong |
| Ledger | 10 | Pipeline + verdicts + capacity | Low–Medium |
| Idempotency | 9 | Cache + in-flight hash | Low–Medium |
| Validation | 7 | Schema + e2e errors | Low |
| Isolation | 6 | Separate Maps/queues | Low |

## Novel natural-language rules (independent expected ASTs)

Derived **before** relying on production compiler. `det` = deterministic parser hit.

| # | Text (summary) | Expected when (sketch) | then / stop | Path |
| ---: | --- | --- | --- | --- |
| 1 | amount more than 1750 → decline mule, keep checking | `event.amount` gt 1750 | DECLINE MULE freeze=false stop=false | OpenAI (live OK) |
| 2 | amount at least 900 → hold card testing, keep checking | amount gte 900 | HOLD CARD_TESTING stop=false | det |
| 3 | amount ≥1 decline dormant + freeze + stop | amount gte 1 | DECLINE DORMANT freeze=true stop=true | det |
| 4 | amount more than 8800 AND last_out_memo contains "urgent"/"gift" → SE freeze stop | all[gt 8800, contains_any] | DECLINE SE freeze stop | OpenAI (live OK) |
| 5 | mins_since_sim_swap missing → hold dormant, keep checking | is_missing | HOLD DORMANT stop=false | OpenAI (live OK) |
| 6 | failed_logins_45m ≥2 AND sim ≤60 → hold ATO keep | all[gte2, lte60] | HOLD ATO stop=false | det (ATO-03 family) |
| 7 | Official ATO-02 Night 0 wording | official example AST | DECLINE ATO freeze stop | det (ATO-02 family) |
| 8 | not (amount ≥100) → approve NONE keep | not gte 100 | APPROVE NONE stop=false | OpenAI / leaves |
| 9 | geo_is_home eq true → approve keep | txn.geo_is_home eq true | APPROVE | OpenAI |
| 10 | counterparty.is_new eq true → hold SE keep | is_new eq true | HOLD SE | OpenAI |
| 11 | out_count_10m ≥3 → decline mule freeze stop | f.out_count_10m gte 3 | DECLINE MULE freeze stop | OpenAI |
| 12 | devices_60m ≥2 → hold ATO keep | f.devices_60m gte 2 | HOLD ATO | OpenAI |
| 13 | card_cnt_5m ≥5 → decline card testing freeze stop | f.card_cnt_5m gte 5 | DECLINE CARD freeze stop | OpenAI |
| 14 | amount in [100,200,300] → hold keep | amount in […] | HOLD | OpenAI |
| 15 | segment neq STUDENT → approve keep | event.customer.segment neq | APPROVE | OpenAI |
| 16 | last_memo contains_any [""] → … | empty-string element | — | OpenAI |
| 17 | any(amount≥50k, out_count_10m≥1) with sim+new payee | ATO shape | DECLINE | det if 50k/10/60 |
| 18 | disabled rule text ignored | n/a | skipped | rules engine |
| 19 | equal priority, id order | R-A before R-B | order | rule-order unit |
| 20 | unknown keyword → missing fact false leaves | missing | no match / default | RL §1.6 |

**Compiler dependency:** Rules 1,4,5,9–16 largely need live OpenAI. Large SESSION_START batches of novel text risk **exceeding 8s** (observed ~4s/rule; concurrency 3).

## Adversarial synthetic nights (recommended; not all executed this audit)

1. Multi-gap OOO with 1500 ms gap + near-boundary late fills.  
2. Non-stop HOLD then DECLINE same event (aggregation AMBIG probe).  
3. RULES_UPDATE mid-queue with buffered money-out.  
4. Failed compile SESSION_START then money-out → default only.  
5. Concurrent INTERNAL A↔B two sessions.  
6. Hold capacity at Dhaka hour boundary.  
7. Duplicate in-flight + PAYLOAD_MISMATCH.  
8. FEATURE window inclusive edges ±1s / ±1m.  
9. Large safe-integer amounts.  
10. Remapped session IDs on production (never reuse fixture `S-014`).

## Production Night 0 re-run caution

Fixture session_id is **`S-014`**. Production is in-memory and already saw that session in Phase 12. Re-running official practice against prod without remapping can yield false STALE/mismatch. Prefer unique sessions for ongoing probes.
