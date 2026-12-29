---
'@tanstack/ai-openai': patch
'@tanstack/ai-grok': patch
---

Keep the full assistant text in realtime sessions. `pendingAssistantTranscript` now has all the words so far with `openaiRealtime()` and `grokRealtime()`. Before, it had only the last piece. With `grokRealtime()`, the finished assistant message now has its text. Before, `parts` was empty when xAI's `response.done` had no output.
