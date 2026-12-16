# hcn reference

Detail behind the SKILL.md body. On-demand only; verify living truth
with `hcn --help` and `hcn inspect <harness>`. Issue numbers refer to
the upstream tracker, dungle-scrubs/harness-cli-normalizer.

## Flag table

On builds whose descriptor includes `launch.stdinPrompt`, Claude requests
above 65,536 UTF-8 bytes travel to the native print-mode process through stdin,
including resumed turns. Small prompts retain their ordinary argv shape.
Use `--prompt-file` to avoid shell argument limits before hcn itself starts.
Claude's native piped-input cap still applies; an input pipe failure is a
typed transport failure, never permission to start an empty task.

| Flag | Scope | Notes |
|---|---|---|
| `--prompt <text>` / `--prompt-file <path\|->` | all | one prompt source; `-` reads stdin |
| `--model <id>` | per-harness vocab | validated; aliases resolve; on cursor listed slugs, SDK base ids, and bare family stems all run - a stem or base id runs at the catalog's defaults, and the worker resolves slugs into a catalog id plus parameters against the account's model list; unknown ids fail natively; opencode curates no model list (its free roster rotates), so any `provider/model` selector passes and the harness owns the answer |
| `--effort <level>` | all | ladder per harness; profile defaults medium; on cursor the level resolves into the model selection through per-family ladders and only arg-tier `--effort` enforces (profile/config values report divergence); parameter spelling varies by model (grok-4.7 uses `reasoning_effort`, older models may use `effort`) |
| `--sandbox <mode>` | codex, antigravity | codex: read-only, workspace-write, danger-full-access; antigravity: normalized workspace-write renders its boolean `--sandbox`; profile: workspace-write; cursor refuses any value |
| `--context-window <tokens>` | codex, claude (100000-1000000); run and session | integer 1-272000 on codex (launch default 272000); claude renders native `--autocompact` (builds whose run help lists it) - an auto-compact window; hcn adds no request-token or cost enforcement - with NO launch default (the profile window does not transfer; claude's native default applies unless a flag or config sets it); native env `CLAUDE_CODE_AUTO_COMPACT_WINDOW` overrides the flag; Claude also provides `DISABLE_AUTO_COMPACT` and `DISABLE_COMPACT` (interaction with the flag untested); native percentage controls can trigger compaction earlier; config key `contextWindow` on run launches only (resume and session spawns use explicit flags) |
| `--provider <id>` | pi | pi routes providers; Pi 1.0 requires an accompanying model, or use a provider/model selector; provider-only failures stay native; others refuse with hint |
| `--setting-sources <list>` | claude, cursor; `hcn run` and `hcn session` | comma list selecting which settings scopes the child loads: claude takes `user`, `project`, `local` (rendered as Claude's `--setting-sources`; a bare run passes nothing - Claude's own default applies - sessions keep the default `project` and an explicit list replaces it; a host standing in for an interactive Claude usually wants `user,project,local` so the user's own permissions and plugins apply); cursor takes `project`, `user`, riding the SDK open line - a bare run or session keeps the lane's `project,user` default and `project` alone registers no user-level hooks. User skills still load. A rule file in `~/.cursor/rules` loaded under neither scope; account-level User Rules are untested. Other harnesses refuse exit 2; on claude it refuses together with `--no-extensions` (its spelling pins the same flag to project); no config key |
| `--agent <name>` | claude, antigravity (codex, muse, cursor, opencode refuse exit 2); pi extension-registered (ADR 0010) | select a named agent the harness defines natively - hcn selects, never defines; the name passes through beyond the selector rule, so an unknown name is the harness's own native error (antigravity tolerates one and runs with its default; claude strictly rejects with a typed error and the roster of valid agents); no stable machine roster exists across harnesses, so `hcn inspect <harness>` `namedAgents` (and `--capabilities`) is the planning surface ; pi's roster fact is machine-conditional: `hcn inspect pi --runtime` runs the declared probe and answers expressible-here / not-here (ADR 0010) |
| `--tools <a,b>` | claude, pi (muse via category switches; codex, cursor, antigravity, opencode refuse) | claude renders an `--allowedTools` grant plus a `--disallowedTools` deny complement; pi renders a strict `--tools` allowlist; canonical names only (`read write edit shell grep glob list web-fetch web-search subagent skill`); `native:<name>` passes through; a configured toolset name expands; `toolMap` config maps canonical -> extension names |
| `--exclude-tools <a,b>` | claude, pi (muse via category switches; codex, cursor, antigravity, opencode refuse) | canonical names; complement over the harness's known names; mutually exclusive with --tools |
| `--isolation <tool-free>` | claude, builds listing it in help | fresh turn only; no tools, MCP, instruction files, hooks, or extensions; refuses resume/session/native passthrough and grants; requires bare-mode authentication; invocation-only |
| `--access <read\|write>` | claude, codex, pi, muse, cursor (antigravity and opencode refuse) | preset grant: `read` = read, grep, glob, list, web-fetch, web-search; claude read -> closed `--tools Read,Grep,Glob,WebFetch,WebSearch` set + `--permission-mode dontAsk` + `--disallowedTools mcp__*` (no allow rules; unmatched calls deny; every MCP tool denied, overriding native MCP pre-approvals; the web tools keep native approval semantics - the inventory pre-approves no web requests and confines neither files nor network), write -> `--permission-mode acceptEdits` plus strict native Bash sandbox ([limits](harness-notes.md#claude-write-access)); pi -> `--tools`, codex -> `--sandbox read-only`/`workspace-write`, muse -> `--disable-write --disable-shell`; cursor runs the SDK: read -> read toolset (`read, grep, glob, ls, webFetch, webSearch`, `task` and `mcp` disallowed - tool selection, not a sandbox), write -> SDK toolset unconfined, sandbox explicitly off (human authorization required); a bare cursor run and session set no restriction - the SDK's native defaults (standard toolset, no approval, sandbox off) apply; no default; mutually exclusive with --tools/--exclude-tools (and --sandbox on codex); honors --no-tools |
| `--skills <a,b>` | claude, codex, pi; `hcn run` and `hcn session` | caller-directed skills allowlist; names resolve against the registry root ($HCN_SKILLS_ROOT, default ~/.agents/skills); unknown names refuse exit 2 listing the registry; on a session the allowlist is a spawn property and holds across every turn (resume included); muse, cursor, antigravity and opencode refuse with a hint (antigravity sessions refuse the same way rather than open with the full set) |
| `--autonomy` / `--no-autonomy` | claude, codex, muse, cursor, antigravity, opencode | profile: off; on antigravity and opencode renders `--dangerously-skip-permissions`; on cursor selects the SDK's unconfined toolset - unless `--access read` is explicit, which stays read |
| `--questions <ask\|assume\|none>` | all (hcn-owned), run and session | default ask; assume instructs the worker to state assumptions and continue; none injects nothing; question detection only in ask; config key `questions` |
| `--system-prompt <text>` | claude, codex, pi | replace the built-in prompt; codex accepts text or a path; muse refuses; opt-in. Claude, Pi and Codex sessions accept this flag. Other sessions refuse exit 2 |
| `--append-system-prompt <text>` | claude, pi | append to the built-in prompt; opt-in. Claude and Pi sessions accept this flag. Other sessions refuse exit 2 |
| `--write` / `--no-write` | muse | profile: true (emits nothing) |
| `--shell` / `--no-shell` | muse | profile: true (emits nothing) |
| `--max-steps <n>` | muse, 1-10000 | opt-in; no default |
| `--timeout <s>` | all (hcn-owned) | wall clock, opt-in, 0 disables; SIGTERM then SIGKILL; on a run it bounds the turn (done cause `killed`, failure class `timeout`); on a session it bounds the whole session, never paused by an approval wait - the session ends as a stall does (`closed`/`done` cause `stall`, failure class `timeout`, log reason `session-deadline`) and hcn exits 1 |
| `--no-tools/--no-instruction-files/--no-extensions/--no-skills` | discovery facets | per-harness spellings differ; refusals hint; on a session claude renders the extensions and skills facets as on run (the extensions facet pins the `--setting-sources project` pair the session default already renders, so it emits once; it refuses together with an explicit `--setting-sources`), Pi sessions render all four facets as on a run. Other session harnesses refuse exit 2 |
| `--cwd`, `--env K=V`, `--resume <uuid>`, `--json` | run control | `--resume` is also the question-escalation answer path |
| `--resume-last` | claude, codex, pi, antigravity (muse, opencode, and cursor refuse) | most-recent session in the exact spawn cwd, no id; mutually exclusive with `--resume`/`--session-id`; refused on `session`, with `--native-approvals`, and with `--native-settings-fingerprint`; preview with `inspect <harness> --argv --resume-last --prompt "preview only"` |
| `-- <args>` | passthrough | verbatim to harness at the descriptor placement, no separator rendered; failures are native-labeled; a `prompt-joins` harness refuses any tail instead of rewriting the prompt (opencode: `run` takes a variadic message and joins trailing text into it); cursor also refuses any tail - the SDK worker takes no native CLI flags. Claude sessions accept any tail. Pi sessions accept only the switches listed under session permission controls. Other sessions refuse exit 2 |

## Defaults, config and tool grants

Every launch resolves through one chain:

```
args  >  .hcn/config.json (git root)  >  ~/.config/hcn/config.json  >  profile  >  harness
```

The profile pins: effort medium, sandbox workspace-write (codex and
antigravity) and context window 272000 (codex; claude keeps its
native default), discovery on, autonomy off, memory off, write/shell true
(named, emitting nothing). Timeout and maxSteps are opt-in only - no
default, caller's number. Model is permanently out of profile scope.
`hcn run --help` restates the profile in its Defaults section.

Tool grants use hcn's canonical names only. hcn maps them to each harness
(`read` is claude `Read`, pi `read`; `glob` is claude `Glob`, pi `find`).
A native name passed bare (`Read`, `find`) refuses exit 2 listing the
canonical set. `native:<name>` passes a harness-native or extension tool
through untouched and shows up in provenance. A canonical name the
requested harness cannot express refuses with the nearest control (codex
`--sandbox`, muse category switches, cursor: no per-call tool grant - it
refuses) -
never a silent narrowing. Extension tools get a name through config:
`"toolMap": {"pi": {"web-search": "web_search"}}` in either tier; the
refusal hint names the key to add. The tiers merge per canonical, project
over user, and the merged map names the tools an explicit grant may use on
a launch, on `--resume` and on `--resume-last`. A resumed turn still takes
no launch defaults, so a config model, effort or tools grant stays off it.
`--access read` never re-enables tools switched off by `--no-tools`.

Project `tools` is grant AND floor: a `--tools` grant exceeding it
refuses naming both sets; an empty floor refuses every grant. Named
toolsets (`"toolsets": {"review": [...]}`) expand from a bare `--tools
review` before the floor check.

`--isolation tool-free` (builds whose `hcn run --help` lists it) rejects
resume, sessions, native passthrough, and explicit tool, skill, access,
autonomy, or discovery overrides. Config defaults for those dimensions
yield to isolation; model and effort still resolve normally. Bare-mode
authentication is required; an OAuth-only setup may fail. An optional
naming caller keeps its fallback. Older builds refuse the unknown flag.

## Resume-last render and hazards

One flag, a different native grammar on each harness. hcn only renders;
the harness picks the session.

| Harness | Rendered most-recent grammar | No prior session in scope |
|---|---|---|
| claude | `--continue --fork-session` | fresh session, exit 0, native defaults |
| codex | `exec resume --last` | fresh session, exit 0, native defaults |
| pi | `--continue` | fresh session, exit 0, native defaults |
| cursor | refuses: `unsupported-option`, option `resumeLast` - the SDK backend has no most-recent-conversation path | keep the `agent-<uuid>` id from the `identity` event and use `hcn run cursor --resume <id>` |
| antigravity | `--continue` | reuses the most-recent native conversation; starts fresh when the workspace cache is missing or stale |
| muse | refuses: `unsupported-option`, option `resumeLast` | re-enter with `hcn run muse --resume <id>` from the stored identity id |

Every resume-last turn is resume-semantics (no defaults profile, so a
silently created session runs native defaults). Scope is the exact
spawn cwd: a subdirectory run never sees the parent directory's
session, and sibling repositories never cross. A run from inside a
live session in the same directory re-enters that session on codex
and pi; claude forks under a new id instead, so the parent
file is never written, though the child still inherits its history.
Callers that need strict continuation store ids and use `--resume`.
On cursor, `--resume` takes an SDK conversation id (`agent-<uuid>`);
a bare UUID names a CLI-chat session and refuses.

For Pi runs, native passthrough `-- --agent-dir <dir>` selects the profile
for both the named-resume guard and resume-last store diagnostic, ahead of
`PI_CODING_AGENT_DIR`. A nonempty `PI_CODING_AGENT_SESSION_DIR` still selects
a flat session store. Relative flag paths resolve from the spawn cwd.
Transcript commands select the profile through the environment.

On Antigravity (since CLI 1.5.20), a named unknown conversation ID exits
with a native `conversation "<id>" not found` error before any session is
created - no fresh start, no replacement id; the failure class is `native`,
like codex's and opencode's unknown-id refusals (older CLIs silently started
a fresh conversation under a new id).

## Runtime inspection

The operation admission described below applies when Claude descriptor
inspection declares `native-session-auto-compaction`. Earlier builds can
return `unverified-adapter`; consume their actual operation result.

On builds whose inspect help lists `--context`,
`hcn inspect claude --context --model opus --prompt-file request.txt --json`
returns a native estimate of the complete staged prompt, plus executable,
version, observed model, and input-limit provenance. `--resume ID` counts a
non-persistent fork of that native session; it does not alter the original.
The assistant is not queried, although native startup hooks can run. This
supports the Claude headless-turn operation independently of version metadata, including fresh
`--isolation tool-free` summary requests. It does not establish accounting for
an already-running persistent process. Unknown adapters or unusable responses
return unavailable. Callers own their reserve and dispatch policy. The bound
is 8 MiB of serialized prompt, with a 30-second default probe deadline and
bounded cleanup. A positive `--timeout` or configured timeout overrides the
deadline; zero retains the default. Interruption cleans up and exits 1. Native
passthrough and other inspection flags are refused. Usage stays provisional
until output drains and cleanup settles. Query activity, unknown frame
categories, malformed usage and incomplete output invalidate the count.
Known lifecycle frames and successful zero-turn results are permitted,
including nonzero aggregate usage. Startup hooks can still have effects.
Invalid requests exit 2 with the standard failure/done JSON pair. An ordinary
inspection returns one version-1 object with `accounting.status`:
`available` carries `method: "native-context-estimate"`, `model`,
`totalTokens`, `contextWindowTokens`, and `inputLimitTokens`; `unavailable`
carries its typed reason. The input limit respects the native enabled
automatic-compaction threshold. No unavailable result authorizes dispatch.

Codex 0.156.1 supports verified native resume, but its context inspection
returns `unsupported-adapter`. Its native usage updates describe executed
turns, not a preflight count of the pending prompt. Version verification
alone does not establish context-accounting support. Descriptor inspection separately declares `nativeContextManagement`. Every
harness except opencode (null) carries a probed value: claude
`{ kind: "native-session-auto-compaction", modes: ["headless-turn"] }`; codex,
muse and cursor `{ kind: "auto-compaction", modes: ["headless-turn"] }`; pi
`{ kind: "auto-compaction", modes: ["headless-turn", "headless-session"] }`;
antigravity `{ kind: "auto-compaction", modes: ["headless-session"] }`. A mode
absent from `modes` was not probed, so it is not claimed - `interactive` is
absent everywhere. Read descriptor inspection for the actual declaration.
Claude's narrower kind covers native session growth. Callers must still prepare
imported history, and oversized incoming content can fail natively.
Compaction does not promise lossless recall.
Callers may choose native management after executable and mode verification.
This declaration is not a preflight count or a successful budget check.
It is a curated descriptor fact, not an observation that native compaction is enabled.

On builds whose `hcn inspect --help` lists `--runtime`, inspect the selected
executable before a native resume with `hcn inspect <harness> --runtime
--resume <session-id> --prompt <validation-text>`. Pass the intended model,
effort, provider, working folder, and environment overrides. The version-1
JSON response includes redacted argv, the resolved executable path and
version, the adapter's verified version, and resume compatibility.

This runs the executable's version probe, without sending a model turn.
On builds whose runtime help states that all harnesses use invocation support,
resume admission requires a resolved executable and a supported invocation in
the requested mode. Missing or different version metadata does not reject it,
including supported persistent sessions. Older builds can still reject version
drift; read the operation result. Native execution can fail even after admission.
No admission result proves that the native session exists
or contains the caller's expected context. Recheck before each new process.
For persistent resume, add `--mode headless-session` to `--runtime`. Supply
`--resume <id>`. No prompt is needed. Session runtime inspection refuses
environment overrides, system prompts, discovery flags for extensions and
skills, timeout and native passthrough. Both `--runtime` and `--argv` accept
only `headless-turn` (default) and `headless-session`. An invalid mode exits 2.
Runtime inspection is mutually exclusive with
`--capabilities`. Its argv is labelled `redacted-preview`, not an executable
command. The version probe has bounded time and output.

## Dimension support matrix

| Dimension | claude | codex | pi | muse | cursor | antigravity | opencode |
|---|---|---|---|---|---|---|---|
| effort | --effort | -c model_reasoning_effort | --thinking | --reasoning-effort | resolves into the model selection (SDK catalog id + params) | --effort | - (refuses) |
| sandbox | - | --sandbox | - | - (on by default, no mode selector) | - (refuses, no headless confinement) | --sandbox for workspace-write | - (refuses) |
| context window | --autocompact (no default) | -c model_context_window | - | - | - | - | - (refuses) |
| provider | - | - | --provider | - | - | - | - (refuses) |
| agent | --agent | - (refuses) | --agent (extension-verified) | - (refuses) | - (refuses) | --agent | - (refuses) |
| tools include | --allowedTools (grant) + deny complement | - (refuses, --sandbox hint) | --tools (strict) | category switches (--disable-write/--disable-shell/--disable-web-tools) | - (refuses) | - (refuses) | - (refuses, config-file hint) |
| tools exclude | --disallowedTools | - (refuses, hint) | --exclude-tools | category switches | - (refuses) | - (refuses) | - (refuses, hint) |
| access | read: --tools Read,Grep,Glob,WebFetch,WebSearch + --permission-mode dontAsk + --disallowedTools mcp__* (closed set, MCP denied); write: acceptEdits + strict native Bash sandbox | --sandbox | --tools (read subset) | --disable-write --disable-shell | SDK read toolset, task+mcp disallowed (read); SDK toolset unconfined, sandbox off (write); bare run/session -> native SDK defaults | - (refuses) | - (refuses) |
| autonomy | --dangerously-skip-permissions | --yolo | - | --yolo | SDK toolset unconfined (stays read when --access read is explicit) | --dangerously-skip-permissions | --dangerously-skip-permissions |
| write | - | - | - | --disable-write | - | - | - (refuses) |
| shell | - | - | - | --disable-shell | - | - | - (refuses) |
| maxSteps | - | - | - | --max-model-steps | - | - | - (refuses) |
| skills allowlist | skillOverrides complement | -c skills.config disable-set | --skill (exact set) | - (refuses, hint) | - (refuses, hint) | - (refuses, hint) | - (refuses, hint) |

Tools defaults: a bare pi run emits no tool list, preserving its native
defaults. A rendered pi list replaces built-in and extension declarations;
name extension tools through `toolMap` or `native:<name>`. Pi 1.4.0 retains
registered MCP tools, which a granted proxy such as `codemode` or `tool_search`
can reach. See [native tool limits](harness-notes.md#session-tool-limits).
Skills allowlist rendering:
pi gets `-ns` plus one `--skill <path>` per pick (only those load); claude
gets `--settings '{"skillOverrides":{"<name>":"off",...}}'` turning off
every registry skill except the picks. With explicit Claude write access,
hcn combines this and its sandbox fields in one owned settings object.
Caller-provided inline settings, file paths and passthrough stay unchanged.
[Claude write access](harness-notes.md#claude-write-access) explains native precedence.
Codex gets one
`-c skills.config=[...]` pair per skill, `{path="<root>/<n>/SKILL.md",
enabled=false}` plus `{name="<n>", enabled=false}` for the complement and
the same two entries with `enabled=true` restating the picks (the path
selector covers a frontmatter name that differs from the basename; the
name selector also kills duplicate copies at paths HCN does not know;
restating the picks shields them from a user-level config.toml disable).
Muse, cursor, antigravity and opencode refuse with a hint. Registry names
come from the top level of the root, so a skill that only exists at a
nested path is unknown to the allowlist on every harness. The allowlist
governs the harness's skill-loading surface, not the filesystem: pi and
codex have no runtime skill tool, so a worker with file tools can still
read skill files off disk.

Claude include is a permission grant, not a visibility filter: hcn
renders an exact allowlist there as grant + deny-complement. Pi include
is strict over built-ins; its exclude subtracts from defaults, so hcn
renders pi excludes as computed includes.

## Command ledger

Every invocation appends a start and an end line to `hcn/commands.jsonl`
under `$HCN_STATE_DIR`, else `$XDG_STATE_HOME`, else `~/.local/state`.
A start with no end is the trace of a killed invocation. This diagnostic
ledger is not conversation state. `hcn session <harness> --closed` defers
its start line until the closed checks pass, so a closed launch that
fails to parse or refuses before those checks pass writes no ledger line
(the state directory may lie in the dedicated home it refuses to write
into); a refusal after them, such as a failed catalog copy, writes both.

## Run lifecycle observer (0.9.0+)

Off by default. When `HCN_OBSERVER` names an executable file, `hcn run`
streams `hcn-observer/1` NDJSON to that command's stdin: one `started` line
(invocation id, timestamp, harness, cwd, hcn version), one line per run event
(the `--json` objects minus token and progress), and a terminal `done` (exit
code plus hcn's exit cause, `killed` included). The harness child gets
`HCN_INVOCATION_ID` for correlation. The observer is detached and
fire-and-forget: a missing, failing or slow observer never fails or delays
the run, and an unset variable leaves the run unchanged. Contract:
https://github.com/dungle-scrubs/harness-cli-normalizer/blob/main/docs/observer.md.

## Event schema (NDJSON, --json)

The package exports these shapes as TypeScript types at
`@dungle-scrubs/harness-cli-normalizer/protocol`: `RunEvent` (every `hcn run
--json` stdout line), `SessionEvent` (every `hcn session --json` stdout line)
and `SessionCommand` (every session stdin command). They describe the
installed hcn version's wire format; no client ships with them - a consumer
owns the process and parses the NDJSON itself.

```
{"kind":"identity","sessionId":..,"authority":..,"resumeLast":?,"capabilities":{..}}
{"kind":"token","text":..}              # delta
{"kind":"message","role":..,"text":..}  # complete message
{"kind":"progress","label":..}
{"kind":"tool","name":..,"input":?,"callId":?,"parentCallId":?}
{"kind":"tool-result","name":?,"callId":?,"result":?,"isError":?,"exitCode":?,"parentCallId":?}
{"kind":"tool-output","callId":..,"stream":"stdout|stderr","text":..}  # live partial shell output (cursor SDK); lossless
{"kind":"usage","scope":..,"inputTokens":?,"outputTokens":?,"cacheReadTokens":?,"cacheWriteTokens":?,"reasoningTokens":?,"totalTokens":?,"costUsd":?,"inputIncludesCache":?,"callId":?,"model":?,"models":?}
{"kind":"compaction","state":..,"trigger":?,"tokensBefore":?,"tokensAfter":?,"durationMs":?,"detail":?}
{"kind":"background","id":..,"job":"shell|agent","state":"running|completed|failed|stopped","backgrounded":?,"description":?,"callId":?,"agent":?,"detail":?,"toolUses":?,"totalTokens":?,"durationMs":?,"outputFile":?,"summary":?}
{"kind":"limit","code":..,"message":..}
{"kind":"warning","message":..}       # advisory, not a failure
{"kind":"error","message":..,"denial":?}  # {tool, reason, callId?, inputSummary?}; non-terminal observation
{"kind":"failure","class":..,"retryable":..,"message":..}
{"kind":"question","question":..,"options":[..],"recommended":?}  # issue #41
{"kind":"done","exitCode":..,"cause":..,"failure":?,"completion":?,"denialCount":?}
```

On a nonzero `run` exit, `done.completion` separates delivered output from
process failure: `"native-terminal"` means a successful native turn delimiter
was read, while `"message-delivered"` means assistant text arrived without
confirmed successful turn end. A message can be intermediate; only the former
establishes completion. Neither judges the correctness of the work. Preserve
the delivered result rather than treating the crash as proof no work happened.
Conflicting turn-failure evidence leaves `message-delivered` when assistant
text was observed.
The process still reports its failure (`cause`, `failure`), and hcn exits 1.
`done.exitCode` is the harness's actual exit code, including native failures;
hcn's CLI status is separate. Native detail prefers the first stderr Error
headline (including `Error [ERR_MODULE_NOT_FOUND]:`) over stack frames,
redacted and bounded, with tail lines as fallback.
Persistent sessions keep the existing separation: a completed turn's `done`
stays completed and a later process crash is reported by `closed`.

For a named `--resume` on a create-on-missing harness (pi, muse),
hcn refuses a checkable missing id before spawn. On cursor the SDK answers an
unknown id natively (`AgentNotFoundError`); only a bare UUID (a CLI-chat id)
refuses before spawn. A confirmed existing id
emits no unknown-id notice. If existence cannot be checked, an early
`warning` with `message` asks the caller to verify the id; it establishes no
failure and does not change `done.cause`. Text mode renders it as an advisory,
not a red error.

A resume-last turn carries `"resumeLast": true` on `identity` (first
announce and attestation re-emit alike): the announced id was picked by
the harness as most-recent, never requested by the caller, and MAY be a
fresh session or another run's session. The fixed pre-spawn warning,
the `store root <root> for scope <cwd>` diagnostic, and the
absent-directory warn (claude and pi only) arrive as early
non-terminal `error` events before any harness output. Text mode renders
`forked most-recent session as <id>` on claude (the announced id is the
fork id, never the source id) and `resumed most-recent <id>` elsewhere,
each with `(exact-cwd scope)`.

`compaction` reports that the harness compacted its own context. `state` is
a closed union - `started`, `compacted`, `noop`, `failed`, `aborted` - so
branch with no default arm. `trigger` (`auto`, `manual`, `overflow`),
`tokensBefore`, `tokensAfter` and `durationMs` are present only where the
harness itself reported them; hcn derives none of them, and no harness pushes
a context-occupancy percentage on a live signal. `detail` is the harness's own
reason or error text, so branch on `state` and never on it. `compaction` is
never droppable: `DROPPABLE_KINDS` is `token` and `progress` only.

`background` reports the harness's own task records - one event per native
task line, a job the harness itself started, inline (foreground) Agent
calls included, on `hcn run --json` and `hcn session --json` alike;
`backgrounded` tells an inline agent (`false`) from a background one
(`true`) on the event whose native line carried it. A job's end is two
events (`task_updated` then `task_notification`); the one carrying
`outputFile`/`summary` is the last. `job` (`shell` | `agent`) and `state`
(`running` | `completed` | `failed` | `stopped`) are closed unions; every
optional field is the harness's own report, present only when the native
line carried it. `id` is the harness's job id (claude's `task_id`) - the value
a `stop-background` op names; `callId` is the tool call that started the job;
`outputFile` is where the output is written (tail it yourself if you need
it; hcn does not). A job's end can arrive between turns, after Claude's
`result`. When no published turn owns it, including while a send awaits
acknowledgment, the event stands alone as a bare `background` line and
opens no turn. The preceding turn's events and `done` arrive first, even
when stdout is backpressured. `background` is not droppable.
Today only Claude reports task records on a channel hcn reads, and it
reports them for inline Agent calls too. `backgrounded` tells them
apart: `false` is an inline (foreground) agent, `true` a background job.
It forwards the native `is_backgrounded` and derives nothing more: the
flag is present only when the native line carried it (`task_started`
today), and later records for the job carry no boolean, so their events
omit it - remember it by job id if you need it on every event. The
Agent input's `run_in_background` is unreliable: Claude may background a
call that omits it. The agent's own steps carry `parentCallId` either way.

A Claude subagent's own steps (background or inline) are ordinary
tool/tool-result/message events carrying `parentCallId` - the Agent tool
call whose subagent produced them - so route them to the conversation pane
by presence, never by guessing from content.

**Count `compacted`, not `started`.** hcn reports each record the harness
sends, and claude has been observed sending two `compacting` records for one
compaction. A compaction can also arrive BETWEEN turns: pi checks its
threshold before a new prompt, so in a session the event can reach the
caller on a later turn than the one that triggered it. Muse compacts before
the turn and blocking too, but on Muse 1.4.25 hcn receives no usable live
compaction signal: the view read fails while a compaction is in flight or on
a fresh session, and the one case that serves it - a held resumed session
after an installed replacement - folds only the prior turn's failed
compactions, late.

Which harnesses report is `capabilities.compactionReporting` on the `identity`
event, and `hcn inspect <harness> --json` prints the same field:

| Harness | Source | States | Tokens |
|---|---|---|---|
| claude | stream | `started`, `compacted`, `failed` | yes |
| pi | stream | `started`, `compacted`, `failed`, `aborted` | yes |
| antigravity | stream | `compacted` | no (duration only) |
| muse | - | none | - |
| codex | - | none | - |
| cursor | - | none | - |
| opencode | - | none | - |

**Null means the harness reports nothing, not that it never compacts.** Codex,
cursor and muse all compact natively and none says so on any channel hcn
reads; for muse the compaction itself is proven by its durable session log,
but on 1.4.25 the view read fails while a compaction is in flight or on a
fresh session, and its one succeeding case folds only prior failures late,
so silence from them is absence of reporting, not absence of compaction. No
per-run `divergence:` line is written for this.

**Compaction pauses the stream, so set `--stall` above these bands.** Measured:
25-47 s claude, 24-33 s codex, 25-39 s cursor, 4.5-19 s antigravity, 7-10 s pi,
about 7 s muse. A `--stall` inside those bands kills a healthy run
mid-compaction. `--stall` is opt-in and unset by default.

`question` fires when the final assistant message carries a fenced
`hcn-question` block (`{"question","options":[..],"recommended":..}`)
and escalation is on. It always precedes `done`, which then carries
cause `awaiting-input` with exit 0 - the turn succeeded at asking.
Resume with the answer as the prompt; the session id came from the
`identity` event. A malformed block is not a question: hcn emits an
`error` event and fails the turn with a non-retryable `failure.class:
"task"`, so `done` carries cause `failed` and a run exits 1. Do not treat
that turn's text as an answer; wait for `done` and branch on its cause.
Detection is armed
only in `ask` mode - a block emitted under `--questions assume` or
`--questions none` produces no question event.

Codex API key, project, and organization spend caps report failure class
`usage-limit` and `done.cause: "limit"` in run and session mode.
The native terminal error still streams. Exec exposes only the scoped message;
app-server exposes `codexErrorInfo` scope codes. These errors supply no reset time.

Failure classes: rate-limit, usage-limit, quota, auth, budget, task,
transport (includes provider WebSocket closes with codes 1001, 1006,
1011, 1012, 1013 and codeless closes; 1000, 1008 and 1009 are not
transport. From hcn 0.9.6 also pi's `WebSocket idle|connect timeout after
<n>ms`, codex's `stream disconnected before completion:` (both at line
start or after an error colon; an auth or limit cause inside still wins),
and an `overloaded_error` / HTTP 529 provider error; from hcn 0.9.8 also
OpenAI's `Our servers are currently overloaded` and `The server is
overloaded`, at line start or after an error colon; also the bare
`terminated` stream error and `An error occurred while processing your
request`, at line start or after an error colon, not mid-sentence prose), unavailable (the
provider cannot serve the requested model or route - model not found, not
loaded, or `'<id>' model is not supported`; retryable, route elsewhere.
Also LM Studio's over-context refusal `number of tokens to keep from
the initial prompt is greater than the context length` only at the start
of the message body - bare, after pi's stopReason error relay, or after
its failed overflow-compaction wrapper; prose that mentions or even
quotes the clause mid-message is not a refusal and stays task),
trust-refused (the historical cursor native-CLI workspace-trust gate -
untrusted directory with no bypass; retryable, route elsewhere or to a trusted
directory. hcn now runs cursor through the SDK, which never hits this gate;
the class remains for legacy decode), rejected (hcn refusal - see fields
issue/option/supportedBy/hint), native (harness's own error;
nativeExitCode as data), timeout (hcn's wall clock; raise the budget or
split the task), internal (hcn's own bug, not a harness outcome;
non-retryable; the process exits 4 and a `--json` stream gets the
`failure`/`done` pair with cause `crash`).

For `auth`, `authKind` distinguishes `not-logged-in`, `expired`, `invalid-key`
and `credential-access`. The last means the harness cannot read credentials it
already holds. Cursor's locked-keychain line is the historical native-CLI
form: hcn retains that line and following stderr in the failure message,
redacted and bounded to 4,096 characters, and records the exit code in
`nativeExitCode`. Under cursor's SDK backend, auth failures arrive as
open-failure errors the SDK raises by class (no `nativeExitCode`). The owner
must restore credential access in the context the run executed in. hcn never
unlocks a keychain or enters a password; an unlock from another shell or SSH
session may not reach that context.

Codex nonfatal error items remain informational `error` events without
`terminal: true`. Native `turn.failed` and top-level `error` records are
terminal. A warning alone does not make the final `done` fail.

Headless resume passes explicit turn options. Omitted model and effort
follow native behavior; Codex can use current configuration. A confirmed
session ID does not prove that the original model or effort was retained.

Done causes: clean, limit, crash, stall, killed (timeout or signal
death), failed, awaiting-input (issue #41: the turn ended by asking;
exit 0 - resume with the answer). In sessions the same
awaiting-input cause ends the ASKING TURN while the session stays
live (hcn >= 0.4.3, claude + pi; Antigravity in builds whose `hcn ls` reports `antigravity@1.2.7`; cursor on the SDK backend) - answer via the next send, not a
resume.

### Denial observations

Structured native tool denials emit non-terminal `error.denial` observations.
`tool` is the native tool name. `reason` is native text, or an empty string when
absent, as in Claude's final `permission_denials` entries. Optional `callId`
preserves the native call ID. Optional `inputSummary` is hcn's JSON preview of
native input, bounded to 512 characters. A truncated preview may not be valid
JSON. Assistant prose never establishes a denial.

Cursor SDK 1.0.38 combines built-in tool rejections and execution errors into
the same error shape. Those errors retain their raw result and `isError`
flag, but hcn does not infer a denial category from their reason text.

On builds whose JSON help advertises `done.denialCount`, a positive count
reports emitted denial observations for that turn. Zero is omitted. Repeated
native reports count again, even with the same call ID; this is not a unique-call
count. Session counts reset each turn. Text mode adds `[denials: N]` to the
usual terminal line for a positive count.

Denials do not by themselves fail a turn. Native exit status and `done.cause`
remain unchanged, and a count can also accompany a failed turn. Neither a clean
turn nor a missing count proves tool or work success: the native tool result can
still report failure without a structured denial. Older builds can omit these
fields. The caller owns any judgment or continuation decision.

### Tool results and usage

On builds emitting these kinds, `tool-result` preserves the native result,
including structured extension details; use native `callId` to associate it
with `tool`. Names and error flags can be absent. A clean turn can contain
failed tools; inspect `isError` and the tool's native result contract rather
than treating `done.cause: clean` as workflow success.

A shell tool's result carries `exitCode` only where the harness states the
call's exit status: Codex (`command_execution`), Cursor (shell), Muse (bash,
completed only), and Claude (Bash) for a failure whose text starts
`Exit code N`, N from 1 to 255. Absent means unknown, never zero. Prove a
command succeeded with `exitCode === 0`. Claude never reports 0. Its
`isError: false` also covers a reinterpreted nonzero exit (grep finding
nothing), a background start, a pipeline that hid a failing test run, a
result a plugin rewrote and a hook's answer in the command's place, so no
Claude success carries `exitCode`. A Claude result a plugin rewrote or
screened carries none either. A `tool.call` hook answer can also forge the
failure line, so a Claude failure's `exitCode` can be the hook's rather
than a command's (no provenance mark separates them); the wrong code is a
failure code, never a false success.

`usage.scope` is `message`, `tool`, `compaction`, `turn`, or `session`.
Pi reports completed assistant messages (each carrying the message's
`model`), nested-tool usage and compaction
separately. Claude turn tokens cover the main loop and carry the
distinct models the turn's main-loop assistant messages attested
(`models`, first-seen order) whenever at least one was; exactly one
also singles it out (`model`). Subagent records and `<synthetic>`
placeholders attest nothing. Claude's session cost and
per-model (`model`) counts include subagents and restored spend. Codex exec
and app-server both report cumulative session snapshots, including earlier
turns on resume; keep the latest snapshot rather than summing or deriving deltas.
Cursor reports turn usage; Antigravity reports cumulative session usage.
OpenCode reports one message-scoped usage observation per step: the counts
are that step's own, not a running total, so a turn's spend is the sum over
its steps (the caller sums them; hcn derives no total).
Muse currently reports none. Keep the latest session value for
each metric and model (or overall), never a sum of cumulative snapshots.
Avoid combining overlapping scopes or per-model totals.

Count and price fields are optional. Missing reporting is unknown, not
zero. hcn derives no totals or prices. `costUsd` is a native estimate,
not billing truth. `reasoningTokens` is part of output; cache counts overlap
input when `inputIncludesCache: true` (Codex), are separate when false,
and have an unknown relationship when absent. Results and usage are
lossless; only `token` and `progress` are droppable. Text mode does not dump
the result payloads or usage. Older builds can omit these event kinds.

## Session machine surface (`hcn session <h> --json`)

Turn events are the schema above, unchanged. `--json` adds session
framing around them: NDJSON events on stdout, NDJSON commands on stdin,
for a consumer that owns its input timing. The human REPL without
`--json` is unchanged. First stdout line is `session`; the last is
`closed`.

`hcn session --help` lists the harnesses with a session mode; the others
use the run/resume protocol. Native transports: pi sessions run over
`--mode rpc`; claude and Antigravity sessions run over stream-json (JSONL
both directions); codex sessions run `codex app-server` (newline-delimited
JSON-RPC over stdio, one process, many `turn/start` calls); cursor sessions
run the Cursor SDK in hcn's own Node worker (send/answer/interrupt/close; a
busy send is rejected natively, no queue; interrupt is best-effort
`Run.cancel`; a native SDK `request` has no reply API and surfaces as an
error event). In the human REPL a worker's question renders as a pickable
menu (recommended starred); the answer flows back as the next message on the
same session.

Control events (stdout):

```
{"kind":"session","sessionId":..,"harness":..,"hcn":..,"questions":"ask|assume|none","origin":"fresh|resumed","controls":..}  # first line
{"kind":"turn","turnId":"<sid>:turn-<n>","id":..}   # id is present when a send opened the turn
{"kind":"disposition","id":..,"disposition":"started|rejected","reason":?}
{"kind":"interruption","id":..,"state":"requested|interrupted|not-active|rejected","reason":?}
{"kind":"background-stop","id":..,"state":"requested|sent|rejected","reason":?}
{"kind":"closed","exitCode":..,"cause":"clean|limit|crash|stall|killed|failed","failure":?}  # last line
```

Commands (stdin, one JSON object per line; blank lines ignored):

```
{"op":"send","id":..,"text":..}
{"op":"answer","id":..,"text":..}
{"op":"interrupt","id":..}
{"op":"settings","id":..,"model":..,"effort":..}
{"op":"stop-background","id":..,"job":"<background event id>"}
{"v":1,"op":"approval","id":..,"requestId":..,"choiceId":..}
{"op":"close"}
```

`send` and `answer` also accept optional `delivery: "queue"` or `"steer"`;
`send` accepts `"verbatim": true`, which writes the text with no question
preamble in any questions mode - how a host types the harness's own slash
command. What a slash command reaches differs by harness: Claude runs its
slash commands (`/model haiku`, `/compact`); a Pi RPC session runs only
extension commands and skill/prompt template expansion (`/skill:x args`)
- interactive built-ins such as `/model` or `/compact` are typed into the
model as ordinary text, never executed (change Pi's model through the
`settings` op instead). `answer` refuses `verbatim` in any spelling; a
non-boolean value is malformed.

Before requesting a control, read `deliveryModes`, `interrupt.supported`,
`approvals.supported` and `stopBackground.supported` from the session packet's `controls` (or the
latest `identity.capabilities.sessionControls` once an identity arrived).
`hcn inspect <h> --capabilities` reports `sessionControls` as potential
support; null means no persistent session. A session reports what its
process supports: Claude interrupt starts `false` and stays unavailable
until the process advertises `interrupt_receipt_v1` on its `system/init`,
and each change re-announces `identity` with the same session id.
`stopBackground` is a descriptor fact - `true` on Claude with no process
advertisement. Missing
fields mean the build does not advertise these controls.

| Rule | Detail |
|---|---|
| disposition | every well-formed send/answer gets exactly one, in command order: `started` (accepted by the harness), or `rejected` with reason `closed` \| `no-open-question` \| `native-rejected` \| `unsupported-delivery` \| `write-failed`. Pi and codex wait for their native command response before reporting the disposition; without explicit delivery, a busy Pi send uses native `steer` and joins the current turn; a busy codex send uses `turn/steer` under codex's `expectedTurnId` precondition and also joins the RUNNING turn, so a send arriving after the native turn ended reports `rejected`/`native-rejected` (codex's out-of-band `codex queue` CLI is not reachable from the session protocol, so no queue disposition exists). Other harnesses report after their input write and keep their native busy-input behavior. hcn has no send queue (pi sends are written one at a time, each only after pi answered the previous send's native response, so back-to-back sends cannot race inside pi; a closing drain writes held sends out while its turn is still open, and a hold reports `rejected`/`closed` when the session ends before the wire freed it); a send that opens a turn carries the input id; `native-rejected` also covers hcn's Cursor SDK worker declining an input it deferred before the native send |
| answer | hcn composes the preamble (`The user answered the question: "<q>" with: <text>. Continue accordingly.`); a plain `send` after a question adds none |
| malformed | not JSON / unknown op / bad id / non-string text / invalid delivery / interrupt carrying text / a missing or empty `job` on `stop-background` / a structurally bad approval decision -> `error` event, no disposition, session continues |
| close | `close` op or stdin EOF; turn-scoped `done` never ends the process |
| harness exit | a turn still open when the harness exits nonzero with no failure yet gets run mode's stderr-tail classification: a transport, unavailable or trust phrasing, else `native` with the tail, else `transport` on empty stderr. The detail is bounded with secret-shaped tokens masked. The `failure` lands in that turn before its `done` (cause stays `crash`), and `closed.failure` carries it. From hcn 0.9.6 a nonzero exit with no open turn also puts a failure on `closed.failure`: one hcn already read from stderr (an auth or limit wall; a limit keeps cause `limit`) first, else the same stderr-tail classification. A codex crash before the session opens creates no turn for its rejected sends |
| refusals | from hcn 0.9.6. A harness that refuses the command that opened a turn, before acknowledging it (pi `prompt` with `success:false`), ends that turn with the classified failure and `done` cause `failed`, unless the refusal classifies as a rate-limit, usage-limit or quota wall, which takes limit precedence: the turn ends `done` cause `limit` and the session closes `limit` and hcn exits 1, a session-level limit cause that persists even if later turns succeed; a refused later send, even one reusing the id, leaves the turn running. A refused session open (codex `thread/start` error) ends the session: codex rejects the waiting sends with `native-rejected`, and `closed` reports cause `failed` (exit 1) with the failure, unless the refusal is a rate-limit, usage-limit or quota wall, which takes limit precedence: `closed` reports cause `limit` instead, and hcn exits 1. A refusal is classified like a terminal error, except that a generic one is `native`, not `task`. A codex app-server that never answers still waits on the caller |
| ids | `session.sessionId` = caller-side handle; `identity.sessionId` (first turn) = harness-confirmed id (pi and codex: minted; codex mints the thread id at open, `--resume <id>` reopens it via `thread/resume`) |
| exit codes | 0 `closed.cause` clean, 1 any other harness or session outcome, 2 refusal before the stream opens, 4 hcn internal crash (an `internal` failure and `closed` with cause `crash`; an hcn bug - report it, do not retry or reroute). A refusal still writes `failure` + `closed cause=failed` on stdout (prose to stderr); a spawn failure writes a `transport` failure + the same `closed`, exit 1. The exit code is set after the terminal line flushes. EPIPE on stdout: hcn closes the session (grace, then signal) and exits 1 |
| flags | `--stall <s>` per-turn inactivity budget (0 disables, no default; expiry ends the turn `stall` and closes the session `stall`); `--timeout <s>` (ADR 0016) the run flag as a whole-session wall clock - same parsing (whole seconds, 0 disables) and config tiers as run, armed once at open, never paused by an approval wait; expiry ends the session the way a stall does (`done`/`closed` cause `stall`, failure class `timeout`, log reason `session-deadline`, exit 1); `--provider` pi only, same validation as run; `--agent <name>` claude, antigravity, and pi (extension-verified at open), rendered at spawn exactly as run renders it; `--effort <v>` (>= 0.6.0) validated against the ladder for the picked `--model` exactly as on run - no default, the harness's own effort applies without it; `--skills <a,b>` (issue #332) the run allowlist at session spawn through the same resolution and render, holding across every turn, antigravity refusing exit 2 before spawn; `--model` renders per harness (codex sessions take `-c model=<id>` - app-server has no `--model` flag - and plain sessions render no sandbox flag, so codex's own sandbox default applies; `--closed` sets `sandbox_mode="read-only"`). Claude and Pi accept explicit `--tools`, `--exclude-tools`, `--no-tools`, `--autonomy`/`--no-autonomy`, and `--access read|write` at spawn through the run renderers. Pi refuses `--autonomy`; Claude refuses `--no-tools`, as on run. Claude session options (ADR 0016): `--system-prompt`, `--append-system-prompt` (same validation; empty text refuses), `--no-extensions` and `--no-skills` (the run spellings; the extensions facet pins the same `--setting-sources project` pair the session default renders, so it emits once, and it refuses together with an explicit `--setting-sources`), and native args after `--` appended verbatim to the session argv. Pi accepts both prompt flags, all four discovery flags and the limited native tail below. Codex accepts `--system-prompt` only (`-c instructions=`). Other session harnesses refuse these exit 2. `--write`/`--no-write`, `--shell`/`--no-shell`, `--sandbox`, and `--isolation` remain run-only. Refusals exit 2 with a typed failure instead of dropping the setting |

When Pi closes with `limit`, read `closed.failure` for the latest limit
failure. A later refusal for another reason appears on its own `done`
without replacing that summary.

Session permission controls apply to every turn in that process. Repeat the
controls on `--resume`; hcn stores no permission policy across processes.
Bare sessions keep native tool and autonomy defaults. Tool names use the
canonical vocabulary and configured `toolMap`; session grants do not inherit
run profile or configured tool grants. `--tools` and `--exclude-tools` refuse
together, and `--access` refuses with either list.

For a text-only Pi session, supply both prompt overrides and disable discovery.
Pi 1.10.0 loaded no tools, MCP servers, skills, extensions, hooks or instruction
files with these options. `--no-tools` alone leaves discovery on. The prompt
overrides prevent fallback to `SYSTEM.md` and `APPEND_SYSTEM.md`. Use literal
text. `--no-approve` skips project resources. This does not sandbox Pi.

```sh
hcn session pi --json --no-tools --system-prompt 'Text' --append-system-prompt 'More' \
  -- -ne -ns -nc -np --no-themes --no-mcp --no-approve
```

Pi accepts only those seven switches and `-nt` after `--`. Put both prompt flags
before the separator. hcn sets `--mode rpc` and `--session-id`. Repeat the same
options with `--resume <id>` to reopen a saved session. Other native arguments
refuse before spawn with exit 2. Use `hcn inspect pi --argv --mode headless-session`
with the same options to preview the launch. The preview accepts `--questions`, which renders
nothing in argv.

For a text-only Codex session, in builds whose `hcn session --help` lists
`--closed`, use `--closed` with `CODEX_HOME` set to a dedicated, signed-in
directory that is not `~/.codex` and holds no `AGENTS.md`,
`AGENTS.override.md`, `config.toml` or `hooks.json`, on a host with no
system or managed Codex settings (`/etc/codex/config.toml`,
`/etc/codex/requirements.toml`, `/etc/codex/managed_config.toml`, a
`com.openai.codex` managed preferences file under
`/Library/Managed Preferences`, host-wide or per user, and no forced
`config_toml_base64` or `requirements_toml_base64` for `com.openai.codex`,
asked through Core Foundation as Codex asks). Codex loads those whatever
`CODEX_HOME` says, so the preview and the launch refuse with exit 2 naming
option `closed` and the path or key while one exists or is forced, or when
the check cannot run; hcn checks existence and the forced flag only and
never reads a file or a value. An
enterprise workspace's cloud config bundle is outside this check:

```sh
CODEX_HOME=/path/to/dedicated-codex-home \
  hcn session codex --json --closed --system-prompt 'Text' --model gpt-6.2-sol
```

Codex 0.177.3 then sent the model no tools, MCP servers, skills, hooks,
plugins, instruction files or memory, with approvals `never` and a read-only
sandbox. hcn runs Codex with `HOME` and the working directory at empty
directories under its state directory (Codex discovers a project's
`.agents/skills` from its cwd up to the nearest `.git`;
`-c project_root_markers=[]` stops that search at the empty cwd) and a closed
copy of
`codex debug models --bundled` as `model_catalog_json`; it writes nothing
into the dedicated home. Config files do not turn memory on for a closed
session. A closed session always starts a fresh thread: `--resume`,
`--resume-last` and a `--session-id` naming a thread in the dedicated
home's active session store (`CODEX_HOME/sessions`) refuse with exit 2
naming option `closed`, because Codex
replays a resumed thread's recorded tools, instructions and context over
the closed switches. Any other `--session-id` is the caller's handle;
Codex mints the thread's own id, which the `identity` event reports. To
continue a conversation, send the earlier exchanges in a fresh closed
session. Any other `CODEX_HOME` (a `sessions` store linked into
`~/.codex` included), `--cwd`, `--memory`, a
permission, skills or approvals option (an empty `--skills=` included), a
non-empty closed home or working directory, or a native tail refuses with
exit 2. Preview with
`hcn inspect codex --argv --mode headless-session --closed`; besides `cwd:`,
`env:` and `argv:`, its stderr carries a `catalog:` line, one JSON object of
the fields the closed catalog copy overrides on every model, which a caller
can pin beside the argv. Only that session argv preview takes `--closed`;
`--capabilities`, `--context`, `--models`, a turn preview and a turn's
`--runtime` refuse it (exit 2, option `closed`); `--native-settings` and
`hcn transcript` also exit 2, in their own shapes without `option`. Codex's `--system-prompt`
rides as a TOML basic string, `-c instructions="..."`, so Codex reads the
exact text. Every session argv preview accepts `--timeout`, as the launch does;
session runtime inspection refuses it. For the system prompts, `--no-skills`,
`--no-extensions`, `--no-instruction-files` and a native tail, the argv
preview refuses with the launch's `issue`, `option` and `facet`. The runtime
inspection refuses `--timeout` and those five options as `unsupported-option`
with the option's name, and a native tail as `unsupported-passthrough` with no
`option`. Fourteen more options (sixteen spellings) name themselves: `--sandbox`,
`--write`/`--no-write`, `--shell`/`--no-shell`, `--isolation`,
`--resume-last`, `--env` and `--native-settings-fingerprint` as
`invalid-option-value`, as the launch refuses them, and `--skills`, `--agent`,
`--native-approvals`, `--max-steps`, `--extension`, `--stall` and
`--prompt-file` as `unsupported-option`, each with the option's name
(`resumeLast`, `nativeSettingsFingerprint`, `nativeApprovals`, `maxSteps`,
`extensions`, `promptFile` for the compound ones). In plain session previews, the
first nine spellings take priority in launch order. On Codex, Cursor and
Antigravity, `--native-approvals` precedes all nine because the session has
no approval channel.

When either plain preview selects `--max-steps` for refusal, it applies
the launch parser's numeric check. A value that does not parse as a finite
number (for example, `bad` or `Infinity`) gives `invalid-option-value` for
`maxSteps`. A finite value gives `unsupported-option`. This check leaves
earlier refusals and closed sessions unchanged.

On Codex and Cursor, both plain previews send `--agent` through the session
builder after the shared checks. Any earlier static launch refusal wins,
even when `--agent` comes first. This includes unsupported setting sources,
native tails, permissions, prompt or discovery options, and invalid model
or effort selections. A refused native tail gives `unsupported-passthrough`
without an option name. The same rules apply with a valid resume ID.

When paired with valid `--max-steps` or `--timeout`, `--agent` wins in
either order. For malformed values, the session checks `--questions`
before `--timeout` and `--timeout` before `--max-steps`. Prompt and
discovery flags can also change the result.

- Both harnesses refuse `--append-system-prompt`, `--no-skills`,
  `--no-extensions` and `--no-instruction-files` before `--agent`.
- Cursor also refuses `--system-prompt` first. Codex accepts valid
  replacement text, so both previews report `agent`. With a blank
  replacement such as `--system-prompt=`, Codex launch and both previews
  report `invalid-option-value` for `systemPrompt` first.

Other unsupported flags follow argument order when no static check applies.
With `--agent` and `--skills`, both plain Cursor previews report
`unsupported-option` for `skills` if the list contains any nonblank name,
including `none`. An empty list (only commas or whitespace) leaves `agent`
first. Codex reports `agent` for either list. Neither preview looks up
skill names. Launch can reject an unknown name as `invalid-option-value`.

With `--closed`, the argv preview keeps argument order for `--agent`
and `--max-steps`. The runtime preview rejects `--closed` itself.

In a plain session preview without `--closed`,
combining `--native-approvals` and either view with one of `--capabilities`,
`--models` or `--context` preserves the unnamed `invalid-option-value` refusal
with `nativeApproval` preflight evidence.

Preview the effective session spawn without a model call:

```sh
hcn inspect pi --argv --mode headless-session --tools read --no-autonomy
hcn inspect claude --argv --mode headless-session --access read --resume <uuid>
hcn inspect claude --argv --mode headless-session --no-skills --timeout 60 -- --no-session-persistence
```

Plain Claude and Pi session previews accept both system prompt flags, `--no-skills`,
`--no-extensions` and their supported native arguments after `--`. Pi also accepts `--no-instruction-files`. hcn validates `--timeout`
in whole seconds (0 disables it) and omits it from the native argv.
With no memory option and no config `memory` value, Cursor and Antigravity
session previews (argv and runtime) report on stderr that native memory
defaults apply. An explicit memory flag or a config value makes the previews
and the session launch refuse with option `memory` before anything spawns
(issue #604).

A preview without an id uses a fixed placeholder UUID. `--session-id` previews
a fresh spawn; `--resume` previews native resume. No store existence or recall
is established by an argv preview. `--no-autonomy` adds no native flag and does
not override a native permission mode saved in settings. Tool controls do not
establish OS/network confinement. On Pi 1.4.0, a plain `--tools` list removes
unselected built-in and extension declarations, but retains registered MCP
tools. A selected proxy such as `codemode` or `tool_search` can reach them;
see [native tool limits](harness-notes.md#session-tool-limits).

### Delivery and interruption

An explicit mode absent from `controls.deliveryModes` is rejected with
`unsupported-delivery`; no native input is written and the session remains
usable. Omit `delivery` to keep native behavior. A queued message need not get
its own hcn turn: Pi follow-ups and steering can remain in one native run;
Claude can merge a steer into the current result. Native background output has
no caller id. Pi's `handled` receipt accepts input without publishing an empty
turn.

Send `{"op":"interrupt","id":"stop-1"}` without replacement text. A written
request emits `interruption` state `requested`. Wait for its terminal state:
`interrupted` confirms the harness aborted the active run, or that a
deferred input was cancelled before any run started; `not-active` means the
worker reports an explicit no-target idle decline, or an accepted request
cancelled no run because the target had settled normally or was idle;
`rejected` carries `unsupported`, `closed`,
`write-failed` or `native-rejected`. An immediate refusal has no `requested`
phase. A native success response alone does not confirm interruption. The
receipt describes the turn running when the request was written: an accepted
request written while idle, or whose turn settled normally before an accepted
acknowledgement, is `not-active` even if a later turn is running or aborted
by then. A request the harness refused stays `rejected` even when the run's
completion arrives first.

After the terminal receipt, send the replacement instruction on the same
session. Interrupting keeps the process and conversation. Native queued
messages remain queued; the caller owns queue policy. Tool cancellation is
best effort and cannot undo completed actions or guarantee child processes
stop. The command stream stays readable while receipts are pending, and send
and answer dispositions remain in command order even when ids are reused.

### Stopping a background job

Send `{"op":"stop-background","id":"stop-1","job":"<background event id>"}`
with the `id` a `background` event carried (claude's own `task_id`). A
written request emits `background-stop` state `requested`, then exactly one
terminal receipt: `sent` (the harness accepted the stop request) or
`rejected` with `native-rejected`, `closed`, `write-failed` (the harness's
stdin pipe broke; the session ends) or `unsupported` (every harness
besides Claude; nothing is written natively and the session stays usable).
An immediate refusal - an already closed session, an unsupported harness, a
failed write - has no `requested` phase. The receipt NEVER claims the
job ended: watch the stream for the job's own `background` event, inside
the turn that runs it or as a bare between-turn line (claude reports a
stopped job with `state: "stopped"`). A missing or empty `id` or `job` is
a malformed command.

### Session native approvals

`hcn session claude --json --native-approvals` (Claude and pi, `--json`
only; refuses exit 2 otherwise, and other session harnesses refuse the
flag) forwards each native permission request to the session host: on
Claude the spawn adds
`--permission-prompt-tool stdio`, and each permission-gated tool call,
AskUserQuestion and ExitPlanMode plan approval arrives as one
`approval-request` event inside the current turn. On pi the spawn is
unchanged and each extension `select` or `input` dialog arrives as one
`approval-request` event (`confirm` and unmarked `editor` stay ignored). Claude resolves deny
rules, hooks and managed policy BEFORE asking, so a denied tool never
reaches you; hcn adds no rule and stores nothing across processes.

```json
{"kind":"approval-request","v":1,"requestId":..,"sessionId":..,"turnId":..,"category":"tool|question|plan","tool":"Write","details":"..","input":{..},"choices":[{"id":"allow","label":"Allow","scope":"once"},{"id":"suggestion-1","label":"..","scope":"session"},{"id":"deny","label":"Deny","scope":"deny"}]}
```

- `tool` offers `allow`, one `suggestion-N` per session-destination native
  suggestion whose type widens the session (setMode, addDirectories, or
  addRules with `behavior: "allow"`; never removeRules, replaceRules or
  removeDirectories, never one that would write the user's settings
  files), then `deny`. A suggestion choice carries the
  native suggestion object unchanged as `update`, so you can show exactly
  what it grants; addRules labels render each rule as `Tool` or
  `Tool(ruleContent)`. `question` offers `answer`/`decline` and carries
  normalized `questions` (`question`, `header`, `multiSelect`, `options`,
  `allowOther`, `allowNotes`).
  `plan` offers `approve`/`deny` and carries the plan text. At most 32
  requests wait at once; a request beyond the cap is denied natively with
  a message and surfaces as an `error` event.

Answer on stdin:

```json
{"v":1,"op":"approval","id":"<your decision id>","requestId":"<offered>","choiceId":"<offered id>","message":"optional, deny-scope only","answers":{"<question text>":"label"|["label",".."]},"notes":{"<question text>":"a note"}}
```

`answers` is required for `answer` (free text allowed; arrays join with
", ") and refused elsewhere; `message` is refused on allow-scope choices
(its own reason, `invalid-message`). `notes` is one note per question,
keyed by the question text: it rides `answer` alone and every note must
name a question that allows notes (`allowNotes: true`) and be answered in
the same decision, or it is `invalid-notes`. Claude carries the notes as
`updatedInput.annotations[<question>].notes`.
Each decision gets exactly one `approval-disposition`
`{v:1,id,requestId,status:"sent"|"rejected",reason?}` with reasons
`unknown-request` (never offered or cleared), `already-answered`,
`unknown-choice`, `invalid-answers`, `invalid-notes`, `invalid-message`,
`closed`, `write-failed`. A decision is
consumed before its write and never retried; a malformed decision line is
an `error` event. A request the harness cancels
(`control_cancel_request`, e.g. after your own interrupt), one still waiting
at turn end, one still waiting at process exit, and one stranded by the
stdin pipe breaking each emit
`approval-cleared` `{v:1,requestId,reason:"native-resolved"|"turn-ended"|"process-ended"|"channel-failed"}`
and can no longer be answered. While any request waits, `--stall` pauses
for that turn. Surface the request to your user; the choice is theirs, and
a `suggestion-N` grant (or a deny) is exactly what its label says.

A pi `select` dialog is a question: `category` is `question`, `tool` is
`select`, `details` is the dialog title and `input` is the native request
unchanged. Answer it with the `answer` choice and exactly one answer keyed
by the title, whose value is one of the offered options exactly. A pi
`input` dialog (`tool` `input`) is a free-text question - `freeText: true`,
empty `options`, the native `placeholder` when sent - answered with any
non-empty text keyed by the title. Decline either
with `decline` (pi's cancel reply carries no message). A pi dialog
outlives its turn - it stays answerable, and one raised between turns
arrives with no `turnId` - and a dialog with a native timeout is cleared
`native-resolved` when it expires.

One pi `editor` dialog is hcn's own question format: an extension whose
title starts with `[hcn-question] ` (the marker plus one space) and whose
prefill is `{"v":1,"questions":[{"question":"..","header":"..","options":[{"label":"..","description":".."}],"multiSelect":true,"allowOther":true,"allowNotes":true}]}`
(1 to 16 questions, 0 to 32 options each, unique question texts and
option labels, a question with no options must allow other text) asks
hcn's question set. It arrives as one `approval-request` (`tool` is
`editor`, `details` is the title without the marker) and is answered with
`answers` per question - a string, or an array of strings (more than one
only when the question is a multi-select; an array of one answers any
question) - plus optional `notes`. The reply is the
editor's value: the JSON of `{"answers":{..},"notes":{..}}`. An invalid
prefill is not forwarded and writes nothing; hcn emits one `error` event
naming the dialog instead.

### Mid-session model and effort

Claude and Pi sessions accept
`{"op":"settings","id":..,"model":..,"effort":..}` (at least one field),
validated exactly as the spawn `--model`/`--effort` flags (the effort
ladder of the model the session runs when the op takes the wire). Pi
first reads the session's own model catalog and resolves the selector
with a port of pi 1.4.0's own `--model` resolver over that catalog, so
a settings op selects from the session's available models the way the
spawn flags select from all registered ones (the catalog holds only
providers with configured auth): the
session's `--provider` constrains the catalog; an id equal to the whole
selector and `provider/rest` splitting resolve first (a literal gateway
id resolves as itself, but when the selector also names a catalog
provider - `moonshotai/kimi-k2.6` with Moonshot's own `kimi-k2.6`
available - the named provider wins); then fuzzy matching against ids
and display names, preferring alias ids over dated ones and then the
greatest id; a trailing `:level` splits off and applies as the op's
effort when it named none. No match, or an ambiguous one (the same id
on two providers with nothing naming one), rejects `invalid-model`.
Claude writes `set_model` then `apply_flag_settings`; pi writes
`set_model` then `set_thinking_level`, then reads `get_state`.
Each op gets exactly one `settings` event: `applied`, or `rejected` with
`invalid-model`, `invalid-effort`,
`unsupported` (any session harness besides claude and pi),
`native-rejected`, `closed`, or `write-failed` - and a partial
application reports the part that applied on every terminal receipt,
those reasons included.
What `applied` reports differs by harness:
Pi's fields come from the `get_state` readback - the effective model as
`provider/id` and the effective thinking level (pi clamps silently); on
Claude `model` is the id the native response confirmed (else the
request) and `effort` is the requested word. A failed or partial pi
readback
after successful writes settles `applied` with only the values the
readback confirmed, an `unconfirmed` list naming the fields it wrote
but could not read back (never the requested value), and an `error`
event on the control output right
after the receipt - never held for a later turn. It takes effect from the
next model request; a busy turn is not interrupted, and the effective
model is observable in `usage` events (claude's turn-scoped one -
its `models` list and, when only one ran, `model` - and each of pi's
message-scoped ones). Change models with this op. On Claude a
verbatim send can type the harness's own slash commands, but a typed
`/model` follows Claude's own precedence: after a settings model change
it can be acknowledged yet leave the model unchanged, or switch it -
observed native behavior, delivered verbatim - so prefer the op when
you want a specific model. On pi, interactive built-ins never execute
through a session send: use this op.

## Native memory controls

In builds whose help lists `--memory`, `--no-memory` is the launch and
session profile default. Claude renders
`CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` in the child environment, and Codex
renders `--disable memories` on runs and on sessions (`codex app-server
--disable memories`, fresh and resumed alike). A resumed Codex thread keeps
the memory context it started with, and a Codex resume says so in a
`divergence: memory = ...` stderr line. `inspect --argv` includes an `env:` diagnostic
for descriptor environment settings. HCN stores no memory.

`--memory` and config `memory: true` remove HCN's disable override; they
do not force native memory on. Pi's built-in memory is absent and custom
extensions remain outside this control. Muse, cursor, and antigravity have no declared
off switch: profile defaults report divergence and explicit values refuse. Resumed
runs bypass the profile and config defaults; session memory resolves once
at spawn through arg, project config, user config, then profile.

## Config files

`~/.config/hcn/config.json` (XDG) and `<git-root>/.hcn/config.json`:

```json
{
  "version": 1,
  "effort": "high",
  "timeout": 1800,
  "tools": ["read", "grep"],
  "toolsets": { "review": ["read", "grep"] },
  "questions": "assume",
  "claudeConfigDir": "/home/you/.claude"
}
```

Keys mirror the arg surface (`questions` selects the preamble;
`contextWindow` sets the Codex context window). Project tools = default
grant + floor.
Whole-key precedence; nothing deep-merges. Hard-fail on anything
unknown or malformed, exit 2 naming the key. Under `--json` (inspect
included) the refusal is `issue: "config-invalid"` with `configKey` (the
key path, null for the whole file) and `configScope` (`user` | `project`),
never the value.

`claudeConfigDir` is a user-only launch setting (issue #446): a
non-empty absolute path, written resolved because hcn does no shell
expansion. Select the directory for your intended login; making the native
default explicit can select a different Keychain entry and `.claude.json`. It supplies a fallback `CLAUDE_CONFIG_DIR` for Claude `run`
and `session` spawns, fresh and resumed, so an existing login against
that directory works from callers that strip the variable. A per-run
`--env CLAUDE_CONFIG_DIR` entry (the empty delete included) and an
inherited variable (an inherited empty value included) both outrank it;
with no setting hcn adds no variable, and other harnesses never receive
one. The setting also applies to argv/runtime previews and `inspect --context`.
Sessions refuse `--env`; choose their context through the inherited variable.
`transcript` and `interactive` still use native `CLAUDE_CONFIG_DIR` instead of
the launch setting. Older hcn callers sharing this config must be upgraded
before adding the key. The project config refuses it at load, whatever harness runs.
hcn does no auth preflight and reads no credentials; a spawn that applies
the setting prints `provenance: claudeConfigDir = "<path>" (user-config)`
on stderr. See [harness-notes.md](harness-notes.md#claude-configuration-directory)
for what the directory itself means to Claude.

## Provenance and divergence (stderr)

```
provenance: effort = "medium" (profile)
provenance: tools = ["read","grep"] (project-config)
divergence: profile "sandbox" not expressible on pi; harness default applies
```

Tiers: arg, project-config, user-config, profile, harness. Divergence
appears only where the profile attempts a dimension the harness lacks -
never for opt-in dimensions, never silently.

## Installed pi models

On builds whose inspect help lists `--models`,
`hcn inspect pi --models --json` prints one JSON line with the installed
provider/model pairs read from pi's registry stores (`models.json` plus
`models-store.json` under `PI_CODING_AGENT_DIR`):
`{ v: 1, source: "stores" | "unavailable", models: [{ provider, model }],
skipped: [...] }`. Per-entry drops are silent; per-store skips are named.
No credentials enter the output. Other harnesses refuse the mode. The
list aids choice; only the native spawn decides availability.

## Saved native transcripts

For inspecting or exporting saved messages and tool results without resuming a
model, read [transcripts.md](transcripts.md). It covers capability inspection,
JSONL framing, native identities, caller-held bookmarks, and source limitations.
