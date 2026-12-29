---
'@tanstack/ai-mcp': patch
---

Stop sending the files of an MCP tool result to the model as base64 text. A PNG, JPEG, GIF, or WebP resource is now an image part, a text file is its text, and audio and other files are a short note with the URI or the type.
