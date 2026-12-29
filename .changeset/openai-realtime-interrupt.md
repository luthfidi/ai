---
'@tanstack/ai-openai': patch
---

`interrupt()` with `openaiRealtime()` now stops the audio that still plays. Also, `mode` is now `'speaking'` while the assistant's audio plays, and it stays `'speaking'` until the audio ends. Before, `mode` went to `'listening'` when the model finished the response, which can be long before the audio ends.
