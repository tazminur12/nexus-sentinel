# Final submission checklist

Deadline: **10 December 2026, 10:00 PM Bangladesh time**.  
Do **not** commit/redeploy after the lock. Keep service up **48 hours**.

## Identifiers

| Item | Value | Status |
| --- | --- | --- |
| HTTPS base URL | https://nexus-sentinel-api-production.up.railway.app | Verified health this audit |
| GitHub | https://github.com/tazminur12/nexus-sentinel | Pushed |
| Runtime commit (pinned) | `95586cd8d32ef59818817ccc5711ae90548c1698` | Railway pin |
| Docs tip (optional) | `931b73fc64514093421e8984a322017677e2a8cc` | Docs only; not runtime |

## Pre-lock human actions

- [ ] Rotate OpenAI API key (P0-SEC-1); set Railway `OPENAI_API_KEY`; revoke old key
- [ ] After rotation, smoke: `/health` + unique-session `SESSION_START` (expect ACK or intentional 422)
- [ ] Confirm Railway single replica, no sleep, credits for 48h
- [ ] Confirm GitHub visibility / organizer access
- [ ] Record & upload explanation video (`docs/EXPLANATION_VIDEO_SCRIPT.md`)
- [ ] Submit organizer form: URL + repo + video
- [ ] Do **not** unpin Railway to tip commits after lock unless intentional redeploy approved
- [ ] Avoid re-running Night 0 practice on prod with session `S-014`

## Engineering (optional, needs approval)

- [ ] Practice runner session-id remap for remote URLs
- [ ] Deadline-aware OpenAI short-circuit
- [ ] Aggregation/gap clarification note in video

## Do not

- [ ] Force-push / rewrite history
- [ ] Commit `.env`
- [ ] Add database mid-evaluation
- [ ] Autoscale replicas
- [ ] Redeploy after lock
