---
'@tanstack/ai-isolate-node': patch
---

Fix the two limits of the Node isolate driver. `timeout` now covers the full run of a program. Before, it counted only the time that the code ran, so a tool that never returned kept the run open forever. A timeout gives a `TimeoutError` and disposes the context, as in the QuickJS driver. `dispose()` no longer throws after a program goes over the memory limit, so Code Mode reports the memory limit and not "Isolate is already disposed".
