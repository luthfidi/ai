---
'@tanstack/ai-gemini': patch
---

Keep the transcript of `geminiRealtime()` sessions. `messages` now has the words of the user, and `pendingAssistantTranscript` is empty again after each answer. Before, the adapter waited for a `finished` flag that the Live API does not send. The adapter also asks for transcripts by default now. To turn them off, set `outputModalities: ['audio']`.
