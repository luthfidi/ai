---
'@tanstack/ai-grok-build': patch
'@tanstack/ai-acp': patch
---

Keep a Grok Build run over ACP going when the agent makes a plan first. Before, nothing answered the plan approval of Grok, so Grok cancelled the turn and the run ended with no work done. `startAcpSession` has a new `onExtRequest` option for the vendor requests of a harness.
