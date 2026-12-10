# Phase 12 — submission readiness

**Team:** Nexus-Aura · **Project:** Nexus Sentinel  
**Deadline:** 10 Dec 2026, 10:00 PM Bangladesh time (do not commit/redeploy after lock)

## Submission fields

| Field | Value |
| --- | --- |
| Public HTTPS base URL | https://nexus-sentinel-api-production.up.railway.app |
| GitHub repository | https://github.com/tazminur12/nexus-sentinel |
| Final application commit | `95586cd8d32ef59818817ccc5711ae90548c1698` |
| Explanation video | Record from `docs/EXPLANATION_VIDEO_SCRIPT.md` (not uploaded by this agent) |

## Uptime plan (48h evaluation)

- Single Railway replica in `production` (ams).
- Service source **pinned** to the commit above (no auto-deploy from later pushes until unpinned).
- In-memory state: avoid process restarts/redeploys during evaluation.
- OpenAI key/model configured on the host; monitor usage/billing separately.
- Health probe: `GET /health` → `{"status":"ok"}`.

## Verified results (do not invent)

See `docs/TESTING.md` Phase 12 section and regenerated `docs/practice-night0-report.json` / `docs/benchmark-report.json` from the HTTPS run.

## Remaining human tasks

1. Submit the form (URL + repo + video) before the deadline.
2. Record/upload the explanation video.
3. Confirm organizer GitHub access if the repo is private.
4. **Rotate the OpenAI API key** if it was ever pasted into chat/logs; update Railway variable after rotation (that will redeploy — do it **before** the lock if needed).
5. Confirm Railway account has enough credit for 48h.
