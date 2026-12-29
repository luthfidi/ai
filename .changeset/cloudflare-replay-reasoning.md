---
'@tanstack/ai-cloudflare': patch
---

Send the thinking of an assistant message back to Workers AI models as `reasoning`. Before this fix, a model that thinks and calls tools lost its reasoning after each tool call.
