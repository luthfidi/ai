---
'@tanstack/ai-grok-build': patch
'@tanstack/ai-acp': patch
---

Report the real input and result of Grok Build tool calls over ACP. Before, each call that needed a permission check got the result `{"status":"completed"}` before the tool ran, and then a second result. A model that streams its tool arguments in parts gave a call with no input, or with only the first part.
