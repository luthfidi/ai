---
'@tanstack/ai-memory': patch
---

Store and recall memories with `honcho()` when a user, thread, or tenant id has characters that Honcho does not take, such as the `@` of an email address. Before, `save` and `recall` failed without an error in the chat. Ids that worked before stay the same.
