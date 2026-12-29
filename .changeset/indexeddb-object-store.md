---
'@tanstack/ai-client': patch
---

`indexedDBPersistence({ objectStoreName })` now works when the database already exists without that object store. Before, every read and write failed, so the chat was not saved.
