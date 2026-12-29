---
'@tanstack/ai-client': patch
'@tanstack/ai': patch
---

A client tool output that is a string, such as `'12345678901234567890'`, stays a string when `ChatClient` sends it again after a page reload. Before this fix it became a number, and a tool with a string `outputSchema` left the chat stuck.
