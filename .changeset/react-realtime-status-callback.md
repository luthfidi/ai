---
'@tanstack/ai-react': patch
---

`useRealtimeChat` now calls `onStatusChange`. Before, the option was in the types and in the docs, but the hook ignored it.

The hook also calls the `getToken` or `createSession` of the latest render. Before, it kept the function of the first render, so a reconnect could use old values such as a previous user or agent id.
