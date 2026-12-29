---
'@tanstack/ai-grok': patch
---

`grokTranscription` now sends the audio file as the last form field, as the xAI API asks. Before, the file was the first field, and xAI can ignore the fields after it, such as `language` and `diarize`.
