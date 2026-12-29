---
'@tanstack/ai-claude-code': patch
---

`modelOptions.forkSession` now works. Before, the adapter did not pass it to Claude Code, so a resumed run continued the original session.
