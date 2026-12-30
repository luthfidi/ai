---
'@tanstack/ai-opencode': patch
---

Fix runs that never end because OpenCode waits for an answer. The adapter now answers the permission requests of subagents (the `task` tool) with the same rules as the main agent. New sessions no longer offer the `question` tool, because a headless server has no person to answer it.
