---
'@tanstack/ai-openai': patch
'@tanstack/ai-grok': patch
'@tanstack/ai-gemini': patch
---

Set `interrupted: true` on the realtime message that the user interrupts. Before, `openaiRealtime()` and `grokRealtime()` never set it, and `geminiRealtime()` set it on the message before the interrupted one.
