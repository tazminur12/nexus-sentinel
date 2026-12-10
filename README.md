# Nexus Sentinel

AI-assisted **Night Watch** banking rule enforcement API for BYTE CITY AI Hackathon (RUET CSE Fest 2K27).

**Team:** Nexus-Aura  
**Stack:** NestJS + Fastify, strict TypeScript, in-memory sessions, OpenAI **only** for English→AST rule compilation.

Local practice results are **not** an official competition score.

## Problem and solution

The grader streams synthetic banking events (late, duplicated, out of order). The service must:

1. Validate and sequence events per session (`gap_timeout_ms`).
2. Compile spoken English rules into the official rule AST (cache → deterministic → OpenAI).
3. Resolve built-in facts and historical `f.*` features from pre-event state.
4. Evaluate rules deterministically (operators, stop, priority).
5. Apply the money ledger (holds, INTERNAL, freeze, analyst verdicts).
6. Answer `POST /decide` synchronously within **8 seconds**.

No fraud “policy invention”, no frontend, no database, no Redis, no auth on grader routes.

## Architecture

```
POST /decide
  → Validation → Sequencer (session queue / gap / cache)
    → SESSION_START / RULES_UPDATE → Compiler
    → Money / ACK / ANALYST_VERDICT → Ledger
    → Features + Rules → Ledger apply → HttpResult
GET /health → {"status":"ok"}
```

Modules: `validation`, `sessions`, `sequencer`, `ledger`, `compiler`, `features`, `rules`, `decide`, `storage` (in-memory Map).

## AI compiler strategy

- **Cache** by rule text + compiler spec version.
- **Deterministic parser** for unambiguous official wording (Night 0 ATO texts).
- **OpenAI structured outputs** for novel English; Ajv + semantic checks; one repair retry.
- Never sends balances/history to the model; never uses the model for per-transaction decisions.

## Deterministic evaluation

Lower priority first; ties by ascending Unicode ID. Skip disabled. Stop only on matching stop rules. Provisional multi-match aggregation: DECLINE > HOLD > APPROVE (PDF gap — documented).

## Banking state

Session-local balances, open holds, hourly hold capacity (Dhaka clock), freezes until night end, fraud payee set, response cache. INTERNAL APPROVE credits receiver immediately; HOLD does not.

## Concurrency and sequencing

Per-session queues; no global mutex. Buffer future seqs; abandon missing after `gap_timeout_ms`. Exact duplicates return cached responses; payload mismatch → `409 PAYLOAD_MISMATCH`; late missing → `409 STALE_SEQ`.

## Installation

```bash
npm ci
cp .env.example .env   # set OPENAI_API_KEY — never commit .env
npm run build
npm run start:prod
```

Bind is `HOST` (default `0.0.0.0`) and `PORT` (host-injected in production).

## Environment variables

See [`.env.example`](.env.example).

| Variable | Purpose |
| --- | --- |
| `PORT` / `HOST` | Listen address |
| `NODE_ENV` | Use `production` in deploy |
| `OPENAI_API_KEY` | Rule compilation only |
| `OPENAI_MODEL` | Default `gpt-4o-mini` |
| `OPENAI_TIMEOUT_MS` | Per-call timeout (keep &lt; 8s budget) |
| `OPENAI_MAX_RETRIES` | SDK retries |
| `OPENAI_ORGANIZATION` | Optional |

## Testing

```bash
npm run lint
npm test                 # includes live OpenAI when .env has a real key
npm run test:e2e
npm run practice -- http://127.0.0.1:3000
npm run bench -- http://127.0.0.1:3000 30
```

Details: [`docs/TESTING.md`](docs/TESTING.md), [`docs/SPEC_AUDIT.md`](docs/SPEC_AUDIT.md).

## Deployment

Single instance. Dockerfile included. Example (Railway):

1. Set `NODE_ENV=production`, `HOST=0.0.0.0`, OpenAI vars as secrets.
2. Deploy one service; generate HTTPS domain.
3. Disable unnecessary restarts/sleep; no autoscaling replicas.
4. Verify: `curl https://<host>/health` → `{"status":"ok"}`
5. `npm run practice -- https://<host>`

Do not redeploy after the submission lock.

## Verified local results (Phase 11–12)

| Check | Result |
| --- | --- |
| Build / lint | pass |
| Unit | 193+ (live OpenAI suite when keyed) |
| E2E | 16 pass |
| Night 0 practice | 7/7 local |
| Live OpenAI novel rules | pass (~4.5s compile, &lt; 8s) |
| Schema enum budget | fixed (was &gt;1000 → OpenAI 400) |

**Public HTTPS (verified):** https://nexus-sentinel-api-production.up.railway.app  

Production Night 0 practice (2026-12-10): **7/7**, 0 timeouts, max latency ~605 ms (not an official score).

## Known limitations

- In-memory state lost on restart; single instance only.
- Aggregation / gap-timer reset semantics are documented team choices where PDFs are silent.
- Novel rule English depends on OpenAI availability and budget.
- Practice accuracy ≠ official score.

## Explanation video (outline)

See [`docs/EXPLANATION_VIDEO_SCRIPT.md`](docs/EXPLANATION_VIDEO_SCRIPT.md).
