---
'@tanstack/ai-openai': patch
---

Accept custom `WIDTHxHEIGHT` sizes such as `2048x2048` and `3840x2160` for the `gpt-image` models. Before, the adapter threw an error for every size except `1024x1024`, `1536x1024`, `1024x1536`, and `auto`.
