---
'@tanstack/ai-codex': patch
---

Keep the run going when Codex reconnects. Codex reports each retry of a lost connection as an `error` event, and the adapter ended the run at the first one.
