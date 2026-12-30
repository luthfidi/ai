---
'@tanstack/ai-isolate-cloudflare': patch
---

Apply `timeout` and the abort signal to the full Code Mode execution, tool calls included. Tool calls of one round now run at the same time, and each console line is in the logs only once.
