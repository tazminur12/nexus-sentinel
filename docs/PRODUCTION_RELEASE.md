# Production release record

**Released:** 2026-12-10 (before submission lock)  
**Classification:** READY WITH DOCUMENTED LIMITATIONS  
**Official marks:** not claimed.

## Identifiers

| Field | Value |
| --- | --- |
| GitHub | https://github.com/tazminur12/nexus-sentinel |
| Final commit | `b13e70cace63514ceeee1c3761b728cbb9f2cf43` |
| HTTPS URL | https://nexus-sentinel-api-production.up.railway.app |
| Railway pin | same commit (auto-deploy from later pushes disabled while pinned) |
| Replicas | 1 (ams) |
| Domain port | 8080 |

## Production verification (this release)

| Check | Result |
| --- | --- |
| `GET /health` | 200 `{"status":"ok"}` (~0.54 s) |
| Night 0 remapped practice | **7/7**, 0 timeouts, max ~310 ms (`P-1796913364905-4qwsaoyh`) |
| Novel 2-rule OpenAI `SESSION_START` | 200 ACK in **~5.69 s** (&lt; 8 s) |
| Concurrent 5 empty starts | all 200, max ~1.0 s |

OpenAI env vars preserved (not rotated). Existing key treated as **exposure risk unresolved** (documented only).

## Do not after lock

- Push / redeploy / unpin without organizer guidance  
- Rotate keys mid-evaluation unless forced by compromise response plan  

## Human remaining

- Organizer submission form  
- Explanation video  
- 48h uptime watch  
