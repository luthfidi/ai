---
'@tanstack/ai-cloudflare': patch
---

`cloudflareTranscription` now sends the audio as a list of bytes to `@cf/openai/whisper` and `@cf/openai/whisper-tiny-en`, as their input schema asks. Before, it sent base64, which only `@cf/openai/whisper-large-v3-turbo` takes.
