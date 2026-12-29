---
'@tanstack/ai-fal': patch
---

`falSpeech` now puts its options in the fields that each model has.

- Maya and Qwen 3 TTS: `modelOptions.prompt` describes the voice. Before, the adapter replaced it with the text to speak, and the type did not have it.
- MiniMax: `voice` and `speed` go into `voice_setting`. Before, the model ignored them.
- Kling: `voice` and `speed` go into `voice_id` and `voice_speed`. Before, the model ignored them.
