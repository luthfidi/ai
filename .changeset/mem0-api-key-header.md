---
'@tanstack/ai-memory': patch
---

Send the `apiKey` of `mem0()` in the `X-API-Key` header. Before, it went out as a bearer token, which a mem0 server rejects with a 401, so `recall` found nothing and `save` stored nothing.
