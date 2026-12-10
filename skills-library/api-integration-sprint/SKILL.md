---
name: api-integration-sprint
description: Integrate a third-party API quickly and safely: read the docs for the one endpoint you need, auth, rate limits, caching, mocks and error handling. Use when the app depends on an external API or a sponsor's API.
metadata:
  pack: hackathon
  version: 1
---
# API integration sprint

1. **Find the one endpoint** the demo needs. Read its request/response example and limits; ignore the rest.
2. **Call it with curl** first. Save a real response to `fixtures/<api>-<endpoint>.json`.
3. **Write a tiny client** in `lib/<api>.ts`: base URL, auth header from env, typed response, timeout (e.g. 10 s), one retry with backoff on 429/5xx.
4. **Cache** responses that do not change often (in memory or the DB) to save quota and speed up the demo.
5. **Mock mode**: when `MOCK_<API>=1` return the fixture. Use it for UI work and as a demo fallback.
6. **Errors**: map API errors to user messages; log the raw error server-side.

## Sponsor APIs
Ask the sponsor's mentors early. They often have higher limits, sandbox keys and know the gotchas. Mention them in the submission.
