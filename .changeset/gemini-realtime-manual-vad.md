---
'@tanstack/ai-gemini': patch
---

Make `vadMode: 'manual'` and `stopListening()` work with `geminiRealtime()`. In manual mode, the adapter turns off the turn detection of the server, and `startListening()` and `stopListening()` mark the turn. In the other modes, `stopListening()` tells the server that the audio ended, so it answers what the user said. Before, the server got no signal and waited for more audio.
