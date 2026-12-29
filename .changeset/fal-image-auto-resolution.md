---
'@tanstack/ai-fal': patch
---

`falImage` now sends the resolution of a size such as `auto_4K` to models with `aspect_ratio` and `resolution`, for example `fal-ai/nano-banana-pro`. Before, the model ignored the size and returned its default resolution.
