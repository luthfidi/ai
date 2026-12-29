---
'@tanstack/ai-skills': patch
---

`skillDirectory()`, `generateCatalog()` and `skillsCatalogPlugin()` now read a skill file with a lowercase name, such as `skill.md`. On Linux, they found the folder but left the skill out without a message.
