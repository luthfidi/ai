---
'@tanstack/ai-isolate-node': patch
---

Fix the limits of the Node isolate driver. `timeout` now covers the full run of a program, also while it waits for a tool. A timeout gives a `TimeoutError` and disposes the context, as in the QuickJS driver. After a timeout or an abort, the isolate is disposed only when its code has stopped. `dispose()` no longer throws after a program goes over the memory limit, so Code Mode reports the memory limit and not "Isolate is already disposed".
