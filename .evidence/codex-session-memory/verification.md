# Codex 0.177.3 app-server memory switch (issue #577)

2026-12-15. A probe drove `codex app-server` over JSON-RPC against a loopback
Responses endpoint (a custom `model_provider`, so no credential was sent) and
recorded only the structure of the model request: item roles, lengths and
whether a developer item carried the "## Memory" section. Operator
configuration (instructions, skills, hooks) was present in every run; only the
memory section is compared here.

| Run | argv | Memory section in the model request |
|---|---|---|
| Fresh thread, control | `codex app-server` | present |
| Fresh thread | `codex app-server --disable memories` | absent |
| Resume of a thread started memory-on | `codex app-server --disable memories` | present (replayed from the thread's recorded start) |
| Resume of a thread started memory-off | `codex app-server` | absent |
| Resume of a thread started memory-off | `codex app-server --disable memories` | absent |

Every turn completed. The switch takes effect when a thread starts. A resume
replays the context the thread started with, so memory off on resume keeps a
memory-off thread memory-off and cannot remove a section an earlier
memory-on start recorded. hcn renders the same switch on preview, launch and
resume (`test/cli/session-codex-memory.test.ts`).
