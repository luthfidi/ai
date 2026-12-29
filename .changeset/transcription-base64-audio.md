---
'@tanstack/ai-elevenlabs': patch
'@tanstack/ai-fal': patch
---

`generateTranscription()` with ElevenLabs or fal now uploads the audio when `audio` is a plain base64 string. Before, the adapters sent the base64 text to the provider as if it was a URL.
