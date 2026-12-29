---
'@tanstack/ai-zai': patch
---

Send the thinking of an assistant message back to Z.AI as `reasoning_content`. Before this fix the model lost its reasoning after each tool call, and `thinking: { clear_thinking: false }` had no effect.
