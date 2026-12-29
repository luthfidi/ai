---
'@tanstack/ai-elevenlabs': patch
---

`elevenlabsSpeech` now sends `enableLogging`, `previousText`, `nextText`, `previousRequestIds`, and `nextRequestIds` when `generateSpeech()` gets `turns`. Before, it dropped them, so `enableLogging: false` had no effect on a dialogue.
