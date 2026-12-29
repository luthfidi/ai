---
'@tanstack/ai-fal': patch
---

`falAudio`, `falSpeech`, and `falVideo` now read the result of models that return the file in another shape. This covers `audio_file` (for example `fal-ai/stable-audio`), `audio_url` as a file object (`fal-ai/f5-tts`), and a list of files (for example `mirelo-ai/sfx-v1.5/video-to-audio` and `veed/video-background-removal`). Before, these models finished on fal and the adapter then failed with "Audio URL not found" or "Video URL not found". For a list, the result has the first file.
