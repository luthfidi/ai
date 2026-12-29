---
'@tanstack/ai-elevenlabs': patch
---

`elevenlabsAudio` now sends a `compositionPlan` as `chunks` to `music_v2` and `music_v2_5`. Before, it sent the plan form of `music_v1`, which ElevenLabs rejects for these models.
