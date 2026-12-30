---
'@tanstack/ai-sandbox-daytona': patch
'@tanstack/ai-sandbox-sprites': patch
'@tanstack/ai-sandbox-vercel': patch
---

`resume()` now rejects when the provider cannot look up the sandbox, for example after a network failure or with a wrong API key. Before, it returned `null` for every error. `ensure()` read that as "the sandbox is gone", and created a second sandbox while the first one still ran.

`destroy()` of the Daytona and Vercel providers now also rejects when the delete fails. A sandbox that is already gone still counts as destroyed.
