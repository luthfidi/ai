---
'@tanstack/ai-vercel-compat': patch
---

Keep a string tool output a string when it is also valid JSON, in both directions of the bridge. Before, an id such as `'12345678901234567890'` arrived as the number `12345678901234567000`.
