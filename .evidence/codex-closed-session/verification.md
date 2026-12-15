# Codex 0.177.3 closed app-server session

2026-12-15, Codex 0.177.3 on macOS. A probe drove `codex app-server` over
JSON-RPC against a loopback Responses endpoint (a custom `model_provider`, so
no credential was sent) and recorded the structure of the model request only:
tool names, item roles and lengths, and marker hits. It also listed
`skills/list`, `mcpServerStatus/list`, `hooks/list`, `plugin/list` and
`app/list`. Every run used an empty working directory outside any repository.
Counts below are from the first model request of one turn.

| Launch | Callable tools | Deferred tool namespaces | MCP servers (tools) | Hooks | Plugins | Skills listed | Instruction file in context |
|---|---:|---:|---|---:|---:|---|---|
| `codex app-server`, operator's home | 11 | 15 | 3 (330) | 23 | 19 | 139 | yes |
| Feature and config switches only, operator's home | 9 | 2 | 2 (3) | 0 | 0 | 127, listed in context | yes |
| Dedicated `CODEX_HOME`, switches | 10 | 1 | 0 | 0 | 0 | 0 in context, 120 discoverable | no |
| + closed catalog copy | 0 | 0 | 0 | 0 | 0 | 0 in context; a `$name` mention expanded one | no |
| + `HOME` at an empty directory (the hcn `--closed` launch) | 0 | 0 | 0 | 0 | 0 | 0, and a `$name` mention expanded nothing | no |

What each step showed:

- With the operator's home the callable tools were `exec` (code mode),
  `wait`, `request_user_input_async`, `list_agent_models`, `clock.sleep` and
  six `collaboration` tools. `exec` and the collaboration tools follow the
  model catalog's `tool_mode: code_mode_only` and `multi_agent_version: v2`;
  `--disable code_mode`, `code_mode_host`, `multi_agent` and `multi_agent_v2`
  left them. The closed catalog copy (`tool_mode: direct`,
  `multi_agent_version: disabled`, no experimental tools, no apply_patch, no
  search tool) removed them, and `tools.experimental_request_user_input =
  {enabled=false}` removed the last one. No `/models` request was made with
  `model_catalog_json` set.
- `-c mcp_servers={}` and a `thread/start` `config: {mcp_servers: {}}` left
  the configured servers; only per-name `enabled = false` removed them.
- The home `AGENTS.md` reached the model with `project_doc_max_bytes=0`; only
  a different `CODEX_HOME` removed it.
- `skills.include_instructions=false` removed the skill list, but a `$name`
  mention of a skill under `$HOME/.agents/skills` still expanded it.
- With `shell_snapshot` on, startup ran the operator's login shell, which
  wrote into the empty `HOME`; with it off the directory stayed empty.

The exact argv `hcn inspect codex --argv --mode headless-session --closed`
renders, run with that probe, sent two developer items (the replacement
instructions) and the user line, with no tools, no deferred namespace and
`instructionSources: []`. `thread/start` reported `approvalPolicy: never`
and a read-only sandbox with network access off.

A real turn through the built hcn, `hcn session codex --json --closed
--system-prompt <text> --model gpt-6.2-sol` with a dedicated, signed-in
`CODEX_HOME`: exit 0, session 1, disposition 1, turn 1, identity 1, message
1, usage 1, done 1 (clean), closed 1. Usage: 41 input, 5 output, 46 total
tokens. The same switches without hcn gave the same 41 input tokens.

## The working directory (review round 1)

The closed argv, started in a git project holding `AGENTS.md`, a
`.codex/config.toml` (one MCP server, `developer_instructions`), a
`.codex/hooks.json` and `.agents/skills/demo/SKILL.md`, with the prompt
mentioning `$demo`: the project `AGENTS.md`, config, MCP server and hooks did
not load (0 MCP, 0 hooks, no marker), but the repo skill was discovered
(`skills/list` 1) and the mention injected its body into the user turn. No
switch excludes it, so `--closed` now runs Codex in an empty working
directory under hcn's state directory and refuses `--cwd`.

In that directory (an ancestor is the operator's `$HOME`, which holds
`.agents/skills`; no git repository): 0 tools, 0 deferred namespaces, 0
skills, MCP servers, hooks, plugins and apps, and `$git`/`$hcn` mentions not
injected, for a fresh thread and for a persisted thread resumed with
`thread/resume`. The home and working directories stayed empty.

A real turn through the rebuilt hcn, launched from that git project with the
`$demo` mention: exit 0, done clean, 46 input and 5 output tokens (the
longer prompt; an injected skill adds its whole body), both directories
still empty afterwards.

## The verified closed argv

The switches the probes above ran, in order, between `codex app-server`
(with `-c model="<id>"` when a model is named) and the catalog override
`-c model_catalog_json="<state>/closed-session/codex/catalog.json"`, which
the system prompt `-c instructions=<text>` follows when given:

```
--disable memories
--disable plugins
--disable hooks
--disable apps
--disable shell_tool
--disable unified_exec
--disable image_generation
--disable view_image
--disable multi_agent
--disable multi_agent_v2
--disable sleep_tool
--disable goals
--disable browser_use
--disable computer_use
--disable tool_suggest
--disable code_mode
--disable code_mode_host
--disable in_app_browser
--disable default_mode_request_user_input
--disable model_catalog_lookup
--disable model_catalog_in_context
--disable shell_snapshot
--enable skip_host_skill_discovery
-c web_search="disabled"
-c project_doc_max_bytes=0
-c include_permissions_instructions=false
-c include_apps_instructions=false
-c include_collaboration_mode_instructions=false
-c include_environment_context=false
-c skills.include_instructions=false
-c skills.bundled.enabled=false
-c tools.experimental_request_user_input={enabled=false}
-c approval_policy="never"
-c sandbox_mode="read-only"
-c project_root_markers=[]
```

`project_root_markers=[]` joined in review round 2 (next section).

## Project roots and resumed threads (review round 2)

Codex 0.177.3 against a loopback fake Responses endpoint, a throwaway
`CODEX_HOME` and a scratch git repository holding `.agents/skills/demo`, with
hcn's state directory inside that repository, so the empty working directory
has the repository's `.git` above it.

- Repo skills follow `project_root_markers` (default `.git`): Codex searches
  `.agents/skills` in every directory from the cwd up to the nearest marker
  (`ext/skills/src/host_roots.rs`, `find_project_root`). With the closed
  switches as listed before round 2: `demo` listed (skills 1) and a `$demo`
  mention injected the skill body. With `-c project_root_markers=[]` added:
  skills 0, nothing injected, 0 tools.
- `thread/resume` restores a thread's saved cwd, approval policy and
  permission profile unless the request names them (app-server
  `thread_processor.rs`). Two threads started outside the closed launch, in
  the repository, with `workspace-write` and `on-request`, were resumed under
  the closed switches. By id only: approvals came back `on-request` and the
  `$demo` mention was injected from the restored repository cwd. With `cwd`,
  `approvalPolicy: "never"` and `sandbox: "read-only"` in the request:
  approvals `never`, read-only, nothing injected. Both resumed threads still
  carried 13 tools (`functions.exec`, `collaboration.*` among them) and their
  replayed instructions, which no launch switch removes. The rollout records
  them: each turn of those threads wrote a `response_item` of type
  `additional_tools` (3 and 1 tool groups) and a `turn_context` with
  `on-request` approvals, and their `session_meta` carried Codex's default
  instructions (25,933 characters). A closed thread's rollout (one of the
  real turns below) has no `additional_tools` item, and each `turn_context`
  names the closed working directory, `never` and `read-only`. So a closed
  resume reopens only a thread whose rollout shows exactly that from its
  start (review round 3: a cwd check alone admitted an ordinary thread
  started in the closed working directory), and refuses any other with exit
  2 before spawning (seen through the built hcn on one of the repository
  threads: exit 2, nothing written).
- `runtimeWorkspaceRoots` in `thread/resume` needs the experimental API
  capability, which hcn does not declare (a live resume failed on it), so the
  closed resume does not send it; the origin rule above keeps the saved roots
  the closed ones.
- The closed request from the operator's dedicated home matched the
  throwaway home's exactly (two 50-character developer items carrying the
  system prompt, the user item, 0 tools, skills, MCP servers and hooks).
  Real turns through hcn now report 252 input tokens where round 1 reported
  46, on the round-1 build as well, with the same request shape; the
  difference is outside the request hcn and Codex build, and its cause is
  not established.
- A real closed resume, through the built hcn from the dedicated home: a
  fresh closed turn (exit 0, `done` clean, 252 input tokens), then
  `--resume` with that turn's identity `sessionId` and a second prompt
  (exit 0, `done` clean, the same `sessionId`, 730 input tokens with the
  first exchange replayed, the memory divergence note on stderr). hcn's
  closed `home` and `work` directories held nothing afterwards, and the
  dedicated home gained no `config.toml`.
- Under the rollout rule (review round 4), through the built hcn: the real
  closed thread above resumed again (its rollout held two closed turns; exit
  0, `done` clean, the same `sessionId`, 1,435 input tokens with both earlier
  exchanges replayed), with hcn's closed directories empty afterwards and no
  `config.toml` in the dedicated home. One of the repository-started probe
  threads refused before spawning: exit 2, option `closed`, "did not run
  closed: it started in" the repository.
- Developer items (review round 4: a rollout with closed turns could still
  carry a recorded memory section, which resume replays). A closed thread's
  rollout records one developer item, and it is the thread's own base
  instructions: with `--system-prompt`, the prompt (50 characters, the
  `session_meta.base_instructions` text, provenance `custom`); without one,
  through the closed switches against the loopback endpoint in a throwaway
  home, Codex's model instructions (25,933 characters, provenance `model`),
  again equal to `base_instructions`, with no `additional_tools` item and a
  `never`/`read-only` turn. The repository-started threads record twelve more
  developer items (skills, permissions, tools and other context), and a
  memory-on start adds the memory section as one. So a closed resume also
  refuses a thread with any developer item other than its base instructions.
