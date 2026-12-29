---
'@tanstack/ai-openai': patch
'@tanstack/ai-grok': patch
---

Make push-to-talk work with `openaiRealtime()` and `grokRealtime()`. With `vadMode: 'manual'`, `stopListening()` now sends the recorded audio and asks for a response, and `startListening()` drops the audio from before the turn. Before, the model never answered.
