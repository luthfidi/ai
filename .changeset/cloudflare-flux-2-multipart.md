---
'@tanstack/ai-cloudflare': patch
---

`cloudflareImage` now works with the FLUX.2 models, such as `@cf/black-forest-labs/flux-2-dev`. These models take their inputs only as multipart form data, and the adapter sent JSON.
