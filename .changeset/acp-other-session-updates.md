---
'@tanstack/ai-acp': patch
---

Keep the output of a subagent out of the answer of an ACP harness. An ACP agent can have more sessions on one connection. Before, the client did not look at the `sessionId` of an update, so the text, thoughts and tool calls of a Grok Build subagent came into the run as the agent's own.
