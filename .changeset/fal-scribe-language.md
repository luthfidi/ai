---
'@tanstack/ai-fal': patch
---

`falTranscription` now sends `language` to the ElevenLabs speech-to-text models. Before, the option had the wrong name for these models. The result now also has the detected language, the duration, the word times, and the segments of the models that return them in `language_code`, `duration`, `words` and `segments`.
