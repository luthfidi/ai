---
'@tanstack/ai-gemini': patch
---

`geminiRealtime()` now uses `temperature: 0`. Before, the session kept the default of 1. Also, `updateSession()` can now turn `googleGrounding`, `proactiveAudio` and `enableAffectiveDialog` off with `false`.
