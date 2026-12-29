---
'@tanstack/ai-grok': patch
---

`grokRealtimeToken()` now reads the token that xAI returns. The response has `value` and `expires_at` at the top level. Before, the adapter looked for them in `client_secret` and threw "missing or malformed `client_secret`".
