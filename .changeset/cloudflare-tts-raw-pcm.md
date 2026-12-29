---
'@tanstack/ai-cloudflare': patch
---

`cloudflareTTS` with `format: 'pcm'` now returns raw PCM. Before, the audio started with a WAV header, which players of raw PCM play as a click.
