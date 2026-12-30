---
'@tanstack/ai-sandbox': patch
---

Fail the run when a git clone of the workspace or of a `gitSkill` fails. Before, the error was dropped, so the agent started in an empty workspace. The other `sandbox.git` calls now also reject when git fails.
