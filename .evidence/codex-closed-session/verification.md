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
injected, for a fresh thread. The home and working directories stayed
empty.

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

## Project roots and resumed threads (review rounds 2-5)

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
- `thread/resume` replays a thread's record over the launch's switches. Two
  threads started outside the closed launch, in the repository, with
  `workspace-write` and `on-request`, were resumed under the closed switches:
  by id only, approvals came back `on-request` and the `$demo` mention was
  injected from the restored repository cwd; with `cwd`, `approvalPolicy` and
  `sandbox` named in the request, both still carried 13 tools
  (`functions.exec`, `collaboration.*` among them) and their replayed
  instructions, which no launch switch removes. The rollout records what
  resume replays: `additional_tools` items, `turn_context` settings,
  developer items (skills, permissions, tools, and a memory section on a
  memory-on start), compacted history and `world_state` records naming
  `agents_md`, `skills`, `managed_developer_instructions` and
  `top_level_tools`. Rounds 3 to 5 tried to admit only threads whose rollout
  showed they ran closed, and each round found a record shape the check did
  not cover (a matching cwd, recorded memory, a non-text content part,
  compacted history, world state).
- Decision (Kevin Frilot, 2026-12-15): a closed session never resumes.
  `--resume`, `--resume-last` and a `--session-id` naming a thread in the
  dedicated home's active session store (`CODEX_HOME/sessions`) refuse with
  exit 2, option `closed`, before anything spawns; an id held only in
  `archived_sessions` is not looked up and starts a fresh thread. The
  rollout reader and the resume check are gone. A
  caller that keeps a conversation across closed sessions sends the earlier
  exchanges itself (Home Base does, as it does for Pi).
- The closed request from the operator's dedicated home matched the
  throwaway home's exactly (two 50-character developer items carrying the
  system prompt, the user item, 0 tools, skills, MCP servers and hooks).
  Real turns through hcn now report 252 input tokens where round 1 reported
  46, on the round-1 build as well, with the same request shape; the
  difference is outside the request hcn and Codex build, and its cause is
  not established.
- A real fresh closed turn through the built hcn from the dedicated home:
  exit 0, `done` clean, 252 input tokens. hcn's closed `home` and `work`
  directories held nothing afterwards, and the dedicated home gained no
  `config.toml`.

## Host-wide configuration (final challenge review)

- Codex 0.177.3 loads configuration beside `CODEX_HOME` and the cwd
  (`codex-rs/config/src/loader/mod.rs`, `loader/macos.rs`):
  - the system config `/etc/codex/config.toml`;
  - the system requirements `/etc/codex/requirements.toml`;
  - the legacy `/etc/codex/managed_config.toml`, read as requirements;
  - forced managed preferences in the `com.openai.codex` domain (keys
    `config_toml_base64`, `requirements_toml_base64`), which a
    configuration profile installs under `/Library/Managed Preferences`,
    host-wide or per user.
  Config can carry `mcp_servers` or a `model_instructions_file`, and
  requirements can carry hooks. No closed switch removes either.
- hcn's closed preview and launch now refuse with exit 2, option `closed`,
  while any of those paths exists or a check of one fails for any reason but
  absence. The check is an lstat and never opens a file. Tests place synthetic
  settings (an MCP server and an instructions file) at each path through a
  descriptor whose host paths sit in a temp directory. The file is mode 000
  and the refusal still names it, and the synthetic contents never appear in
  the refusal.
- A cloud config bundle that an enterprise workspace pushes to the signed-in
  account is not on the host, and this check cannot see it.
- On the Mini (2026-12-15) none of the paths exist. A real fresh closed turn
  through the built hcn with the check in place from the dedicated home:
  exit 0, `done` clean, 234 input tokens. The closed `home` and `work`
  directories were empty afterwards, and the dedicated home gained no
  `config.toml`.
- The review of the first host-config fix found that a plist path check
  does not mirror Codex. Codex decides with `CFPreferencesAppValueIsForced`
  for `config_toml_base64` and `requirements_toml_base64` in
  `com.openai.codex` (`loader/macos.rs`), which answers for every forced
  source, a forced `.GlobalPreferences` included. hcn now asks the same
  call for both keys, through koffi on Node and Bun's FFI on Bun, and gets
  only the Boolean back. It refuses when either key is forced or the call
  cannot run, and keeps the file checks.
- On the Mini (2026-12-15) both runtimes report neither Codex key forced.
  As a positive control, the same call reports the key `Services` forced in
  `com.apple.TCC.configuration-profile-policy`, which the Mini's MDM profile
  installs. No preference was changed.
- In-process tests through the CLI dispatcher place synthetic host
  settings for the preview and the launch. They cover each file, the
  operator's per-user file, either key forced, a preference check that
  cannot run, a failing path check, and no login name. Each refuses with
  exit 2, option `closed`, while a stub `codex` that logs every invocation
  logs none. With no settings, the preview renders and the launch reaches
  the catalog source.
- A real fresh closed turn through the built hcn, with the forced-preference
  check in place, from the dedicated home: under Node and under Bun, exit 0,
  `done` clean, 234 input tokens. The closed `home` and `work` directories
  were empty afterwards, and the dedicated home gained no `config.toml`.
