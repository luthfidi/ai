---
'@tanstack/ai-memory': patch
---

Show the stored memories of `hindsight()` in the DevTools memory panel again. `inspect` read the bank profile too, and Hindsight removed that endpoint, so the panel got an error in place of the memories.
