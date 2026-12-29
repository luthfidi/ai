---
'@tanstack/ai-elevenlabs': patch
---

Two fixes for `elevenlabsRealtime()`:

- The `overrides` of `elevenlabsRealtimeToken()` now reach the session. Before, the browser adapter did not read them. Turn on each override that you use in the security settings of your ElevenLabs agent.
- `stopListening()` and `autoCapture: false` now mute the microphone. Before, the audio of the user still went to ElevenLabs.
