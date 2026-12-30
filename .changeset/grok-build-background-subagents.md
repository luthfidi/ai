---
'@tanstack/ai-grok-build': patch
'@tanstack/ai-acp': patch
---

Wait for the background subagents of Grok Build over ACP. Before, the run ended with the first answer of the agent, and the adapter stopped the `grok` process while its subagents still worked. Their work and the answer with their results were lost. `startAcpSession` has a new `afterPrompt` option for this.
