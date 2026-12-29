---
'@tanstack/ai-compaction': patch
---

The default token estimate no longer counts the base64 data of an image, audio, video, or document as text. Each media part now counts as 1,200 tokens. Before, one photo sent as base64 could make `withCompaction` remove the whole earlier conversation.
