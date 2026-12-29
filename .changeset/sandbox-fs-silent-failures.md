---
'@tanstack/ai-sandbox-docker': patch
'@tanstack/ai-sandbox-cloudflare': patch
'@tanstack/ai-sandbox-vercel': patch
---

`fs.mkdir`, `fs.remove`, and `fs.rename` now reject when the command in the sandbox fails. Before, they resolved, so a move of a missing file or a delete without permission looked successful. The other sandbox providers already reject.
