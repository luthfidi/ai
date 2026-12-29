---
'@tanstack/openai-base': patch
---

Send a string result of the OpenAI `shell` and `local_shell` tools to the model unchanged. Text that was valid JSON, such as the output of `cat package.json`, was parsed first, so the model could get other numbers, other spaces, or only one field.
