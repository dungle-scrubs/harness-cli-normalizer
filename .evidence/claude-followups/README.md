# Claude 2.1.336: MCP-resource tools and MCP-served skills (#519)

Probe run 2026-12-04 on claude 2.1.336 with a signed-in account:

```bash
bash .evidence/claude-followups/probe.sh <results-dir>
```

Every side runs `claude -p` in the same empty temporary directory with
`--model claude-sonnet-5-5 --setting-sources project --strict-mcp-config
--no-session-persistence` and a task-owned `--debug-file`. `server.mjs` is a
stdio MCP server on protocol 2026-07-28 that declares the resources
capability and the `io.modelcontextprotocol/skills` extension with
`directoryRead`, and serves one skill and one plain resource. Raw captures
carry operator configuration and are not committed.

| side | flags added | tools | MCP-resource tools | skills in init | server was asked |
| --- | --- | --- | --- | --- | --- |
| empty | empty `--mcp-config` | 26 | none | 20 | nothing |
| on | probe server | 29 | all three | 20, no probe skill | `server/discover`, `resources/list`, `tools/list` |
| off | `--disable-slash-commands` | 28, no `Skill` | all three | 0 | same |
| invoke | `--allowedTools Skill`, asks for the skill | 29 | all three | 20, no probe skill; reply `missing` | same |
| invoke-off | both | 28, no `Skill` | all three | 0; reply `missing` | same |

## MCP-resource tools

`ListMcpResourcesTool`, `ReadMcpResourceDirTool` and `ReadMcpResourceTool`
follow the MCP server set on one version. `WebFetch` was absent on every side.
An earlier matched pair on 2.1.336 listed `WebFetch` with a fresh
unauthenticated config directory and not with the signed-in one, so its
absence follows the account or its configuration, not the version.

## MCP-served skills stay unverified

With skills enabled, claude connected to the server and negotiated the modern
protocol but never sent `skills/list`, and the debug log printed no refusal.
Reading the installed binary, the loader is behind a server-side feature gate
that defaults off. There was therefore no MCP-served skill for the off switch
to hide. What the off side does show: the `Skill` tool is gone and init lists
no skill. Repeat the probe on a later version; the `on` row must first list
the probe skill.
