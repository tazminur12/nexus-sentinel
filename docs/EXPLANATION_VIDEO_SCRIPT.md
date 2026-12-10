# Explanation video script (~3–5 min)

Speak only to **implemented and verified** behaviour. Do not claim an official score.

1. **Intro (20s)** — Nexus Sentinel, team Nexus-Aura, Night Watch: synchronous banking decide API for out-of-order synthetic nights.
2. **API (20s)** — `GET /health` → `{"status":"ok"}`. `POST /decide` one JSON event → one JSON response, no auth.
3. **Pipeline (45s)** — Validate → session sequencer (gap, duplicates, stale) → compile rules on start/update → features + deterministic rules → ledger (holds, INTERNAL, freeze, verdicts).
4. **AI role (40s)** — OpenAI compiles English to AST only. Night 0 texts also hit a deterministic parser. Cache + validation. Decisions never call the model.
5. **Demo (60s)** — Live `/health`, then practice runner against the **public HTTPS** URL: 7/7 scored fields. Mention latency under 8s.
6. **Ops (30s)** — Single instance, in-memory, Dockerfile/Railway, secrets in host env, no DB.
7. **Close (20s)** — Limitations: memory volatility, documented PDF ambiguities. Thank organizers.

Recording tip: show terminal practice report, not private `.env`.
