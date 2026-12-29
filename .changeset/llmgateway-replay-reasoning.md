---
'@tanstack/ai-llmgateway': patch
---

Send the thinking of an assistant message back to LLM Gateway as `reasoning`. Before this fix, a model that thinks and calls tools lost its reasoning after each tool call.
