# OpenAI credential rotation checklist (P0-SEC-1)

Treat the previously exposed API key as **potentially compromised**.

**Do not** paste keys into chat, commits, screenshots, or tickets.

## Steps (human-operated)

1. Create a **new** OpenAI API key in the OpenAI dashboard.
2. Update **local** `.env` → `OPENAI_API_KEY=<new>` (file stays gitignored).
3. Update **Railway** service variable `OPENAI_API_KEY` for `nexus-sentinel-api` / production (dashboard or approved CLI).  
   - This may trigger a redeploy — do it **before** the submission lock.
4. Verify locally: `npm test -- --testPathPatterns=compiler.live` (expects pass with real key).
5. Verify production: `GET /health` → `{"status":"ok"}` and a unique-session `SESSION_START` with a novel rule (or empty rules).
6. Run remapped practice:  
   `npm run practice -- https://nexus-sentinel-api-production.up.railway.app --remap-session`
7. **Revoke** the old OpenAI key immediately after new key works.
8. Confirm old key fails authentication if reused.

## Agent policy

Agents must **not** rotate keys or change Railway secrets unless you explicitly approve that action in writing for the current turn.
