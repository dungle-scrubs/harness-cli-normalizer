# Pi 1.10.0 RPC session verification

2026-12-14. The built CLI previewed a persistent session with a fresh UUID,
both prompt overrides and the following switches in an empty working directory.

```text
pi --mode rpc --session-id <uuid> --model ollama/deepseek-v4.1-flash -nt --system-prompt Text --append-system-prompt Text -ne -ns -nc -np --no-themes --no-mcp --no-approve
```

The unbundled Pi CLI ran that argv with a diagnostic on the AgentSession
sessionId getter during RPC get_state. Both samples counted 0 active tools,
0 callable tools, 0 MCP registrations, 0 skills, 0 extensions, 0 extension
event handlers and 0 instruction files, including system prompt sources.
The inventory process exited 0. This checks startup only.

The bundled CLI received one synthetic turn through hcn. Exit 0, session 1,
disposition 1, turn 1, identity 2, error 5, usage 4, failure 1, done 1,
closed 1, assistant message 0. Each message usage record reported 0 input,
0 output, 0 cache read, 0 cache write and 0 total tokens. The turn failed.
It provides no evidence of streamed text or successful token accounting.

A second synthetic turn through hcn on zai/glm-5.3, with the same closed
tail, finished clean: session 1, disposition 1, turn 1, identity 2, token 1,
message 1, usage 1, done 1 (cause clean), closed 1. The message usage record
reported 123 input, 2 output and 125 total tokens. This shows a streamed
token, a final message and token accounting through the closed launch.
The earlier failed turn ran on a different provider; these counts do not
establish why it failed.
