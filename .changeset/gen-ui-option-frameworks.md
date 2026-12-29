---
'@tanstack/ai-angular': patch
'@tanstack/ai-octane': patch
'@tanstack/ai-preact': patch
'@tanstack/ai-remix': patch
'@tanstack/ai-solid': patch
'@tanstack/ai-svelte': patch
'@tanstack/ai-vue': patch
---

The `genUi` option of `useChat`, `createChat`, and `injectChat` now works. Before, only `@tanstack/ai-react` gave it to the chat client. The other packages accepted the option and ignored it, so the server did not get the earlier surfaces.
