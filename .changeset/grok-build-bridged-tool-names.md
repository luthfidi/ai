---
'@tanstack/ai-grok-build': patch
---

Report a `chat()` tool that Grok Build calls over ACP with its own name, input, and result. Before, each call had the name `use_tool`, and the result was in a wrapper of Grok.
