# hcn reference

This page lists what the [README](../README.md) leaves out: every `hcn run`
flag, the config files, the event and failure fields, the session protocol, and
the native-session commands. `hcn <command> --help` prints the same facts in the
terminal. Native transcripts are documented in
[docs/transcripts.md](transcripts.md), and the observer stream in
[docs/observer.md](observer.md).

## Contents

- [Turn flags](#turn-flags)
- [Defaults, config, provenance](#defaults-config-provenance)
  - [Access presets](#access-presets)
- [Question escalation](#question-escalation)
- [Events](#events)
- [Failures](#failures)
- [Machine session](#machine-session)
- [Inspection](#inspection)
- [Saved native transcripts](#saved-native-transcripts)
- [Native terminal resume](#native-terminal-resume)
- [Native approvals during one response](#native-approvals-during-one-response)
- [Native settings](#native-settings)
- [Architecture](#architecture)

## Turn flags

Usage: `hcn run <harness> [prompt] [options]`. Each flag sets one turn option.

| CLI flag | TurnOptions field | Notes |
|---|---|---|
| `--prompt <text>` | `prompt` | Alternative to positional; mutual exclusion |
| `--prompt-file <path\|->` | `prompt` | Reads UTF-8 file or stdin (`-`) |
| `--isolation <tool-free>` | `isolation` | Fresh Claude run only; no tools or native discovery; invocation-only |
| `--model <id>` | `model` | Validated via `validateModel` |
| `--effort <value>` | `effort` | Validated via `validateEffort` |
| `--sandbox <value>` | `sandbox` | Codex; Antigravity accepts normalized `workspace-write` and renders its boolean `--sandbox` flag |
| `--context-window <tokens>` | `contextWindow` | Codex, integer 1-272000 (launch default 272000); Claude 100000-1000000 as native `--autocompact` (auto-compact window, no launch default). Session spawns accept explicit flags only |
| `--provider <value>` | `provider` | pi only |
| `--setting-sources <list>` | `settingSources` | Claude: comma list of `user`, `project`, `local`; cursor: `project`, `user`. Non-empty, no repeats; selects which settings scopes the child loads. Claude renders its native `--setting-sources` (a bare run renders nothing - Claude's own default applies; a session keeps the curated default `project`, and an explicit selection replaces it); cursor rides the SDK worker's open line, where a bare run or session keeps the lane's own `project,user` default and `project` alone registers no user-level hooks. User skills still load. A rule file in `~/.cursor/rules` loaded under neither scope; account-level User Rules are untested. Other harnesses refuse before spawn; `--no-extensions` (whose Claude spelling pins the same native flag to `project`) refuses together with it. No config key |
| `--agent <name>` | `agent` | Select a named agent the harness defines natively - hcn selects among them, never defines them. claude and antigravity (native `--agent`); opencode refuses (its `run --agent` is not rendered yet); pi is **extension-registered** (ADR 0010): its subagent extension provides the flag, hcn verifies with a runtime probe before spawn (`extension-option-unavailable` refusal names the extension when it is absent; one provenance line on a verified pass), and `inspect pi --runtime` answers for the machine; codex, muse, and cursor refuse before spawn. An unknown name is the harness's own native error (antigravity and pi tolerate one and continue with a warning; claude rejects with a typed error); no harness exposes a stable machine roster, so hcn does not validate the name beyond the selector rule. Rendered on session spawn and on resume as well (probed: claude `--resume`, antigravity `--conversation`) |
| `--tools <a,b>` | `tools` | Canonical names (read, write, edit, shell, grep, glob, list, web-fetch, web-search, subagent, skill); `native:<name>` passes a harness-native or extension tool through. Per-tool allowlist; claude and pi (pi strict `--tools`, claude via an `--allowedTools` grant + `--disallowedTools` deny-complement); opencode refuses (no per-tool list on its command line). A bare name matching a configured toolset expands to it |
| `--exclude-tools <a,b>` | `excludeTools` | Canonical names (same vocabulary, `native:<name>` passthrough); complement over known tool names; claude and pi; opencode refuses; mutually exclusive with `--tools` |
| `-- <harness args>` | `passthrough` | Verbatim harness tokens rendered at the harness's descriptor placement with no separator (ADR 0003); failures surface as labeled native errors (hcn exit 1, native exit code as data). A harness that declares `prompt-joins` refuses a non-empty tail before spawn instead of rewriting the prompt (none do today). Cursor also refuses any tail: the SDK worker takes no native CLI flags. Claude sessions accept any tail. Pi sessions accept only the switches listed under session permission controls. Other sessions refuse exit 2 |
| `--autonomy` / `--no-autonomy` | `autonomy` | |
| `--write` / `--no-write` | `write` | Muse |
| `--shell` / `--no-shell` | `shell` | Muse |
| `--memory` / `--no-memory` | `memory` | Persistent cross-session memory, default OFF (profile). claude renders the `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` spawn env var (shown as an `env:` line in `inspect --argv`, never an argv token); codex renders `--disable memories`; pi has no built-in memory (renders nothing - already off); muse cannot turn memory off (explicit values refuse with a hint; the profile default reports divergence and muse's memory tools stay on); cursor and antigravity sessions have no memory switch either, so an explicit value refuses there too and the profile default reports divergence (issue #604). `--memory` removes HCN's disable override and uses native settings; it does not force memory on. Config key `memory` in both tiers |
| `--max-steps <n>` | `maxSteps` | Muse, 1-10000 |
| `--no-tools, --no-instruction-files, --no-extensions, --no-skills` | `discovery` | Per-facet spellings. On a session, claude renders the extensions and skills facets exactly as on a run (and the extensions facet pins the same `--setting-sources project` pair the session default already renders, so the flag emits once); Pi sessions render all four facets as on a run. Other session harnesses refuse exit 2 |
| `--cwd <path>` | `cwd` | Working directory |
| `--env KEY=VAL` | `env` | Repeatable; `KEY=` deletes |
| `--resume <uuid>` | `resume` | Resume session. Cursor resumes an SDK conversation id (`agent-<uuid>`), which survives process restarts; a bare UUID names a CLI-chat session in a different store and refuses explicitly |
| `--session-id <uuid>` | `resume` | Alias for `--resume`; UUID of session to resume or re-enter |
| `--resume-last` | `resumeLast` | Resume the harness's most recent session in the spawn cwd, without naming an id (claude, codex, pi, antigravity; muse, opencode, and cursor refuse). Mutually exclusive with `--resume`/`--session-id`; refused on `hcn session`, with `--native-approvals`, and with `--native-settings-fingerprint` |
| `--skills <a,b>` | `skills` | Skill allowlist; claude, pi and codex (pi strict via --skill, claude via --settings skillOverrides, codex via -c skills.config) |
| `--timeout <seconds>` | `timeoutSeconds` | Wall-clock budget (hcn-enforced; 0 disables; no default; config key `timeout`). On a run it bounds the turn; on a session it bounds the whole session - see [Machine session](#machine-session) |
| `--questions <ask\|assume\|none>` | `questions` | Which preamble hcn injects: `ask` lets the worker ask when blocked (DEFAULT), `assume` tells it never to ask and to state its assumption, `none` injects nothing. See [Question escalation](#question-escalation) |
| `--system-prompt <text>` | `systemPrompt` | Replace built-in system prompt (claude, pi; codex uses -c instructions; muse refuses). Claude, Pi and Codex sessions accept this flag. Other sessions refuse exit 2 |
| `--append-system-prompt <text>` | `appendSystemPrompt` | Append to built-in prompt (claude, pi only). Claude and Pi sessions accept this flag. Other sessions refuse exit 2 |
| `--extension <path>` | `extensions` | Load this extension file for the turn (pi only; absolute path to a regular file; repeatable; loads even with `--no-extensions`; allowed beside `--native-settings-fingerprint`) |
| `--access <read\|write>` | `access` | Native permission preset. Claude write selects `acceptEdits` plus strict sandbox settings; Cursor write is unconfined. See [Access presets](#access-presets) for mappings and limits. Antigravity refuses. Mutually exclusive with `--tools` or `--exclude-tools`, and with `--sandbox` on Codex. No default. |
| `--json` | output mode | NDJSON `HarnessEvent` to stdout |

Claude prompts larger than 65,536 UTF-8 bytes use native print-mode stdin,
with an empty prompt argument. This applies to fresh and resumed turns and
keeps large requests out of the operating system's argument limit. The
descriptor reports this alternate transport as `launch.stdinPrompt`.
The same composed prompt is written once and stdin is closed. A broken pipe
is a transport failure and terminates that child; a late pipe error after
the child exits preserves its native failure classification. Ordinary prompts retain
their existing argv shape. This uses Claude's documented
[piped input](https://code.claude.com/docs/en/headless#pipe-data-through-claude)
support; its native 10MB input cap still applies.

### Tool-free turns

`hcn run claude --isolation tool-free --model opus --effort high --timeout 60 "Name this quoted prompt"`
starts a separate turn with built-in tools and MCP tools disabled. It also
skips native instruction, hook, skill, and extension discovery. This option
is invocation-only. Other harnesses refuse it. Resume, sessions, native
passthrough, and explicit tool, skill, access, autonomy, or discovery overrides
refuse. Config defaults for these dimensions yield to tool-free isolation;
model and effort defaults still apply.

Claude uses bare mode, which requires authentication that works in that mode;
OAuth-only installations may fail. A caller doing optional naming must keep
its fallback on failure. See the [native CLI reference](https://code.claude.com/docs/en/cli-reference).

### Resume-last

`hcn run <harness> --resume-last "prompt"` resumes the harness's most
recent session in the exact spawn cwd through each harness's own
most-recent grammar (claude `--continue --fork-session`, codex
`exec resume --last`, pi `--continue`, Antigravity
`--continue`; muse and cursor refuse - cursor's SDK backend has
no most-recent-conversation path, so the flag refuses instead of
silently starting a fresh conversation). Most-recent resolution stays inside the harness;
hcn only renders. A resume-last turn is resume-semantics: no defaults
profile runs, so a silently created session runs with native defaults.

Every resume-last turn emits one fixed pre-spawn warning event plus a
`store root <root> for scope <cwd>` diagnostic event before any harness
output, and, where a per-cwd directory exists (claude, pi),
warns (never refuses) when the per-cwd store directory is
absent. The `identity` event carries `resumeLast: true`:
the announced id was picked by the harness as most-recent, never
requested by the caller, and MAY be a fresh session or a stranger
session (another run's session, including a killed, failed, or unrelated
run's). On claude the announced id is the fork id, never the source id.
Callers that need strict continuation store ids and use `--resume`.

For Pi runs, native passthrough `-- --agent-dir <dir>` also selects the
profile used by the named-resume guard and resume-last store diagnostic.
It overrides `PI_CODING_AGENT_DIR`; a nonempty `PI_CODING_AGENT_SESSION_DIR`
still takes precedence for session storage. Relative flag paths resolve from
the spawn cwd. Transcript commands select the profile through the environment.

## Defaults, config, provenance

Every launch resolves through one precedence chain:

```
args  >  .hcn/config.json (git root, auto-discovered)  >  ~/.config/hcn/config.json (XDG)  >  built-in profile  >  harness default
```

The built-in profile pins the ratified defaults: effort `medium` (the only
value in all five uniform ladders; profile-tier effort reports divergence on
cursor, whose ladders are per-family), sandbox `workspace-write` (codex and
Antigravity; reported as divergence elsewhere), context window `272000`
(codex; Claude keeps its native auto-compaction default;
other harnesses report divergence),
discovery fully on, autonomy off, memory off. A dimension a
harness cannot express is reported as divergence, never a silent skip and
never a refusal. Resume turns bypass turn-option resolution and pass explicit
turn options. Omitted settings follow the native harness's resume behavior;
Codex can use current configuration instead of the saved model and effort.
Do not infer settings preservation from session-ID continuity. Question escalation (below) is the
deliberate exception: it rides each turn's prompt, so it resolves on
launch AND resume.

User config (`~/.config/hcn/config.json`, `$XDG_CONFIG_HOME` respected):

```json
{ "version": 1, "effort": "high" }
```

`memory: true` in either config tier removes HCN's disable override for
that machine or repo. Native memory settings still apply:

```json
{ "version": 1, "memory": true }
```

Codex callers can set `"contextWindow": 100000` in either config file or
pass `--context-window 100000`. The range is 1-272000 tokens. hcn renders
the numeric Codex override `-c model_context_window=272000` for a bare
launch. Claude accepts the same flag and config key at 100000-1000000
and renders native `--autocompact <tokens>`, an auto-compact window.
Without a flag or config value, hcn leaves Claude's native default intact.
The shared config key applies to Claude too; values below 100000 refuse.
`CLAUDE_CODE_AUTO_COMPACT_WINDOW` overrides that native flag;
Claude also provides `DISABLE_AUTO_COMPACT` and `DISABLE_COMPACT` controls;
their interaction with this flag was not tested. The actual compaction trigger
can depend on other native controls, including `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`.
Claude caps the supplied window
at the selected model's actual window; hcn forwards the requested value.
Native flag acceptance was checked with Claude Code 2.1.296; the earliest
supporting release is not established.
Resume and `hcn session` spawns apply only an explicit flag, without
profile or config defaults. Each harness owns automatic compaction;
these settings are not hard per-request token or billing limits. A large
prompt or tool result can exceed the configured window before compaction. Native arguments after
`--` can also override it. See the [Codex config reference](https://developers.openai.com/codex/config-reference).

The user config also accepts `claudeConfigDir` (issue #446), a launch
setting rather than a turn option. Choose the directory for the login you
intend to use. Even making the default path explicit can select a different
macOS Keychain entry and `.claude.json`:

```json
{ "version": 1, "claudeConfigDir": "/home/you/.claude" }
```

The value must be a non-empty absolute path with no NUL bytes. hcn does
no shell expansion, so `~/.claude` and `$HOME/.claude` refuse; write the
resolved path. The setting supplies a fallback `CLAUDE_CONFIG_DIR` for
Claude `run` and `session` launches and their argv/runtime previews,
plus `inspect --context`, fresh and resumed (named resume and
`--resume-last` alike), so a login performed against that
directory reaches the CLI from automated callers whose environment
strips the variable. Precedence: a per-run `--env CLAUDE_CONFIG_DIR`
entry (the empty-value delete included) beats the inherited variable (an
inherited empty value included), which beats this setting. With no
setting hcn adds no variable and Claude's native behavior applies, and
other harnesses never receive one. The key is user-level: a project
config that sets it refuses at config load, exit 2, naming the key,
whatever harness runs. hcn performs no auth preflight and never reads,
refreshes or stores credentials; the directory is Claude's own context,
which on macOS scopes the keychain entry Claude authenticates with, and
moves Claude's `.claude.json`, settings, session history and plugins
under it. A launch that applies the setting prints
`provenance: claudeConfigDir = "<path>" (user-config)` on stderr.
Sessions refuse `--env`; set the inherited variable to choose another
session context. `hcn transcript` and `hcn interactive` use the native
`CLAUDE_CONFIG_DIR` environment variable rather than this launch setting.
Older hcn versions reject the new config key, so upgrade callers that share
this user config before adding it.

Project config (`.hcn/config.json` at the git root, code-reviewed with the
repo) also carries tool floors and named toolsets:

```json
{
  "version": 1,
  "effort": "low",
  "tools": ["read", "grep", "glob", "list"],
  "toolsets": { "review": ["read", "grep"] }
}
```

The project `tools` key is both the default grant and the FLOOR: a `--tools`
arg exceeding it refuses with exit 2 naming both sets - never a silent
clamp. An empty floor refuses every grant (the turn-everything-off
workflow). Config parsing is hard-fail: unknown keys, malformed JSON, or a
version mismatch exit 2 naming the offender. Under `--json` the refusal is
`issue: "config-invalid"` with the key in `configKey` and the file in
`configScope` (see [Refusals](#refusals)).

Every resolved setting prints its provenance to stderr:

```
provenance: effort = "high" (user-config)
provenance: discovery = {"tools":true,...} (profile)
divergence: profile "sandbox" not expressible on pi; harness default applies
```

### Tool names

`--tools` and `--exclude-tools` accept canonical names only. Bare native names are not accepted; use `native:<name>` to pass a harness-native or extension tool through. The live table is printed by `hcn inspect <harness>` (`toolVocabulary`).

| canonical | claude | pi | codex | muse |
|---|---|---|---|---|
| read | Read | read | - | - |
| write | Write | write | - | category write |
| edit | Edit | edit | - | category write |
| shell | Bash | bash | - | category shell |
| grep | Grep | grep | - | - |
| glob | Glob | find | - | - |
| list | - | ls | - | - |
| web-fetch | WebFetch | - | - | category web |
| web-search | WebSearch | - | - | category web |
| subagent | Task | - | - | - |
| skill | Skill | - | - | - |

`toolMap` extends the vocabulary per harness via config (`toolMap.<harness>.<canonical> = "<native>"`):

```json
{ "version": 1, "toolMap": { "pi": { "web-search": "web_search" }, "muse": { "write": "write_file" } } }
```

Precedence is `project > user`; a category-only harness (muse) refuses a `toolMap` key whose canonical is not in its categories, naming the key (e.g. `toolMap.muse.read`). A canonical name with no counterpart on the current harness refuses with `unsupported-option` and the hint `add toolMap.<harness>.<name> to ~/.config/hcn/config.json or pass native:<name>`. hcn cannot verify that a declared native name exists at run time; a wrong name reaches the harness as an unknown tool.

On pi, `--tools` replaces the declared tool selection. A rendered list drops
unselected built-in and extension tools. Pi 1.4.0 retains registered MCP tools
unless the native selection contains an `mcp__` entry. They are not declared
by a plain built-in allowlist, but a granted tool such as `codemode` or
`tool_search` can reach them. A tool allowlist is not an OS or network sandbox.
A bare pi run renders no list, so its native defaults apply; dormant `grep`,
`find`, and `ls` stay off unless granted. Name extension tools through `toolMap`
or `native:<name>`. See Pi's [tool selection](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/cli.md#tools)
and [MCP exposure](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/mcp.md#control-tool-exposure).

### Access presets

`--access read` selects the canonical `read, grep, glob, list, web-fetch, web-search` preset.
`--access write` selects the harness's native write behavior below. These presets do not provide
a uniform security boundary across harnesses.

Rendering per harness:

| harness | `read` renders | `write` renders |
|---|---|---|
| claude | `--tools Read,Grep,Glob,WebFetch,WebSearch` + `--permission-mode dontAsk` + `--disallowedTools mcp__*` (closed inventory; no allow rules; MCP tools denied) | `--permission-mode acceptEdits` + strict sandbox `--settings` |
| pi | `--tools read,grep,find,ls` (+ web-search via toolMap) | nothing |
| codex | `--sandbox read-only` | `--sandbox workspace-write` |
| muse | `--disable-write --disable-shell` | nothing |
| cursor | SDK `tools: read, grep, glob, ls, webFetch, webSearch` + `disallowedTools: task, mcp` (bare runs and sessions set no restriction - the SDK's native defaults) | SDK native toolset, sandbox explicitly off (unconfined commands) |
| opencode | - (refuses; no access preset on its command line) | nothing |

On claude, the read preset denies every MCP tool (`mcp__*`). A deny rule wins over
allow rules, so the denial also overrides native MCP pre-approvals from settings.
The web tools keep their native approval semantics: the inventory lists them, but
it pre-approves no web requests, and it confines neither files (`Read` works on any
path) nor network. Use `--tools` for a custom or remapped set or to drop the web
tools; `--tools` refuses to combine with `--access`.

Claude write requests these native settings, without a blanket `Bash` grant:

```json
{
  "sandbox": {
    "enabled": true,
    "autoAllowBashIfSandboxed": true,
    "allowUnsandboxedCommands": false,
    "failIfUnavailable": true,
    "filesystem": { "disabled": false }
  }
}
```

Claude auto-approves sandboxed Bash, keeps filesystem isolation enabled, disables unsandboxed
retries, and is asked to stop if the sandbox cannot start. Native Bash checks still apply.
The sandbox covers shell commands, not native file or web tools. Native writable roots,
command exclusions, and managed policy still apply; this is not an all-tool workspace boundary.

The CLI `allowUnsandboxedCommands: false` setting makes Claude's sandbox admin-required unless
managed policy overrides it. Claude then ignores project settings that loosen the sandbox,
including project domain allowlists. Installs and tests may need trusted user or managed network
policy and writable paths. hcn does not add domains or widen that policy. See Claude's
[repository settings under an admin-required sandbox](https://code.claude.com/docs/en/sandboxing#repository-settings-under-an-admin-required-sandbox).

Explicit `--access write --autonomy` keeps the Bash sandbox settings and selects native
`bypassPermissions`; autonomy alone does not request this sandbox. Other tools follow the native
permission mode. Keeping filesystem isolation does not establish network confinement, and hcn sets
no domain policy. Claude's
[network approval rules](https://code.claude.com/docs/en/sandboxing#hosts-outside-your-allowed-domains)
allow hosts outside the allowlist in `bypassPermissions` unless `strictAllowlist`,
`allowManagedDomainsOnly`, or native denied-domain policy blocks them. Claude documents that
decision matrix for an interactive terminal session. hcn has not verified it in a headless run.
The network-plus-autonomy combination was not live-probed in the 2.1.296 qualification. The
matrix also governs only traffic that goes through Claude's own sandbox proxy. When a native
`httpProxyPort` or `socksProxyPort` applies, that custom proxy filters the traffic sent to it,
and Claude's `allowedDomains`, `deniedDomains`, `strictAllowlist`, approval prompts, and
local-address check stop applying to that traffic. A sandboxed command can connect to either
proxy, so setting only one port does not confine what the command reaches through the custom one.
These limits restate Claude's
[custom proxy configuration](https://code.claude.com/docs/en/sandboxing#custom-proxy-configuration)
page, checked 2026-10-18. No live native probe backs them.

hcn combines its sandbox and skill-selection fragments into one `--settings`
argument on fresh, named-resume, and resume-last launches. Caller passthrough stays verbatim:
on verified Claude 2.1.296, a later native `--settings` replaces earlier CLI settings, so a partial
caller override can remove hcn's sandbox settings. hcn does not merge caller JSON or settings files.

Cursor access selects the SDK toolset, not native CLI flags: `hcn run cursor` and
`hcn session cursor` execute the pinned `@cursor/sdk` in one Node worker hcn owns (the worker
runs under Node even when hcn runs under Bun; the native `agent` CLI is not spawned headless).
On `hcn run cursor`, read picks the strict allowlist above; write, and autonomy without an
explicit read, run the native toolset unconfined with the SDK sandbox explicitly off. An
explicit `--access read` stays read even with `--autonomy`. A bare run or session sets no
restriction keys at all: the SDK's own defaults own the bare case - its standard toolset
(shell, edit, write) runs without approval and its sandbox ships disabled in the pinned build -
so callers who want the restricted surface run `hcn run cursor --access read`. A Cursor session
has no restricted preset. The read preset is tool selection, not a sandbox: the
read set keeps the two web tools, `read` reads any path, and nothing confines the network; the
`mcp`
deny also removes custom tools and the `task` deny prevents subagents. The SDK loads project
and user file-based hooks natively; hcn authors none. The SDK does not expose a
programmatic approval or hook-reply API. There is no normalized Cursor `--sandbox` support and no
Cursor `--tools`/`--exclude-tools` selectors. The session surface refuses every option it cannot
express - the permission options (`--access`, `--tools`, `--exclude-tools`, `--no-tools`,
`--autonomy`), `--skills` and `--native-approvals` - exit 2 before the worker
spawns, with the same refusal shape a harness with no session permission dimension gives; a bare
Cursor session always runs at the SDK's native defaults, and `--setting-sources` selects the
SDK's scopes on the open line (issue #521). With `project` alone, no user-level hooks
register. User skills still load. A rule file in `~/.cursor/rules` loaded under neither scope; account-level User Rules are untested. `hcn inspect cursor --runtime --json --prompt "preview only"` reports the exact
mapping in its `sdk` block (worker argv, SDK id shape, access map, setting-source selection); `--argv` previews the worker
marker, because model, access, and resume settings ride the worker's stdin, not agent argv.
See [the Cursor access mapping](cursor-access.md).

`--access` together with `--tools` or `--exclude-tools` in the same run refuses `mutually-exclusive-options` (access selects a permission preset, not a filter over a tool grant). `--access` together with an explicit `--sandbox` on codex refuses the same way.

## Question escalation

A headless worker can ask the CALLER's user when a genuine decision blocks
progress, and the answer flows back via resume. `--questions` picks the
preamble: `ask` (the default) injects the escalation protocol, `assume`
tells the worker never to ask, and `none` injects nothing. The config key
is `questions` in both tiers; precedence is arg > project > user >
default. It is a behavior instruction, not a turn option: no flag ever
reaches the harness - the transport is a short protocol contract hcn
prepends to the prompt. It is independent of autonomy by ratified design:
autonomy covers interrupts the HARNESS raises (permission gates),
question escalation covers interrupts the MODEL raises (judgment gaps) -
`--autonomy --questions ask` is "tools free, judgment supervised."

Protocol: a worker that must ask ends its turn with a fenced `hcn-question`
block (`{"question","options":[..],"recommended":..}`) as the last content
of its final message. hcn detects it and emits a typed `question` event
(structured-first: the fields ARE the question; prose renders from them);
`done` carries cause `awaiting-input` with process exit 0 - asking is a
successful turn. The caller escalates through its own question tool, then
resumes with the answer: `hcn run <harness> --resume <id> --prompt "<answer>"`.
Id continuity per harness: claude stable, pi/muse caller-assigned,
codex/cursor/antigravity/opencode minted (the identity event carries the id). With
`--questions assume` the worker is instructed never to ask - it states the assumption it
proceeded under and continues.

A turn that ends `awaiting-input` arms no answer timer: the process has
exited, and the session id stays resumable for as long as the harness
keeps the session. `hcn session` keeps the process alive while it waits
and applies no idle budget of its own, so the caller owns any timeout.

## Events

### The protocol's TypeScript types

The package exports the types of both machine streams at
`@dungle-scrubs/harness-cli-normalizer/protocol` (ADR 0014, issue #441):
`RunEvent` (every line `hcn run --json` writes), `SessionEvent` (every line
`hcn session --json` writes) and `SessionCommand` (every stdin command the
session reads). They are the types the CLI writes with, not a copy, and they
describe the wire format of the installed hcn version. No client ships with
them - a consumer still owns the process and parses the NDJSON itself.
`SessionCommand` types the shape of each command, including the `v: 1` an
`approval` needs and the model or effort a `settings` needs. It cannot type
the value rules: an empty `id`, `job`, `model` or `effort` still type-checks
and is still answered as a malformed command. Both streams have one `done`
shape, `DoneEvent`. Its `escalation` is absent when hcn itself wrote the
line: on `hcn run --json` after a refusal, a transport failure or a crash of
hcn, and on `hcn session --json` only after a crash of hcn, since a refused
or failed session ends on `closed`. A crash can follow turns that already
wrote their own `done`.

- The normalized event surface is `HarnessEvent` in `src/execution/events.ts`: `identity`, `token`, `message`, `progress`, `tool`, `tool-result`, `tool-output`, `usage`, `compaction`, `background`, `limit`, `warning`, `error`, `failure`, `question`, `done` (with `done.failure`; `done.cause` includes `awaiting-input`). Event kinds and failure classes are additive across releases; a consumer ignores a kind or class it does not recognize and still waits for `done`. Additive optional fields (such as `resumeLast: true` on `identity`, or `parentCallId` on a subagent `tool`/`tool-result`/`message`) never break that rule: branch on presence, never on prose.
- For named resumes on create-on-missing harnesses, a checkable missing id is refused before spawn. A confirmed existing id produces no unknown-id diagnostic. When existence cannot be checked, an early `{kind: "warning", message: string}` advisory asks the caller to verify the id; it establishes no failure and does not change the turn verdict.
- After a nonzero one-shot process exit, optional `done.completion` preserves turn evidence separately from process failure: `native-terminal` records a successful native delimiter; `message-delivered` records assistant text without confirming turn completion. Neither judges work correctness. Keep delivered output even when `cause`/`failure` reports a process crash. Conflicting turn-failure evidence leaves `message-delivered` when assistant text was observed. `done.exitCode` remains the actual native status, matching `failure.nativeExitCode` for a native failure, while hcn's CLI failure status remains 1. Native diagnostics prefer the first bounded, redacted stderr Error headline over trailing stack frames. Persistent sessions retain their separate completed-turn and later `closed` events.
- `DROPPABLE_KINDS` (`token`, `progress`) marks events safe to drop when you only need the full messages. `failure` is never droppable, and neither is `compaction` nor `background`.
- `compaction` reports that the harness compacted its own context (ADR 0009). It carries `state`, a closed union of `started`, `compacted`, `noop`, `failed` and `aborted`, so a consumer branches with no default arm. `trigger` (`auto`, `manual`, `overflow`), `tokensBefore`, `tokensAfter` and `durationMs` are present only where the harness itself reported them; hcn derives none of them, and no harness pushes a context-occupancy percentage on a live signal. `detail` carries the harness's own reason or error text, so branch on `state` and never on it. Which harnesses report is `capabilities.compactionReporting` on the `identity` event; the roster is below. **Count `compacted`, not `started`:** hcn reports each record the harness sends, and claude has been observed sending two `compacting` status records for one compaction, so a start can repeat. A compaction can also arrive **between** turns - pi checks its threshold before a new prompt, so the event may reach a session caller on the next turn rather than the one that triggered it. Muse compacts **before** the turn and blocking, but hcn receives no usable live compaction signal from Muse 1.4.25: the view read fails while a compaction is in flight or on a fresh session, and the one case that serves it - a held resumed session after an installed replacement - folds only the prior turn's failed compactions, late; Muse is in the null roster below.

### Tool results and usage

`tool` carries `name`, optional `input`, and optional native `callId`. `tool-result` carries
optional `name`, `callId`, native `result`, `isError`, and a shell tool's `exitCode`. `tool-output`
(issue #521, cursor SDK) is one live partial chunk of a running shell tool call's output: `callId`
matching the call's own `tool`/`tool-result` events, the SDK's own `stream` (`stdout` or
`stderr`) where it reported one, and the chunk's `text`. Chunks arrive in stream order between
the call's `tool` and `tool-result`. Chunks are lossless because a completed result can truncate
output. Only the cursor SDK emits them today;
harnesses whose tools report no live output emit none. On a Claude subagent line (one whose
native record carries a non-null `parent_tool_use_id`), the `tool`, `tool-result` and `message`
events hcn emits from it also carry `parentCallId` - the Agent tool call whose subagent produced
them - so a consumer can route a subagent's own steps (background or inline) to the conversation
pane. Missing native fields stay absent:
Claude result blocks commonly identify only their call, so match them to `tool.callId` for the
name. Results retain structured values, including Pi extension `details`, rather than flattening
or truncating them. Pi's execution-end record is emitted once; partial updates and message echoes
are not duplicate results. Cursor completions also retain their native success/error/rejection
payloads. Codex results retain the completed tool item, Muse its result text, and Antigravity its
output or structured error.

A tool error does not establish a failed turn. `done.cause: clean` reports a clean lifecycle
outcome, including a session turn cancelled by a confirmed native interrupt. It does not judge
individual tools or a workflow's structured status. Inspect
`tool-result.isError` and the native result contract; hcn does not interpret extension-specific
statuses or invent a turn failure. An absent error flag means unknown, not success.

A shell tool's `tool-result` also carries `exitCode` only where the harness states that call's
exit status (ADR 0015). Absent means unknown, never zero, so prove a command succeeded with
`exitCode === 0`, not with `isError: false`. Codex forwards a `command_execution` item's
`exit_code`; Cursor its shell result's `exitCode`; Muse its bash result's `exit_code` when
`terminal_status` is `completed`. Pi, Antigravity and OpenCode report none.
Claude states a status only on a failure. Its `exitCode` is N when a Bash result has
`is_error: true` and its text starts `Exit code N`, N from 1 to 255, such as a timeout kill's 143.
A Claude result never carries `exitCode: 0`, because its output cannot prove a command exited 0.
A nonzero exit it reinterpreted (grep finding nothing), a pipeline that hid a failing run, a plugin
rewrite and a hook answering in the command's place can all look like a clean success. A Claude record
whose `tool_result_meta` or result block carries `rewritten_by_plugin` or `screened_by_plugin`
gets no `exitCode` at all. A `tool.call` hook answer can also forge the failure line, so a Claude
failure's `exitCode` can be the hook's rather than a command's; claude records no provenance mark
that could tell them apart, and the wrong code is a failure code, never a false success.

Native tool-denial reports can also produce `error.denial`, with required `tool` and `reason` strings,
optional `callId`, and optional `inputSummary`. Claude's final `result.permission_denials` entries
produce one nonterminal observation per valid entry. Claude does not include a reason there, so
`reason` is empty. `inputSummary` is JSON text limited to 512 characters; truncation can leave
incomplete JSON. Missing or unserializable input has no summary.

A turn that emits denial observations includes a positive `done.denialCount`. The count covers
observations in that turn, including persistent sessions, not distinct call IDs. Repeated native
reports count again. Zero observations leave the field absent. Human output appends `[denials: N]`
when the count is positive. Neither a denial nor its count changes native exit status or cause;
a native terminal error still produces failure independently. hcn does not retry or judge task
correctness from this count. A failed command or blocked network request can appear only as
`tool-result.isError`, so a missing count does not establish success.

`usage` is a lossless observation with `scope` and optional `inputTokens`, `outputTokens`,
`cacheReadTokens`, `cacheWriteTokens`, `reasoningTokens`, `totalTokens`, `costUsd`,
`inputIncludesCache`, `callId`, `model`, and `models`. Only finite nonnegative reported counts and costs
are emitted. Missing counts and prices are not zero, and totals are never synthesized.
`reasoningTokens` is already included in output. When `inputIncludesCache` is true (Codex), cache
counts are subsets of input; false marks separate counts; absent means that relationship is
unknown. `costUsd` is the harness's estimate, not authoritative billing or subscription spend.

| Harness | Usage observations | Accounting rule |
|---|---|---|
| Pi | `message` per completed assistant response (carrying the message's `model`), `tool` for reported nested model usage, `compaction` for reported summarization usage | Sum completed operations of the scopes needed; streaming/turn/agent echoes are not emitted. Failed attempts retain reported usage. |
| Claude | `turn` for main-loop tokens, carrying the distinct models the turn's main-loop assistant messages attested (`models`, first-seen order) whenever at least one was - exactly one also singles it out (`model`); subagent records and `<synthetic>` placeholders attest nothing; `session` for cumulative cost and each reported per-model breakdown (`model`) | Keep the latest session values per metric/model (or overall); do not add snapshots or combine per-model totals with main-loop totals. Session cost includes subagents and restored spend. |
| Codex exec | `session` | Cumulative thread totals, including earlier turns on resume; cached input is included in input. Read the latest snapshot, not a sum or a derived turn delta. |
| Codex app-server | `session` snapshots from `tokenUsage.total` | Read the latest snapshot, not a sum; it can include earlier turns. hcn does not turn the latest-request `last` field into a turn total. |
| Cursor | `turn` | Native terminal usage. |
| Antigravity | `session` | Native result accounting accumulates through the persistent session/process; do not sum snapshots. |
| OpenCode | `message` per step | The counts are that step's own, not a running total; a turn's spend is the sum over its steps, which the caller does. hcn derives no total. |
| Muse | none in its current stream | Silence is missing reporting, not zero usage. |

Codex exec's `turn.completed` name does not establish turn-scoped accounting:
[Codex 0.162.1's emitter](https://github.com/openai/codex/blob/rust-v0.162.1/codex-rs/exec/src/event_processor_with_jsonl_output.rs#L118-L128)
reads its stored `tokenUsage.total`, not `last`. Establish/resume observation confirmed that
these values include the earlier response; hcn reports the session snapshot without subtraction.

Both observations are available on run and live-session JSON streams where native records
provide them. Text mode shows tool-error markers but does not dump tool payloads or accounting.
[ADR 0012](adr/0012-native-results-and-usage-are-observations.md) records why these observations
remain separate from turn verdicts and caller-owned accounting. Closed-schema consumers need
updates for the new kinds and optional `tool.callId` before adopting this build.

### Which harnesses report compaction

`compactionReporting` is on the descriptor and rides the `identity` event as
`capabilities.compactionReporting`, so a caller reads it once per session on the
same channel, with no stderr parsing. `hcn inspect <harness> --json` prints it for
planning.

| Harness | Source | States | Tokens |
|---|---|---|---|
| Claude | stream | `started`, `compacted`, `failed` | yes |
| Pi | stream | `started`, `compacted`, `failed`, `aborted` | yes |
| Antigravity | stream | `compacted` | no (duration only) |
| Muse | - | none | - |
| Codex | - | none | - |
| Cursor | - | none | - |
| OpenCode | - | none | - |

**`null` means the harness reports nothing, not that it never compacts.** Codex,
cursor and Muse all compact natively, and none of them says so on any channel
hcn reads - for Muse, compaction is proven by its durable session log. On
1.4.25 the view read splits: it fails while a compaction is in flight or on
a fresh session, and a held resumed session that has installed a replacement
serves it - but what folds then is the prior turn's FAILED compactions,
late, so it is not a usable live signal either. Silence
from them is absence of reporting, not absence of compaction.

No per-run `divergence:` line is written for this. That line names a key the caller
asked for and the harness could not render; nobody asks for compaction reporting, so
the line would print on every codex and cursor run, including every run where
nothing compacted.

- **Compaction pauses the stream.** A harness goes quiet while it compacts: measured 25 to 47 s on claude, 24 to 33 s on codex, 25 to 39 s on cursor, 4.5 to 18 s on antigravity, 7 to 10 s on pi and about 7 s on muse (`docs/research/2026-09-22-compaction-signals/`). Set `--stall` above those, or a healthy run is killed mid-compaction. `--stall` is opt-in and unset by default.

### Background jobs

`background` reports the harness's own task records - one event per native `task_*` line,
inline (foreground) Agent calls included - read on `hcn run --json` and
`hcn session --json` alike, at the moment the native line arrives; `backgrounded` tells an
inline agent (`false`) from a background one (`true`) on the event whose native line carried
it. A job's end therefore arrives
as two events (`task_updated` then `task_notification`); the one carrying `outputFile`/`summary`
is the last:

```ts
{ kind: "background", id: string, job: "shell" | "agent",
  state: "running" | "completed" | "failed" | "stopped",
  backgrounded?: boolean, description?: string, callId?: string, agent?: string,
  detail?: string, toolUses?: number,
  totalTokens?: number, durationMs?: number, outputFile?: string, summary?: string }
```

- `job` and `state` are closed unions; branch on them, never on prose. Every optional field is
  the harness's own report, present only when the native line carried it; hcn derives none.
  `id` is the harness's own job id (claude's `task_id`) - the value a `stop-background` op names.
  `callId` is the tool call that started the job; `outputFile` is where its output is written
  (a shell's full output, an agent's transcript) - tailing it is the caller's job, not hcn's.
- Claude's mapping: `task_started` reports `running` with `description`/`callId`/`agent`;
  `task_progress` reports `running` with `detail` and its `usage` counts;
  `task_updated` with a status patch and `task_notification` report the end state, the
  notification adding `outputFile` and `summary`. `background_tasks_changed` and `task_summary`
  emit nothing; a `task_type` other than `local_bash`/`local_agent`, a record without a
  `task_id`, and an end record for a job whose type was never seen all emit nothing too.
- Claude reports task records for inline Agent calls too, and `backgrounded` tells them apart:
  `false` is an inline (foreground) agent, `true` a background job. It forwards the native
  `is_backgrounded` and derives nothing more: the flag is present only when the native line
  carried it (`task_started` today), and later records for the job carry no boolean, so their
  events omit it - a consumer that needs it on every event remembers it by job id. The Agent
  input's `run_in_background` is unreliable: Claude may background a call that omits it. The
  agent's own steps carry `parentCallId` either way.
- A job's end can arrive between turns, after Claude's `result`. When no published turn owns
  the event, including while a send awaits acknowledgment, it stands alone as a bare
  `background` line on the session `--json` wire and opens no turn. The preceding turn's
  events and `done` arrive first, including when stdout is backpressured.
  `background` is never droppable.
- Stopping one is a session op, `stop-background` (below); the other harnesses report no
  background jobs on any channel hcn reads today (pi's own `bg_bash`/`subagent` extensions are
  caller-side machinery whose data hcn does not interpret).

## Failures

Every failure - provider, work, transport, or refusal - arrives as a typed `failure` event and reduces to one self-sufficient summary on `done`:

```ts
type FailureClass = "rate-limit" | "usage-limit" | "quota" | "auth" | "budget" | "task" | "transport" | "unavailable" | "rejected" | "native" | "timeout" | "trust-refused" | "internal";
interface FailureSummary { class: FailureClass; retryable: boolean; message: string; code?: LimitCode; authKind?: AuthFailureKind; resetsAt?: number; issue?: RefusalIssue; option?: TurnOptionKey; facet?: DiscoveryFacet; supported?: readonly string[]; supportedBy?: ReadonlyArray<{ harness: string; spelling: string }>; hint?: string; nativeExitCode?: number; configKey?: string | null; configScope?: "user" | "project" | null; }
type TurnCompletion = "native-terminal" | "message-delivered";
type HarnessEvent = ... | ({ kind: "failure" } & FailureSummary) | { kind: "done"; exitCode: number | null; cause: ExitCause; failure?: FailureSummary; completion?: TurnCompletion };
type ExitCause = "clean" | "limit" | "crash" | "stall" | "killed" | "failed" | "awaiting-input";
```

The canonical consumer check, identical for a deterministic router and an agent:

```ts
if (done.failure) {
  if (done.failure.retryable) descendFallbackChain(done.failure);
  else pivot(done.failure); // rejected -> change options; budget -> raise cap; task -> surface
}
```

`nativeExitCode` is the harness process's own exit code. It is set on a `native` failure, on the `transport` failure hcn reports for a nonzero exit with empty stderr, and on an `auth` failure with `authKind: credential-access` when cursor's native CLI reported a locked-keychain diagnostic on stderr and then exited nonzero (the historical CLI path; hcn now runs cursor through the SDK, whose auth failures classify from the SDK's own error classes with no `nativeExitCode`). That failure retains the diagnostic line and following stderr, redacted and bounded to 4,096 characters, even if later lines evict it from the stderr tail. A stream-reported terminal error can carry the same kind without `nativeExitCode`. hcn masks secret-shaped tokens (`sk-` followed by 8 or more letters, digits, `_` or `-`; `token=`, `key=`, `secret=`, `password=` pairs become `[redacted]`) in the stderr text it puts in a failure message for a nonzero exit, of every class, and in run mode's stderr-tail `error` event, before the length bound. Decoded `error` events and hcn's logs carry the harness text unchanged. Identifiers (session UUIDs, model ids, paths) are kept verbatim because they are what the log exists to correlate.

A harness writes each record on one output line, and a whole reply (reasoning included) can ride on one line. hcn reads lines up to 16,777,216 characters on every stdout and stderr stream of a run or a session. A longer line is discarded and is never silent: hcn reports the overflow, naming the stream and the line's size in UTF-8 bytes, and its message starts `output line overflow:`.

What the overflow means depends on what the discarded line carried, because a discarded line costs the caller only what it held.

- On stderr, an overflow is a `transport` failure, as it always was.
- On stdout, a discarded line that was an **echo record** - a record that only repeats content hcn already read from an earlier record (pi's `turn_end` and `agent_end` repeat the assistant message `message_end` carried) - lost nothing. It is a `warning` event and never a failure, and its message ends with `; it repeats records already read`.
- Any other discarded stdout line is held as pending evidence until the turn ends. A later assistant message in the same turn supersedes it: the turn recovered, so the discard cost the caller nothing. A turn that then ended successfully reports a `warning` whose message ends with `; the turn completed after it`; a turn that ended in an error or a cancellation, and a turn with no later assistant message, fail with the `transport` failure.

In a session, the overflow settles with the turn it landed in. Every ending that reports a turn's outcome to the caller settles it there:

- the turn-end record settles it, and a turn that ended in an error or a cancellation fails on it;
- a refused opener - the harness refused the command that opened the turn - settles it, and the refused turn fails on it;
- a `handled` receipt that ends a published turn - the harness consumed the input with no run - settles it, and that clean ending warns on an overflow the turn recovered from and fails on one it did not;
- a turn still open when the process died settles it, and fails on it.

A `handled` receipt for a turn that was never published reports no turn outcome at all, so the overflow stays pending evidence and settles with the next turn that ends. An echo record between turns still warns. Any other overflow between turns keeps the older behaviour and is parked as a failure with the next turn.

A pi reply that ends with `stopReason` `stop` or `length` and no answer text (for example, reasoning only) fails the run with a `task` failure. Its message names the stop reason and pi's token counts, for example `pi turn ended with stopReason length and no text (usage: input 1234, output 5678, reasoning 910)`. A later reply with text in the same run supersedes it, as for `stopReason` `error`.

`retryable` is `false` for `task`, `budget`, `rejected`, `native`, `timeout`, `internal` and `true` for the rest. `unavailable` is a provider that cannot serve the requested model or route (model not found, not loaded, not supported); retryable, route elsewhere. `rejected` is non-retryable across the whole model chain because the remedy is different options or a different harness.

Codex API key, project, and organization spend caps report failure class
`usage-limit` and `done.cause: "limit"` in both run and session mode. The native terminal error still streams. Exec exposes only the scoped
message; app-server exposes `codexErrorInfo` scope codes. These caps carry no
`resetsAt` unless the native error states a reset time.

`resetsAt` is present when the harness reports a reset time: claude's
`rate_limit_event`, and a limit wall whose text states one (codex
`try again at ...`, rendered in the harness's local zone at minute
precision and reported as the end of that minute; pi's
`Try again in ~N min`). Pi on `openai-codex` states the reset only over
its SSE transport, where the backend answers HTTP 429. Over WebSocket,
which pi's default `transport: "auto"` picks first, pi reports
`Codex error: The usage limit has been reached` and drops the reset, so
the failure carries no `resetsAt`. The workaround is `"transport": "sse"`
in pi's `settings.json`. It costs something on every run: WebSocket keeps
one connection per session and sends only the new conversation items
after the first request, while SSE resends the full history on every
model call, including each tool-call round inside one turn. A consumer
treats an absent `resetsAt` as unknown, not as "retry now".

### Transport phrasings

A `transport` failure means the network or provider tore the conversation down before any verdict on the work, so retrying unchanged or routing the same work to another model is fine. The phrasings that read as transport cover HTTP 5xx (`HTTP 503`, `HTTP 529`, `502 Bad Gateway`, `gateway timeout`), Node socket errors (`ECONNREFUSED`, `ECONNRESET`, `ENOTFOUND`, `EAI_AGAIN`, `ETIMEDOUT`, `socket hang up`, `fetch failed`, `network error`), and WebSocket abnormal closes. The coded form covers close codes `1001` going away, `1006` abnormal, `1011` internal error, `1012` service restart, and `1013` try again later (1000 normal, 1002 protocol error, 1003 unsupported data, 1008 policy violation, 1009 message too big, and 1010 mandatory extension are a normal close or an endpoint refusing the traffic, and do not match). The codeless close form is anchored: start of a line or after an error colon, at end of line, or followed by `before` / `unexpectedly` / `abnormally` / `without` / `by the server` (or peer, remote, provider). The `WebSocket is not open` form is anchored the same way, at end of line or before `: readyState`. Pi's openai-codex provider over WebSocket reports a mid-response close as `stopReason` `error` with the close phrasing riding in `errorMessage`; the terminal-error classifier picks the WebSocket close up as transport, retryable. The same provider reports a stalled stream as `WebSocket idle timeout after <n>ms` and a failed connection as `WebSocket connect timeout after <n>ms`, and codex reports exhausted stream retries as `stream disconnected before completion: <cause>`. Both forms match only at the start of a line or after an error colon, as the codeless WebSocket forms do. These read as transport, except that auth and limit walls are checked first, so a codex disconnect whose cause is `401 Unauthorized` stays `auth`. The `overloaded_error` type (Anthropic's HTTP 529, also returned by Anthropic-compatible providers) reads as transport. OpenAI's `Our servers are currently overloaded`, `The server is overloaded`, and `An error occurred while processing your request` also read as transport at line start or after an error colon. The bare `terminated` stream error matches only at line start or after an error colon and at line end; prose about a terminated process stays `task`.

### Refusals

An option the harness cannot express refuses before spawn and exits 2. The
prose goes to stderr; under `--json`, stdout carries a `failure` with class
`rejected` and then `done` with cause `failed`. The failure's `issue` comes
from a closed set (`src/interpretation/refusal.ts`):

```ts
type RefusalIssue = "unsupported-option" | "unsupported-option-facet" | "extension-option-unavailable" | "unsupported-on-resume" | "invalid-option-value" | "unknown-effort" | "unknown-model" | "invalid-env" | "invalid-tool-grant" | "unknown-tool-name" | "mutually-exclusive-options" | "prompt-flag-injection" | "no-autonomy-mode" | "no-session-mode" | "native-settings-unavailable" | "native-settings-changed" | "unsupported-passthrough" | "config-invalid";
```

Every refusal names an alternative in `supported` and `message`, not only a negation.

The same holds for `hcn inspect`: under `--json`, a refusal from the
descriptor dump, `--argv`, `--runtime`, `--capabilities`, `--context` or
`--models` is one `failure` and then `done`, with exit 2. Without `--json`,
stdout stays empty and stderr carries the prose. Two modes keep their own
shapes. `--transcript` reports errors as a `transcript-inspection-error`
object (see [Transcripts](transcripts.md)). `--native-settings` answers every
request with its own result object, `unavailable` with reason
`invalid-request` for an invalid one, unparseable options included.

A user or project config file hcn cannot load refuses with
`issue: "config-invalid"` on every command. Two fields always come with it:
`configKey`, the offending key path (`"claudeConfigDir"`,
`"toolMap.pi.web-search"`), or null when the file as a whole is at fault
(unreadable, not JSON, not an object); and `configScope`, `"user"` or
`"project"`. No field carries a config value, and the message never quotes
the file's text:

```json
{"kind":"failure","class":"rejected","retryable":false,"message":"Request rejected (config error: config key \"claudeConfigDir\" must be a non-empty absolute path) - change options or harness","issue":"config-invalid","configKey":"claudeConfigDir","configScope":"user"}
{"kind":"done","exitCode":null,"cause":"failed","failure":{"class":"rejected","retryable":false,"message":"Request rejected (config error: config key \"claudeConfigDir\" must be a non-empty absolute path) - change options or harness","issue":"config-invalid","configKey":"claudeConfigDir","configScope":"user"}}
```

### Crash tier and the command ledger

`internal` is hcn's own bug, not a harness outcome. An uncaught exception,
an unhandled rejection, or a rejected main loop routes to one crash handler:
stderr carries the message and stack; a `--json` stream additionally gets
`{"kind":"failure","class":"internal",...}` then
`{"kind":"done","exitCode":4,"cause":"crash",...}` (a session stream ends
with `closed` instead); the process exits **4**, a code no ordinary class
uses. A dispatch-level usage error (unknown command, unknown harness,
missing harness) exits 2 and, when the command's own options carry `--json`,
writes the same `failure`/terminal pair so a parser never sees an empty stream.
Only a bare `--json` counts: `--json=<value>`, a `--prompt` whose text is
`--json` (on `run`, `inspect` and `session`), and anything after `--` do not. An
unknown harness carries `issue: "unsupported-option"` and a missing
`inspect` harness `issue: "invalid-option-value"`, each with the harness list
in `supported`.

Every invocation also appends two lines to a durable command ledger at
`$HCN_STATE_DIR`/`$XDG_STATE_HOME`/`~/.local/state` + `hcn/commands.jsonl`:
a `start` line (command, pid, timestamp) before work and an `end` line
(exit, ok) after. A crash appends its end line with `crashed: true`. A
`start` with no `end` is the trace of a hung or killed invocation. Appends
are diagnostics: a failed append never fails the command. One exception: a
closed session launch appends its `start` line only after the closed checks
pass (the dedicated home, its overlaps with hcn's state and closed
directories, and the host configuration), because those can refuse
precisely because the state directory lies inside the dedicated home - a
closed launch that stops before that point, a parse refusal included,
writes no ledger line at all, so hcn never writes into the dedicated home
it is refusing (issue #581). The switch is read as the parser reads it: a
`--closed` after `--`, or a prompt whose text is `--closed`, is not one.

The ledger is diagnostic only. The run lifecycle observer (RFC-03 slice 11) is
a separate, off-by-default seam: when `HCN_OBSERVER` holds a non-empty
absolute path, `hcn run` streams lifecycle records to that command as
`hcn-observer/1` NDJSON - one `started` line, one line per run event, the
terminal `done` - exactly as the "Run lifecycle observer" section below
documents. The harness child receives `HCN_INVOCATION_ID` so an observer can
correlate. A delivery failure is swallowed: it never fails or delays the run.
The deployment sets the variable only where an observer is installed and the
reflection intake's backup gate has passed; the observer side refuses while
the gate is closed.

### Run lifecycle observer (ADR 0011)

When `HCN_OBSERVER` names an executable file, `hcn run` streams lifecycle
records to that command's stdin as `hcn-observer/1` NDJSON: one `started`
line (invocation id, timestamp, harness, cwd, hcn version), one line per run
event (the same objects `--json` prints, minus token and progress), and the
terminal `done` (exit code plus hcn's own exit cause, `killed` included). The
harness child receives `HCN_INVOCATION_ID` so an observer can correlate. The
child is detached and fire-and-forget: a missing, failing or slow observer
never fails or delays the run, and an unset variable leaves it byte for byte
unchanged. The stream contract is
https://github.com/dungle-scrubs/harness-cli-normalizer/blob/main/docs/observer.md;
the reflection intake ships one such observer.

### Muse pending native approvals (issue #179)

`muse exec` omits pending approvals from stdout, so a headless turn blocked
on one would hang with no event until `--timeout` (`hcn run` arms no stall
clock; `--stall` is session-only). While a muse turn runs, hcn polls the
read-only MSP `approval/listPending` operation through a helper `muse serve`
process owned by that turn and reaped with it. The helper never loads the
session, never decides anything, and carries only the blocked subject
(approval vs input), the approval's subject kind, and whether the approval
is a sandbox escalation - never request payloads.

A single non-empty sample stops nothing: judge-decided approvals for
ordinary tool calls appear briefly, then clear. The turn ends only when the
same request identity persists across 30 consecutive polls (about 30
seconds), or at once when an approval is judge-escalated (a human was
asked, and a headless run has none) or asks to run outside the muse
sandbox (`sandbox_permissions: require_escalated` in the tool args - muse
never sends that class to its approval judge, so no wait can resolve it).
A request that resolves itself (`autoResolutionMs`) is never reported
before its deadline plus a margin. Either way the turn emits an `error`
naming the blocked subject, then `failure class=task` (`retryable: false` -
a sandbox escalation names `-- --sandbox-network enabled` first: it keeps
approvals and the filesystem sandbox and fits a command that needs network
or a local listening socket; otherwise answer it in muse, or rerun with
`--autonomy` only if unattended approvals are acceptable; never auto-route)
and `done cause=failed` with exit 1. When the pending set itself cannot be
read (the helper is slow to start, crashes, or answers unreadably three
polls in a row), the turn fails closed with `failure class=transport`
(`retryable: true` - hcn could not watch the pending set, so the run was
stopped rather than risking a silent hang).

## Machine session

Sessions resolve the memory dimension at spawn - default off, same as
runs (`--memory` / `--no-memory`, config `memory` in both tiers;
claude spawns with `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`, codex spawns
`codex app-server --disable memories`, pi has no built-in memory). Cursor
and antigravity have no memory switch: with no memory value they run on
their native memory and say so on stderr, and an explicit value refuses
(issue #604). The preview, a fresh launch and a resume carry the same
switch. A resumed codex
thread replays the context it started with: memory off keeps a memory-off
thread memory-off, but cannot remove a memory section that an earlier
memory-on start already recorded. A codex resume (launch or preview) says
so on stderr: `divergence: memory = <value> applies to threads codex
starts; a resumed codex thread keeps the memory context it recorded when it
started`.

`--json` is the same session for a program instead of a human: NDJSON events
on stdout, NDJSON commands on stdin, for a consumer that owns its own input
timing (queue, fence, replay). Without `--json` the human REPL is unchanged.

stdout is NDJSON only - no prompt, no rendered text. The first line is a
`session` event, the last is one `closed` line. Each turn between them is a
`turn` line, the harness's own `HarnessEvent` lines (the same kinds as
`hcn run --json`; see [Events](#events)), and a turn-scoped `done` (`exitCode`
null; a turn cut short by the harness dying carries the process exit code,
equal to `closed.exitCode`). Between turns, an event no turn owns can stand
alone on the wire - a bare `background` line (a background job ending
after `result`, [above](#background-jobs)), or, on a pi session with
`--native-approvals`, a bare `approval-request` or `approval-cleared` line
(a dialog raised, expired or ended with the process while no turn is open;
see [Pi extension dialogs](#pi-extension-dialogs)). The four control events that frame the stream,
as hcn 0.9.8 emitted them for one send:

```jsonl
{"kind":"session","sessionId":"..","harness":"claude","hcn":"0.9.8","questions":"ask","origin":"fresh"}
{"kind":"disposition","id":"in-1","disposition":"started"}
{"kind":"turn","turnId":"<sessionId>:turn-1","id":"in-1"}
{"kind":"closed","exitCode":0,"cause":"clean"}
```

- `session.sessionId` is the caller-side handle (the `--session-id` value,
  or a random UUID). The `identity` event inside the first turn carries the
  id the harness confirmed; on pi that is the harness-minted id.
- `session.origin` is `fresh` for a new conversation or `resumed` when `--resume` (or its `--session-id` alias) continued a conversation that already exists in the harness store. A refused unknown-id resume emits no `session` event at all.
- `turn.id` is the id of the `send` that opened the turn. Native background
  output has no caller id.
- `session.controls` advertises `deliveryModes`, `interrupt.supported`,
  `approvals.supported` (the
  [approvals channel](#session-native-approvals), armed by
  `--native-approvals`) and `stopBackground.supported` (the
  [stop-background op](#delivery-and-interruption-controls)).
  `hcn inspect --capabilities` reports `sessionControls` as the harness's
  potential support. A session reports what its process supports: Claude
  interrupt support is `false` on the `session` line and becomes `true` only
  when the process advertises it on its `system/init` record; `stopBackground`
  is a descriptor fact, `true` on Claude with no process advertisement
  needed. Every change re-announces the `identity` event with the same
  session id, so read the latest `identity.capabilities.sessionControls`
  after the first line. If these fields are absent, the build does not
  advertise explicit controls.
- `closed.cause` is one of `clean`, `limit`, `crash`, `stall`, `killed`,
  `failed`. `closed.failure` carries the reduced `FailureSummary` when the
  cause is not clean and a failure was seen. `awaiting-input` ends a turn,
  never a session. `failed` is the cause when the harness refused hcn's
  session open (codex answering `thread/start` with an error) and then
  exited cleanly, unless the refusal
  classifies as a rate-limit, usage-limit or quota wall, which takes limit
  precedence: `closed` reports cause `limit` instead, and hcn exits 1; codex
  rejects the waiting send with reason `native-rejected`. A nonzero exit while no turn
  is open (for example,
  codex dying before it answers hcn's session open or `turn/start`) reports
  a failure on `closed.failure`, with cause `crash`. A failure already
  reported on stderr (an auth or limit wall) wins over the stderr-tail
  fallback; a limit wall keeps cause `limit`. A session turn
  still open when the harness exits nonzero with no failure already
  recorded and exit cause `crash` falls
  back to the same stderr-tail classification run mode uses (transport,
  unavailable, and trust phrasings; otherwise
  `native` with the tail; `transport` on an empty tail), and the failure event lands inside
  the dying turn before its `done`. The matching `done.cause` stays
  `crash`, and `closed.failure` carries the same summary. A limit wall
  on stderr still ends the turn as `limit`. A refused prompt (pi's
  `prompt` answered `success: false`) ends its turn with `done` cause
  `failed` carrying the failure; the closed event that follows has
  cause `clean` when the harness then exits 0 on stdin EOF, unless the
  refusal classifies as a rate-limit, usage-limit or quota wall, which
  takes limit precedence: that refusal ends its turn `done` cause
  `limit` carrying the failure, and the session closes `limit` and hcn exits 1;
  the session-level limit cause, once set, persists even if later turns
  succeed. When Pi closes with `limit`, `closed.failure` reports the latest
  limit failure. A later ordinary refusal keeps its own `done.failure`
  without replacing the limit on `closed`.

stdin carries one command per line (blank lines are ignored):

```jsonl
{"op":"send","id":"in-1","text":"explain a monad in one sentence"}
{"op":"answer","id":"in-2","text":"prod"}
{"op":"settings","id":"set-1","model":"haiku","effort":"low"}
{"op":"stop-background","id":"stop-1","job":"<background event id>"}
{"v":1,"op":"approval","id":"d-1","requestId":"<offered>","choiceId":"allow"}
{"op":"close"}
```

The `approval` command answers a forwarded native permission request
([below](#session-native-approvals)); the `settings` command changes the
session's model and/or effort ([below](#mid-session-model-and-effort));
the `stop-background` command stops one background job
([above](#delivery-and-interruption-controls)); every other command is a
turn input or a lifecycle control.

- Every well-formed `send`/`answer` gets exactly one `disposition` event,
  in command order. `started`: the harness accepted the text. Pi and codex
  wait for their native command response before reporting this disposition
  (codex settles on the `turn/start` / `turn/steer` JSON-RPC response).
  The native mechanism decides when the input runs. Claude's default busy
  input can join the current turn; pi and codex steer it into the running
  turn - codex under its `expectedTurnId` precondition,
  so a send that arrives after the native turn ended reports `rejected`,
  not silence. hcn keeps no queue of its own - ADR 0007 - except that pi
  sends are written one at a time: each waits until pi answered the previous
  send's command response, because pi handles rpc commands asynchronously and
  back-to-back writes race (the later steer starts its run first and pi
  refuses the earlier prompt with `Agent is already processing`). The hold
  sequences the wire only; steer and followUp still decide when the input
  runs. A closing drain writes held sends out while the turn it waits on is
  still open, so stdin EOF after several sends delivers them all; a hold
  reports `rejected` (`closed`) when the session ends before the wire freed
  it. `rejected`: the
  text was not delivered and will not be. Rejected reasons: `closed`
  (session closing or harness dead), `no-open-question` (`answer` with no
  `awaiting-input` turn to answer), `native-rejected` (the harness refused
  the command, or hcn's Cursor SDK worker declined an input it had
  deferred before the native send), `unsupported-delivery` (an explicit
  mode is not supported),
  or `write-failed` (the harness's stdin pipe broke; a `closed` follows).
- A send's id rides to the turn it opens: correlate by reading `turn.id`.
  Pi and codex steer a mid-turn send into the running turn, which keeps its
  opening send's id. A merged Claude input creates no additional turn.
  Pi's `handled` receipt accepts an input without starting a run; queued
  input and late receipts create no phantom turn.
- `answer` composes hcn's question-answer preamble
  (`The user answered the question: "<q>" with: <text>. Continue accordingly.`)
  around the text, so the consumer never re-derives it. A plain `send` after
  a question opens a turn with no preamble: `answer` to answer, `send` to
  change the subject. `send` also accepts `"verbatim": true`, which writes
  the text exactly as given, with no question preamble in any `--questions`
  mode - how a host types the harness's own slash command. What a slash
  command reaches differs by harness: on a Claude session the verbatim text
  runs Claude's slash commands (`/model haiku`, `/compact`), but a typed
  `/model` follows Claude's own precedence - after a `settings` model
  change it can be acknowledged yet leave the model unchanged, or switch
  it (observed native behavior, delivered verbatim), so prefer the
  `settings` op when a specific model matters. On a Pi
  session the RPC prompt channel runs extension commands and skill/prompt
  template expansion (`/skill:x args`) only - interactive built-ins such as
  `/model` or `/compact` are typed into the model as ordinary text, never
  executed; change Pi's model through the `settings` op instead. `answer`
  refuses `verbatim` in any spelling (malformed); a non-boolean `verbatim`
  is malformed.
- End of stdin means `close`. A malformed line (not JSON, unknown `op`,
  missing or empty `id`, non-string `text`, invalid `delivery`, a missing or
  empty `job` on `stop-background`, a malformed `approval` decision - missing
  `v`/`id`/`requestId`/`choiceId`, a non-string `message`, `answers` values
  that are not a label or a non-empty label array) produces an `error` event,
  no disposition, and the session continues.

Exit codes: 0 when `closed.cause` is `clean`; 1 otherwise; 2 for a refusal
before the stream opens (invalid flag, no-session-mode harness, unknown
model, unknown effort, provider off pi, bad `--stall`); 4 for an hcn
internal crash - an `internal` failure and a `closed` pair with `cause`
`crash` reach stdout when the crash handler runs, and a hard kill (no
handler output at all) leaves the durable command ledger's start line
without an end (see "Crash tier and the command ledger"). A refusal still owes the stream its
terminal pair: the prose goes to stderr, and stdout carries
`{"kind":"failure",...}` then `{"kind":"closed","cause":"failed"}`. A spawn
failure (harness binary missing) writes a `transport` failure and the same
`closed`, exit 1. The exit code is always set after the terminal line is
flushed, so a consumer reading to `closed` never loses it. If the consumer
stops reading and stdout breaks (EPIPE), hcn closes the session - grace,
then signal - and exits 1, rather than leaving the harness child running.

Session flags on `--json`: `--stall <seconds>` is a per-turn inactivity
budget - a turn that produces no output for the budget ends `done` with
`cause: "stall"` and the session closes with `cause: "stall"`. `0`
disables it; there is no default. `--timeout <seconds>` (ADR 0016) is the
wall-clock budget for the WHOLE session, the same flag and validation as
on `hcn run` (whole seconds, 0 disables, config key `timeout`, arg over
config tiers): armed once at session open, never rearmed by output and
never paused - a native approval a host is deciding does not extend it.
When it passes, the session ends the way a stall ends it: the open turn
is published and failed, the child is escalated (SIGTERM, then SIGKILL
after grace), the turn ends `done` `cause: "stall"`, the session closes
`cause: "stall"`, and hcn exits 1. The failure that rides `done` and
`closed` is class `timeout` and the boundary log event is `stall` with
`reason: "session-deadline"` (the run lane reports a deadline kill as
`killed`; sessions have no per-turn budget, so `stall` is their clock-end
cause). `--provider` is pi only, validated the
same way as on `hcn run` and refused elsewhere with exit 2. `--effort <v>`
sets the effort for the session spawn, validated against the ladder that
applies to the picked `--model` exactly as on `hcn run` (claude `--effort`,
pi `--thinking`); a session without it runs at the harness's own default
- no profile effort is pinned onto sessions. `--skills <a,b>` is the same
allowlist `hcn run --skills` takes, resolved against `$HCN_SKILLS_ROOT`
through the same code path: pi loads only the picks, claude narrows the
registry via `--settings skillOverrides`, codex via `-c skills.config`.
The allowlist is a spawn property, so it holds for the whole session across
every turn (resume included); antigravity cannot enforce it and
refuse with exit 2 rather than open with the full set, and unknown names
refuse with exit 2 before spawn. The other
session flags (`--model`, `--session-id`, `--cwd`, `--questions`, `--context-window`,
`--memory` / `--no-memory`, `--setting-sources`) behave as in the REPL.
`--setting-sources <list>` (claude: `user`, `project`, `local`; cursor: `project`, `user`)
selects which settings scopes the session child loads, replacing each harness's
curated default (claude `project`; cursor `project,user`). On cursor, `project` alone
registers no user-level hooks. User skills still load. A rule file in `~/.cursor/rules` loaded under neither scope; account-level User Rules are untested.
See [Turn flags](#turn-flags); other harnesses refuse it with exit 2.

The run spawn configuration (ADR 0016) rides a session spawn on claude -
its session grammar is the run print grammar (live-verified 2.1.337) - with
the same meaning, validation and rendering as on `hcn run`, and holds for
the whole session: `--system-prompt <text>` (claude renders the flag plus
the dynamic-section exclusion; an empty text refuses exit 2),
`--append-system-prompt <text>`, `--no-extensions` and `--no-skills` (the
run spellings; `--no-extensions` pins the same `--setting-sources project`
pair the session default already renders, so the pair emits once, and it
refuses together with an explicit `--setting-sources` exactly as on a run),
and native passthrough after `--`, appended verbatim to the session argv
(wrong-harness flags there fail in the harness itself and surface as
native errors, never as hcn refusals). Pi sessions accept the prompt and discovery flags
plus a limited native tail (see [Session permission controls](#session-permission-controls)).
Codex sessions accept `--system-prompt` (`-c instructions=`, the run rendering, live-verified 0.177.3) and refuse the rest. The prompt rides as a TOML basic string (`-c instructions="..."`, quotes, backslashes and control characters escaped), because Codex reads an override value as TOML first: unquoted, `true` would be a Boolean and `"text"` would lose its quotes. Cursor and antigravity refuse these options before spawn with exit 2. A
host moving a `hcn run claude` research command to a session keeps the
whole flag line and changes only how the prompt arrives:

```bash
hcn session claude --json --model <id> --effort medium \
  --tools read,grep,glob --no-autonomy --no-memory --questions none \
  --timeout <seconds> --cwd <dir> --system-prompt <text> \
  --no-extensions --no-skills \
  -- --restricted --strict-mcp-config --no-session-persistence
```

with the prompt written as stdin `{"op":"send","id":..,"text":..,
"delivery":"steer"}` once the `session` line has arrived. A resumed
session repeats the spawn configuration the same way: the flags ride the
re-spawned process, as the skills allowlist already does.

One send, then close (stdin EOF after the send lets the turn finish, then
closes the session):

```bash
printf '%s\n' '{"op":"send","id":"in-1","text":"say hi"}' \
  | hcn session claude --json | jq -c '{kind, disposition, cause}'
```

Driving it from a process that keeps the session open:

```js
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const child = spawn("hcn", ["session", "claude", "--json"], {
  stdio: ["pipe", "pipe", "inherit"],
});
child.stdin.write(`${JSON.stringify({ op: "send", id: "in-1", text: "say hi" })}\n`);

const rl = createInterface({ input: child.stdout });
for await (const line of rl) {
  const ev = JSON.parse(line);
  if (ev.kind === "message") console.log(ev.text);
  if (ev.kind === "disposition") console.error(`in=${ev.id} ${ev.disposition}`);
  if (ev.kind === "closed") console.error(`closed cause=${ev.cause} exit=${ev.exitCode}`);
}
```

### Delivery and interruption controls

`send` and `answer` accept optional `"delivery":"queue"` or
`"delivery":"steer"`. Omission preserves the native default.

| Harness | Queue | Steer | Interrupt |
|---|---|---|---|
| Claude | `priority: "later"`, a later native turn | `priority: "next"`, can join the current turn | Native `interrupt` control request, once the process advertises `interrupt_receipt_v1` |
| Pi | Prompt with `streamingBehavior: "followUp"` | Prompt with `streamingBehavior: "steer"` | Native `abort` |
| Codex | Unsupported | `turn/start` when idle, `turn/steer` while busy | Unsupported |
| Cursor | Unsupported | Unsupported | Native `Run.cancel`, best-effort |
| Antigravity | Unsupported | Unsupported | Unsupported |

Muse has no persistent session. Cursor's session runs the SDK in hcn's worker: `send`,
`answer`, `interrupt`, and `close` work, a send while a run is active is rejected natively
(the SDK allows one active run; hcn keeps no queue), and cancellation is best effort and
cannot undo completed actions. The SDK can also raise a native `request` (an approval or
input ask) that has no reply API; hcn reports it as an error event it cannot answer - answer
through native hooks or hcn's question protocol instead. Pi follow-ups run when the active
work finishes; Pi steering reaches the next native boundary after the current
assistant response and tool calls. Both can remain inside one native run, so a
queued message does not promise a separate hcn `done` event. Unknown modes are
malformed commands. A recognized but unsupported mode gets one rejected
`disposition` with reason `unsupported-delivery`, without writing native input;
the session remains usable.

To interrupt, send `{"op":"interrupt","id":"stop-1"}`. Keep replacement text
in the caller. After writing the native request, hcn emits:

```jsonl
{"kind":"interruption","id":"stop-1","state":"requested"}
{"kind":"interruption","id":"stop-1","state":"interrupted"}
```

Exactly one terminal receipt follows `requested`: `interrupted` when the
harness aborted the active run, or when a deferred input was cancelled
before any run started; `not-active` when the worker reports an explicit
no-target idle decline, or when an accepted request cancelled no run because
the target had settled normally or was idle; or `rejected` with reason
`closed` or `native-rejected`. The receipt
describes the turn that was running when hcn wrote the request, never a later
one: an accepted request written while idle reports `not-active`, and a target turn that
settled normally before an accepted acknowledgement reports `not-active` even if another turn
is running or aborted when the acknowledgement arrives. A request the harness
refused stays `rejected` even when the run's completion arrives first.
An already closed session, unsupported interruption or failed write is
rejected immediately, with reason
`closed`, `unsupported` or `write-failed`. A successful native command response alone is not confirmation
of interruption. Interrupt rejection logs carry correlation metadata, without native error text.
An interrupt carrying `text` is malformed; send the replacement
as a new `send` after the terminal receipt.

In a Claude session, the native success response is an acknowledgement; a result with
`terminal_reason` `aborted_streaming` or `aborted_tools` confirms the
interruption, and that turn ends with `done` cause `clean`. One-shot `run` keeps its
existing native-error verdict. A Claude process
whose `system/init` does not list `interrupt_receipt_v1`, or before its first
`system/init`, rejects `interrupt` as `unsupported` without writing anything.

Interruption retains the process and conversation. Pi and Claude retain their
native queued messages through the interruption; hcn never cancels, resends or
reorders them. Cancellation is best effort: it cannot undo completed
actions or guarantee that every running tool or child process stops. hcn adds no
queue clearing, message promotion or cancellation timeout.

To stop one background job (the `background` events above), send
`{"op":"stop-background","id":"stop-1","job":"<background event id>"}`.
The job id is the `id` those events carry (claude's own `task_id`). hcn emits:

```jsonl
{"kind":"background-stop","id":"stop-1","state":"requested"}
{"kind":"background-stop","id":"stop-1","state":"sent"}
```

Exactly one terminal receipt follows `requested`: `sent` when the harness
accepted the stop request, or `rejected` with reason `native-rejected` (the
harness refused it), `closed` (the session was already closing) or
`unsupported` (every harness besides Claude - nothing is written natively
and the session stays usable). An already closed session, an unsupported
harness or a failed write is rejected immediately, with reason `closed`,
`unsupported` or `write-failed` (the harness's stdin pipe broke; the session
ends through the usual close path); an immediate refusal has no `requested`
phase. The receipt says only that the request went through: it never claims
the job ended. The job's own end arrives independently as a `background`
event - inside the turn that runs it, or as a bare between-turn line
(claude reports a stopped job with `stopped`), so
watch the stream - not the receipt - for the outcome. A malformed command
(a missing or empty `id` or `job`) is an `error` event like any other
malformed command, and the session continues.

### Session native approvals

`hcn session claude --json --native-approvals` arms Claude's native
permission channel: the spawn adds `--permission-prompt-tool stdio`, and each
permission-gated tool call arrives as a `can_use_tool` control request that
hcn forwards to the session host instead of answering itself.

`hcn session pi --json --native-approvals` arms pi's extension UI channel
(issue #469). The spawn argv is unchanged - pi's extension UI is always on in
RPC mode - and only `select` and `input` dialogs are forwarded. `confirm`
and `editor` are emitted the same way and stay ignored, as do the
fire-and-forget methods (`notify`, `setStatus`, `setWidget`, `setTitle`,
`set_editor_text`), which carry no request id to answer. One exception
(issue #470): an `editor` dialog whose title carries hcn's marker is
hcn's own structured question format - see
[The hcn structured question dialog](#the-hcn-structured-question-dialog).

Without the flag nothing changes. The flag refuses (exit 2) without `--json`
and on every session harness that declares no channel; `session.controls.approvals.supported`
and `hcn inspect <h> --capabilities`'s `sessionControls.approvals` report the
live and the potential support.

#### Question approvals

A question request is the same shape on every harness, so one host renders
one card for all of them (issue #470). The `questions` of an
`approval-request` carry, per question:

| field | meaning |
| --- | --- |
| `question` | the question text; it keys the `answers` and `notes` maps of a decision |
| `header` | an optional short label |
| `multiSelect` | more than one answer may be picked |
| `freeText` | the answer is text, not one of the `options` (then `options` is empty) |
| `allowOther` | the answer may be free text instead of, or (with `multiSelect`) besides, the offered labels |
| `allowNotes` | the decision may carry a note for this question |
| `options` | the offered labels, each a `label` and an optional `description` |

Which harness sets what:

- Claude's AskUserQuestion sets `allowOther: true` and `allowNotes: true`
  on every question it offers: Claude accepts any string as an answer (its
  "Other") and carries per-question annotations.
- pi's plain `select` dialog sets both to `false`: the answer is one of
  the offered options, exactly. pi's `input` dialog sets `freeText: true`
  (and both to `false`): the answer is any non-empty text.
- hcn's own structured question dialog (below) sets them per question.

A decision may carry notes, one per question, keyed by the question text:

```jsonl
{"v":1,"op":"approval","id":"<decision id>","requestId":"<offered>","choiceId":"answer","answers":{"<question text>":"label"},"notes":{"<question text>":"a note for that question"}}
```

`notes` rides the `answer` choice alone, and every note key must name a
question that allows notes and is answered in the same `answers` map - a
note on an unanswered question has nothing to annotate. An empty `notes`
map, and any other use, is `invalid-notes`.

The native reply each harness gets:

- Claude: `updatedInput.answers` holds the answers (an array joins with
  `", "`) and `updatedInput.annotations` holds the notes, one
  `{"notes":".."}` entry per question. A decision without notes produces
  the same reply as before, byte for byte.
- pi's structured question: the editor's value is the JSON of
  `{"answers":{..},"notes":{..}}` (no `notes` key when the decision carried
  none), holding the host's own values - no joining.
- pi's plain `select` and `input` dialogs: notes are refused
  (`invalid-notes`), because those questions allow none.

On Claude, each request becomes one `approval-request` event inside the
current turn:

```jsonl
{"kind":"approval-request","v":1,"requestId":"<native id>","sessionId":"..","turnId":"..","category":"tool","tool":"Write","details":"<native description, or the display name>","input":{...native tool input, unchanged...},"choices":[{"id":"allow","label":"Allow","scope":"once"},{"id":"suggestion-1","label":"Allow, and accept edits for this session","scope":"session","update":{...native suggestion, unchanged...}},{"id":"deny","label":"Deny","scope":"deny"}]}
```

- `category` is `tool` for an ordinary permission-gated tool call, `question`
  for AskUserQuestion, `plan` for ExitPlanMode. `input` is the native tool
  input unchanged; `details` is plain text.
- `tool` offers `allow`, one `suggestion-N` per native suggestion whose
  destination is `session` and whose type widens what the session allows
  (`setMode`, `addDirectories`, or `addRules` with `behavior: "allow"`;
  `removeRules`, `replaceRules` and `removeDirectories` are never a
  choice, whatever behavior they carry), then `deny`. A suggestion
  choice carries the native
  suggestion object unchanged as `update`, so a host can show exactly
  what it grants; its label names what it grants: setMode names the mode,
  addRules names the rules it adds - each rule as `Tool` or
  `Tool(ruleContent)`, joined with `", "` (for example `Allow, and always
  allow Bash(git status) for this session`). Suggestions with other
  destinations are not offered: hcn never writes the user's settings
  files. At most 32 requests wait at once (the same cap the Codex run
  lane enforces): a request beyond the cap is denied natively with a
  message and surfaces as an `error` event.
- `question` carries the normalized `questions` and the choices `answer`
  and `decline`; the question shape is the shared one in
  [Question approvals](#question-approvals).
- `plan` carries the plan text and the choices `approve` and `deny`.

The host answers on stdin, one line per decision:

```jsonl
{"v":1,"op":"approval","id":"<decision id>","requestId":"<offered>","choiceId":"<offered choice id>","message":"optional, deny-scope choices only","answers":{"<question text>":"label" | ["label",".."]}}
```

- `allow`, `approve` and `answer` reply `behavior: "allow"` with
  `updatedInput` = the native input (`answer` amends it with `answers`; an
  array joins with `", "`; free text matching no label is allowed - it is
  Claude's "Other"). A `suggestion-N` reply additionally carries
  `updatedPermissions` with that suggestion. `deny` and `decline` reply
  `behavior: "deny"` with `message` (defaults: `The user denied this action.`
  / `The user declined to answer.`); the message reaches the model as the
  tool result.
- `answers` is required for `answer` and refused elsewhere; `message` is
  refused on allow-scope choices (its own reason, `invalid-message`, so the
  host reads which field to fix). `notes` rides `answer` alone (its own
  reason, `invalid-notes`) - see
  [Question approvals](#question-approvals).

Each decision gets exactly one `approval-disposition` event
`{v:1, id, requestId, status}` - `sent`, or `rejected` with a reason:
`unknown-request` (never offered, or cleared), `already-answered`,
`unknown-choice`, `invalid-answers`, `invalid-notes`, `invalid-message`,
`closed`, `write-failed`. A decision is
consumed before its write and never retried; a structurally malformed
decision line is an `error` event like other malformed commands. A request
the harness cancels (`control_cancel_request`, for example after an
interrupt), one still waiting when its turn ends, one still waiting when
the process exits, and one stranded by the stdin pipe breaking each emit
`approval-cleared`
`{v:1, requestId, reason}` with reason `native-resolved`, `turn-ended`,
`process-ended` or `channel-failed`, and lose their answer right
(`unknown-request`). An answered request id is remembered (bounded: past
4096 ids the oldest is forgotten and reads `unknown-request`), so
re-answers keep rejecting `already-answered`; a cleared request is
forgotten at once. While any
request waits, the session's `--stall` clock pauses for that turn - a human
is deciding, so quiet is not inactivity. `--stall 0` still disables it
entirely.

Claude resolves deny rules, hooks and the managed policy before it asks the
host; hcn adds no rule of its own. The pending map is per process: nothing
persists across processes, and the caller owns durable choice records.

#### Pi extension dialogs

A pi `select` or `input` dialog becomes one `approval-request` event:

```jsonl
{"kind":"approval-request","v":1,"requestId":"<native id>","sessionId":"..","turnId":"..","category":"question","tool":"select","details":"<the dialog title>","input":{...the native extension_ui_request, unchanged...},"questions":[{"question":"<the dialog title>","multiSelect":false,"allowOther":false,"allowNotes":false,"options":[{"label":"1. A"}]}],"choices":[{"id":"answer","label":"Answer","scope":"once"},{"id":"decline","label":"Decline to answer","scope":"deny"}]}
```

```jsonl
{"kind":"approval-request","v":1,"requestId":"<native id>","sessionId":"..","turnId":"..","category":"question","tool":"input","details":"<the dialog title>","input":{...the native extension_ui_request, unchanged...},"questions":[{"question":"<the dialog title>","multiSelect":false,"freeText":true,"allowOther":false,"allowNotes":false,"placeholder":"<native placeholder, when sent>","options":[]}],"choices":[{"id":"answer","label":"Answer","scope":"once"},{"id":"decline","label":"Decline to answer","scope":"deny"}]}
```

- `category` is `question` and `tool` is `select` or `input` - the native
  dialog method.
  Pi's dialog names no tool, so the method is the whole of what the native
  request says. `details` is the dialog title and `input` is the native
  request record unchanged.
- The host answers with the `answer` choice and exactly one answer, keyed by
  the dialog title: `answers` must hold one entry, a string or an array of
  exactly one string. For `select` the value must be one of the offered
  option strings, exactly. For `input` (`freeText: true`, empty `options`)
  any non-empty text is the answer. A value that was not offered, a second answer, an array of two
  and an unknown key are all `invalid-answers`; a `message` on an answer is
  `invalid-message`. The native reply is
  `{"type":"extension_ui_response","id":..,"value":"<the option>"}`.
- The `decline` choice cancels the dialog: `answers` on it is
  `invalid-answers` and a `message` is `invalid-message`, because pi's
  cancel reply carries no message. The native reply is
  `{"type":"extension_ui_response","id":..,"cancelled":true}`.

A pi request is NOT cleared at turn end: pi resolves the dialog itself, so a
dialog raised in a turn stays answerable after that turn ends (answering it
afterwards still returns `sent` and writes the reply). It may also arrive
between turns, with no turn open - such an event carries no `turnId`, and it
arrives on the turns iterable as a bare line rather than inside a turn. A
dialog that carries a native `timeout` is cleared `native-resolved` when the
timeout expires (pi resolves it itself, and hcn stops waiting for it); the
answer right is gone then, and a later decision is `unknown-request`.

Pi announces no withdrawal. A dialog pi cancels on its own - an abort
inside pi, for example after an interrupt - leaves hcn's request waiting: an
answer to it is written and pi drops it, so `sent` means the reply was
written, not that pi received it. A request still waiting when the process
exits is cleared `process-ended` like any other.

The cap is the same as Claude's: at most 32 dialogs wait at once. A dialog
beyond the cap is cancelled natively at once
(`{"type":"extension_ui_response","id":..,"cancelled":true}`) and surfaces as
an `error` event naming it; no `approval-request` is emitted for it.

#### The hcn structured question dialog

pi's own dialogs cannot ask more than one question at a time, and none of
them carries notes. hcn therefore defines one marked dialog an extension
can opt into (issue #470): the extension raises one `editor` dialog whose
title starts with the exact marker `[hcn-question] ` (the marker plus one
space) and whose prefill is the question JSON.

```json
{"v":1,"questions":[{"question":"Pick toppings","header":"Pizza","options":[{"label":"Cheese","description":"optional"}],"multiSelect":true,"allowOther":true,"allowNotes":true}]}
```

- `v` is the format version; hcn accepts `1`.
- `questions` holds 1 to 16 questions. Each carries `question` (non-empty
  and unique within the request), an optional `header`, an optional
  `options` array of 0 to 32 entries (each a non-empty `label`, unique
  within its question, with an optional `description`), and the optional
  booleans `multiSelect`, `allowOther` and `allowNotes` (an absent
  boolean is false). Unknown keys are ignored.
- A question with no options must set `allowOther: true`; it is then a
  free-text question (`freeText: true`).

The marked dialog arrives as one `approval-request` event like any other
question: `category` is `question`, `tool` is `editor`, `details` is the
title without the marker, `input` is the native record unchanged, and
`questions` carry the prefill's questions.

Answering it: `answers` holds one entry per answered question, keyed by
the question text - at least one, and at most one per question. A value
is a string, or an array of non-empty strings (more than one only when
the question is a multi-select; an array of one answers any question).
Each value must be one of the question's offered labels, unless the
question sets `allowOther` - then any non-empty text is accepted, alone
or beside the labels. `notes` works as in
[Question approvals](#question-approvals). The native reply is the
editor's value: the JSON string of
`{"answers":{"<question>":"label" | ["label",".."]},"notes":{"<question>":"note"}}`,
with `notes` omitted when the decision carried none, holding the host's
own values (no joining):

```jsonl
{"type":"extension_ui_response","id":"<native id>","value":"{\"answers\":{\"Pick toppings\":[\"Cheese\",\"Olives\"]},\"notes\":{\"Pick toppings\":\"no onions\"}}"}
```

`decline` cancels the dialog
(`{"type":"extension_ui_response","id":..,"cancelled":true}`), and
`answers`, `notes` or `message` on it are refused.

An invalid prefill - not JSON, the wrong version, a question count or an
option count out of bounds, an empty or duplicate question text, an empty
or duplicate option label, a question with no options that does not allow
other text, or a boolean that is not a boolean - is not forwarded and
nothing is written: the runner emits one `error` event naming the dialog
and saying the hcn-question prefill was invalid, so the host sees why
nothing arrived. An unmarked `editor` dialog stays ignored, exactly as
before.

### Mid-session model and effort

Claude and Pi sessions accept `{"op":"settings","id":..,"model":..,"effort":..}`
(at least one of `model`, `effort`) on stdin. Values validate exactly as
the spawn flags do - the same model resolution and the effort ladder of
the resulting model (the op's own model, else the model the session runs
when the op takes the wire: the last one a settings op applied, else the
spawn model; an op queued behind another validates at its own dispatch).
Invalid values reject without a native write.

Native rendering: Claude writes a `set_model` control request (when
`model` is given), then `apply_flag_settings {settings:{effortLevel}}`
(when `effort` is given). Pi first reads the session's own catalog
(`get_available_models`) and resolves the model selector with a port of
pi 1.4.0's own `--model` resolver (`resolveCliModel`) over that catalog,
so a settings op selects from the session's available models the way
the spawn flags select from all registered ones (the available catalog
holds only providers with configured auth, so a selector that exists
only on an unauthenticated provider resolves by fuzzy match, not to
that provider's id):

- The session's `--provider` constrains the catalog to that provider
  (absent or unknown: `invalid-model`), and ids, provider names and
  display names compare case-insensitively.
- Reference precedence first: an id that equals the whole selector, and
  `provider/rest` splitting where the prefix names a catalog provider.
  The two combine the way pi combines them - a selector that is a
  literal gateway id (`openrouter`'s `moonshotai/kimi-k2.6`) resolves as
  that id, but when the same selector also splits (`moonshotai` naming
  the Moonshot provider whose catalog carries `kimi-k2.6`), the named
  provider wins, because over the available catalog every provider is
  usable. A selector ambiguous across providers (the same bare id on
  two providers, no split to name one) rejects `invalid-model`.
- Then fuzzy matching: a selector contained in an id or a display name
  resolves, preferring alias ids over dated ones (`claude-sonnet-4-5`
  over `claude-sonnet-4-5-20250929`) and then the greatest id; a best
  match whose id spans providers rejects `invalid-model`.
- A trailing `:level` (a pi thinking level) splits off the way pi's
  `--model` does: the model half resolves as above and the level applies
  as the op's effort when the op named none (an explicit `effort` wins,
  as pi's `--thinking` beats the suffix). An invalid suffix stays part
  of the id and rejects.
- No match at all rejects `invalid-model`; pi's fallback to a custom
  model id is not part of this surface.

Pi then writes `set_model` and `set_thinking_level`, and finally reads
`get_state` so the receipt reports what the session actually runs. Each
well-formed op gets exactly one `settings` event:

```jsonl
{"kind":"settings","id":"set-1","state":"applied","model":"claude-haiku-5-5","effort":"low"}
```

`applied` follows every native response succeeding. What `model` and
`effort` report differs by harness, because the harnesses differ: on Pi
both fields come from the final `get_state` readback - the effective
model as `provider/id` and the effective thinking level (pi clamps
silently, so a `max` a non-reasoning model cannot run reports what it
runs). On Claude there is no native readback: `model` is the id
Claude's `set_model` response confirmed (else the requested id) and
`effort` is the requested word. `rejected` carries a reason:
`invalid-model`, `invalid-effort`, `unsupported` (the harness has no
native path - every session harness besides Claude and Pi),
`native-rejected` (any native failure), `closed`, `write-failed` - and a
partial application reports the part that applied in `model`/`effort`
on every terminal receipt, those reasons included (a model confirmed
before the pipe broke or the process died still reports the model). A
failed or partial Pi state readback after successful writes still
settles `applied` - with only the values the readback confirmed in
`model`/`effort` and an `unconfirmed` list (`["model"]`, `["effort"]`
or both) naming the fields it wrote but could not read back, never the
requested value - and the
diagnostic leaves immediately as an `error` event on the control
output directly after its own receipt, never held for the next turn. The change
takes effect from the next model request; a busy turn is not
interrupted. The effective model is observable in `usage`
events (see [Events](#events)): Claude's turn-scoped event carries the
distinct models the turn's main-loop assistant messages attested
(`models`) whenever at least one was, and singles one out (`model`) only
when exactly one was, and each of Pi's message-scoped events carries its
own message's model.

## Inspection

```bash
hcn ls
hcn inspect claude
hcn inspect claude --argv --prompt "hi" --effort high
hcn inspect claude --capabilities
hcn inspect pi --capabilities --mode headless-session --model zai/glm-5.2
hcn check
hcn check --json
```

`--capabilities` prints the capability record (`vision`, `images`,
`streaming`, `session`, `source`, `confidence`) as one JSON line for the
given `--mode` (`headless-turn` | `headless-session` | `interactive`;
default `headless-turn`) and `--model` (absent = the harness default model;
a model outside the vocabulary degrades to `source: "unknown"`). It is
mutually exclusive with `--argv` and `--runtime`.

`hcn inspect claude --context --model opus --prompt-file request.txt --json`
reports a native estimate of the full staged request, including native history
when `--resume ID` is given. The result includes the resolved executable,
version, observed model, used tokens, and supported input limit. Callers own
their extra reserve and dispatch policy. The probe forks resumed sessions with
persistence disabled and stages the prompt with `shouldQuery:false`; it never
asks the assistant to execute it. Native startup hooks can still run. The
Claude headless-turn adapter supports this operation, including fresh
`--isolation tool-free` requests. It validates the native operation independently
of version metadata. Other adapters report unavailable.
Persistent-process accounting is not established by this command. It refuses
native passthrough and other inspection modes, bounds serialized prompts to
8 MiB, and defaults to a 30-second deadline followed by bounded process cleanup.
A positive `--timeout` or configured timeout changes that deadline; zero keeps
the bounded default. Interruption aborts and cleans up before exiting 1.
Invalid requests exit 2 with the standard failure/done pair under `--json`.
An ordinary inspection returns one version-1 JSON object. `accounting.status`
is `available` or `unavailable`; an available result carries
`method: "native-context-estimate"`, `model`, `totalTokens`,
`contextWindowTokens`, and `inputLimitTokens`. The input limit is the smaller
of the native window and its enabled automatic-compaction threshold.
Unavailable reasons distinguish unsupported adapters,
auth or limit failures, native exits, transport bounds/errors, invalid native
protocol, timeout, cancellation, and cleanup failure. Neither an unavailable
result nor a total window alone is permission to dispatch. Usage remains
provisional until output and cleanup settle. Query activity, unknown frame
categories, malformed usage, or incomplete output invalidate the count.
Known startup hooks, command lifecycle, nonblocking rate notices, and successful
zero-turn results are permitted, including nonzero aggregate usage.
`transport` with `executable.path: null` means the executable could not be
resolved; `resume.reason` supplies that safe explanation. Otherwise transport
denotes a failure to open or use the process channel.

Descriptor inspection separately exposes `nativeContextManagement`. Codex,
Muse and Cursor CLI declare `{ kind: "auto-compaction", modes: ["headless-turn"] }`,
Antigravity CLI declares the same kind for `["headless-session"]`, and Pi
declares it for both headless modes. Claude declares
`{ kind: "native-session-auto-compaction", modes: ["headless-turn"] }`.
Only the mode a live probe observed is claimed, so a null or a missing mode is
unknown support, never a denial. This covers native session growth; callers
must still prepare imported history.
Fresh mandatory content can exceed the native request limit, and compaction
does not promise lossless recall.
These declarations describe native handling, not a count or a
successful budget check. Callers decide whether to delegate context management
after verifying the selected executable and mode. Codex and Muse preflight accounting
continue to return `unsupported-adapter`. A declaration is a curated descriptor
fact; it does not detect whether native compaction is currently enabled.

`hcn inspect <harness> --runtime --prompt "validation"` reports version-1
JSON containing redacted argv, the resolved executable path and version,
the adapter's verified version, and native-resume compatibility. This runs
only a version probe. The argv is a diagnostic preview, not a command to
execute. Every harness uses invocation-based resume admission, including
supported persistent sessions. A resolved executable and a supported invocation
are required; missing or different version metadata does not reject them.
The native operation can still fail on changed flags, protocol, or session state.
No admission result proves session existence or
recall. Pass the same working folder and options as the intended turn.

`--argv` and `--runtime` accept only `headless-turn` (the default) and
`headless-session`. An unsupported mode exits 2 before hcn plans a turn.

For persistent startup use `--argv --mode headless-session`. It needs no
prompt. Use `--resume <id>` to preview a resume or `--session-id <id>` to
preview a fresh session. The preview uses a fixed placeholder UUID if you
omit both. It does not check the session store. The preview accepts model,
effort, provider, cwd, the question mode and the session permission
controls below where supported. The question mode renders nothing in argv. With no
memory option and no `memory` key in either config file, both session previews,
`--argv` and `--runtime`, leave Cursor and Antigravity on their native memory
defaults and report the difference on stderr. An explicit `--memory` or
`--no-memory`, or a config `memory` value, makes both previews and the session
launch refuse with option `memory` before anything spawns, as Muse refuses an
explicit value (issue #604).

Claude and Pi session previews also accept `--system-prompt`, `--append-system-prompt`,
`--no-skills`, `--no-extensions` and their supported native arguments after `--`. Pi also accepts `--no-instruction-files`. Codex session previews accept `--system-prompt` and `--closed`. These extra options apply
only to plain `--argv`. Every session argv preview accepts `--timeout`, as every
session launch does, and validates it in whole seconds (0 disables it); the
session runtime inspection refuses it. When a session's launch refuses
`--system-prompt`, `--append-system-prompt`, `--no-skills`, `--no-extensions`,
`--no-instruction-files` or a native tail, its argv preview refuses with the
launch's own `issue`, `option` and `facet`, for example `unsupported-option`,
option `discovery`, facet `skills` for `--no-skills` on Cursor. The session
runtime inspection refuses `--timeout` and those five options with
`unsupported-option` and the option's name (`timeout`, `systemPrompt`,
`appendSystemPrompt`, or `discovery` with facet `skills`, `extensions` or
`instructionFiles`), and a native tail with `unsupported-passthrough`, which
carries no `option` field. Fourteen more options (sixteen spellings) name themselves in both
session previews (issue #607). `--sandbox`, `--write`, `--no-write`, `--shell`,
`--no-shell`, `--isolation`, `--resume-last`, `--env` and
`--native-settings-fingerprint` refuse with `invalid-option-value` and option
`sandbox`, `write`, `shell`, `isolation`, `resumeLast`, `env` or
`nativeSettingsFingerprint`, as every session launch refuses them. `--skills`,
`--agent`, `--native-approvals`, `--max-steps`, `--extension`, `--stall` and
`--prompt-file`, which a launch may take but no preview renders, refuse with
`unsupported-option` and option `skills`, `agent`, `nativeApprovals`,
`maxSteps`, `extensions`, `stall` or `promptFile`. In plain session previews, the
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
with `nativeApproval` preflight evidence. Options with their own
refusal, such as `--closed` or `--setting-sources`, keep its fields. hcn
owns the timer, so the timeout never appears in the native argv. `--closed`
belongs to the session argv preview alone: the `--capabilities`, `--context`
and `--models` inspections, a turn preview and a turn's `--runtime` refuse it
with exit 2 and option `closed`. `--native-settings` and `hcn transcript` also
exit 2 on `--closed`, but in their own response shapes, which carry no `option`
field: native settings answers `invalid-request`, transcript a refused result.
Session `--runtime` requires an explicit `--resume <id>`.
Neither session preview accepts `--env`.

### Session permission controls

Claude and Pi sessions accept explicit `--tools`, `--exclude-tools`,
`--no-tools`, `--autonomy` / `--no-autonomy`, and `--access read|write`
through the same native renderers as `hcn run`. A setting is a spawn property:
it applies to every turn of that process. Repeat it when starting a new
process with `--resume`; hcn does not store permission settings across processes.
Bare sessions retain native tool and autonomy defaults.

```sh
hcn session claude --json --tools read,write,edit,shell --no-autonomy
hcn session pi --json --tools read,write,edit,shell --no-autonomy
hcn inspect pi --argv --mode headless-session --tools read --no-autonomy
hcn inspect claude --argv --mode headless-session --access read --resume <uuid>
```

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
with the same options to preview the launch.

For a text-only Codex session, use `--closed`. Codex 0.177.3 then sent the
model no tools (callable or deferred), MCP servers, skills, hooks, plugins,
apps, instruction files or memory; approvals were `never` and the sandbox
read-only. A `$name` skill mention was not expanded. Evidence:
`.evidence/codex-closed-session/verification.md`.

```sh
CODEX_HOME=/path/to/dedicated-codex-home \
  hcn session codex --json --closed --system-prompt 'Text' --model gpt-6.2-sol
```

The closed launch needs things no switch provides:

- `CODEX_HOME` names a dedicated directory, signed in once with
  `CODEX_HOME=<dir> codex login`. It is not `~/.codex`, and it holds no
  `AGENTS.md`, `AGENTS.override.md`, `config.toml` or `hooks.json`. Codex loads
  the home `AGENTS.md` with no switch, and `config.toml` and `hooks.json` add
  MCP servers and hooks by name. Otherwise the launch refuses with exit 2.
- The host holds no system or managed Codex settings: none of
  `/etc/codex/config.toml`, `/etc/codex/requirements.toml`, the legacy
  `/etc/codex/managed_config.toml`, or a `com.openai.codex` managed
  preferences file (`/Library/Managed Preferences/com.openai.codex.plist`,
  or the same file under `/Library/Managed Preferences/<user>/`), and macOS
  forces neither `config_toml_base64` nor `requirements_toml_base64` for
  `com.openai.codex`. hcn asks that the way Codex does, with Core
  Foundation's `CFPreferencesAppValueIsForced`, which answers for every
  forced source, a profile forcing them through the global domain included.
  Codex loads these whatever `CODEX_HOME` and the working directory say, and
  they can add MCP servers, hooks or an instructions file that no closed
  switch removes. While one exists or is forced, or a check fails for any
  reason but absence, the preview and the launch refuse with exit 2 naming
  option `closed` and the path or key, before any Codex process runs. hcn
  checks only whether each path exists and whether each key is forced; it
  never reads a file or a preference value. A cloud config bundle that an enterprise workspace pushes to the
  signed-in account is not on the host, and this check cannot see it: sign
  the dedicated home in with an account that has no workspace-managed
  configuration.
- `HOME` points at an empty directory under hcn's state directory
  (`<state>/closed-session/codex/home`): Codex expands `$name` mentions of
  skills under `$HOME/.agents/skills` even with the skill list off.
- The working directory is another empty directory there
  (`<state>/closed-session/codex/work`): Codex discovers and expands a
  project's `.agents/skills` from its cwd up to the nearest `.git`, with no
  switch to turn that off. `-c project_root_markers=[]` makes the empty cwd
  its own root, so a state directory inside a checkout reaches none of the
  checkout's skills. `--cwd` refuses beside `--closed`. Both directories must be empty at
  launch; an entry left in either refuses with exit 2. hcn's closed
  directory (`<state>/closed-session/codex`) must not overlap the dedicated
  home in either direction, the state directory itself must not lie inside
  the home (a link that carries the closed directory out of it does not
  help, because the command ledger stays in the state directory), and the
  dedicated home's `sessions` store must not link into `~/.codex`. The
  overlap checks also compare filesystem identity (device and inode): the
  home must not appear among the closed directory's or the state
  directory's existing ancestors, nor the closed directory among the
  home's, so a case-alias spelling that Node's `realpathSync` keeps as
  typed still refuses (issues #581, #584).
- The tools come from the model catalog (`tool_mode`, `multi_agent_version`),
  not from feature switches. hcn writes a closed copy of
  `codex debug models --bundled` to `<state>/closed-session/codex/catalog.json`
  on every launch and passes it as `model_catalog_json`, which replaces the
  remote catalog. hcn writes nothing into the dedicated home - not even the
  command ledger: a closed launch appends its ledger start line only after
  the closed checks pass, and one that refuses them writes no ledger line
  at all (issue #581).

`--closed` sets memory off, whatever hcn's config files say, and refuses
`--memory`, `--cwd`, the permission options, `--skills` (an empty `--skills=`
included), `--native-approvals` and a native tail. A closed session always
starts a fresh thread: `--resume`, `--resume-last`, and a `--session-id` that
names a thread in the dedicated home's active session store
(`CODEX_HOME/sessions`, the store a resume reads) each refuse with exit 2
naming option `closed`, at launch and (for the two resume flags) in the
preview. Codex replays a resumed thread's record over the launch's switches:
its tools, its instructions and developer context, compacted history and
recorded world state included (verified with Codex 0.177.3), and no switch
removes them. A caller that keeps a conversation going across closed
sessions sends the earlier exchanges itself. Any other `--session-id` starts
a fresh thread: the id is the caller's handle for the session, and Codex
mints the thread's own id, which the `identity` event reports. `--system-prompt` replaces Codex's
built-in instructions; without it the session keeps them. Preview with
`hcn inspect codex --argv --mode headless-session --closed`; its `cwd:` and
`env:` lines show the directories. Its `catalog:` line is one JSON object,
in a fixed key order, holding the fields the closed catalog copy overrides on
every model entry. The argv carries only the copy's path, so pin this line to
notice a change in what the copy overrides. Each stderr diagnostic is one
line: a line break inside a value, such as a system prompt, prints as `\n`
(`\r` for a carriage return), while the argv on stdout keeps it verbatim.

The catalog line reads:

```text
catalog: {"tool_mode":"direct","multi_agent_version":"disabled","experimental_supported_tools":[],"apply_patch_tool_type":null,"supports_search_tool":false}
```

The read-only sandbox does not confine the network, and the dedicated home
still records Codex's own session state.

Claude uses the existing `--allowedTools` grant and `--disallowedTools`
complement of the descriptor's known built-ins. New native tools outside that
inventory can remain available: Claude 2.1.316 exposed `SendToProject` and
`SendToProjectContext` during the session probe. This rendering does not promise
a closed inventory on a newer native version. Pi uses `--tools`. Canonical names and configured
`toolMap` entries work as on an explicit resumed run. Session permission
settings do not inherit the run defaults profile or configured tool grants.
These options control native tools and permissions, with the limits described
above; they do not establish OS or network confinement. `--no-autonomy` adds no
native flag, so it does not override a native permission mode saved in settings.

Unsupported combinations refuse before spawn with exit 2 and, under `--json`,
a `failure` / `closed` pair. Pi refuses `--autonomy` because it has no native
switch. Claude refuses `--no-tools`, as on run, because its descriptor has no
tools-discovery switch; use `--access read` for the closed read inventory.
Other session harnesses refuse these permission options. `--tools` and
`--exclude-tools` are mutually exclusive, as are `--access` and either tool
list. `--write` / `--no-write`, `--shell` / `--no-shell`, `--sandbox`, and
`--isolation` remain unavailable on sessions.

## Saved native transcripts

Inspect and export retained messages and tool results without resuming a model:

```sh
hcn inspect pi --transcript
hcn transcript read pi --file /path/to/native.jsonl > transcript.jsonl
hcn transcript ls --limit 20
```

`hcn transcript ls` lists the saved native sessions of every harness for one
workspace, newest first, computed from the native stores on each call.

Pi v3 supports full reads, batches, and caller-held bookmarks. Codex 0.147.0
legacy and paginated rollouts support full reads, ID lookup, batches, and
bookmarks, including verified inherited ranges. Compressed sources are
unsupported. Claude main-file history and Muse schema-1 session logs support
ID/file reads, batches and bookmarks through a passive filesystem clone on
supported macOS/Linux filesystems. Cursor chat stores and Antigravity step logs
use the same clone (Cursor's are the historical CLI chats; the Cursor SDK's own
conversation store is not covered). A Cursor chat refuses while a turn is still writing it and
reads normally once the turn ends. See [native transcripts](docs/transcripts.md)
for the listing contract, capability checks, failure handling, custom Pi
conditions, and consumer rules.

## Native terminal resume

This operation resumes an exact native session with inherited terminal I/O.
The caller supplies a separate writable pipe with `--control-fd <fd>` (fd 3 or
higher), a UUID v4 `--launch-id`, `--interface`, `--resume`, and absolute `--cwd`.
`--env KEY=VALUE` uses the existing environment rules, including removal by empty
value. Optional `--startup-prompt <text>` starts one native turn on resume.
The text must be nonempty, valid UTF-8, at most 8,192 bytes and contain no NUL.
It is passed once as prompt data, including leading hyphens and newlines. Duplicate
startup options or invalid text refuse before spawn. Omitting it keeps idle resume.
No model switch, fork, fresh fallback, or native argv is accepted. The control
pipe never includes prompt text or claims prompt receipt or model adherence.

Each control line carries `v: 1`, `operation: "interactive"`, and `launchId`:

- `ready`: preflight passed. No process creation is proved yet.
- `refused`: `evidence: "spawn-not-attempted"` and a reason from
  `unsupported-interface`, `resume-unavailable`, `cwd-refused`, `invalid-request`,
  `executable-unavailable`, or `spawn-rejected`. Only this evidence proves no child.
- `started`: the exact `sessionId`, `cwd`, `interface`, and native `owner`
  (`pid`, kernel `startedAt`, `executable`). This proves creation, not history loading.
- `closed`: native `exitCode` (null for signal exit) and `cleanupComplete`.

A lost or truncated control stream is uncertain. Exit code 2 alone is not
no-child evidence because a native process can also exit with that code.
HCN supervises only its own child; the caller owns reconnect reservations and
the later proof that the native session attached.

The current implementation supports the Codex native executable on macOS/Linux,
checking an exact saved UUID and folder. Wrapper launchers, Claude, Pi, Muse,
and Codex desktop currently return unavailable. They require separate native
launch validation. This operation does not yet establish full consumer handoff
acceptance. Run `hcn interactive --help` for the command contract.

## Native approvals during one response

`hcn run codex --json --native-approvals --resume ID --cwd ABSOLUTE --native-settings-fingerprint HASH --prompt TEXT` resumes one response through Codex app-server. Obtain `HASH` from passive native settings inspection below. HCN verifies the saved source again, restores its supported settings, and compares the effective settings before sending the prompt. This is an opt-in alternative to ordinary `exec resume`.

(Claude sessions have their own approvals lane -
[Session native approvals](#session-native-approvals) - which forwards the
requests instead of gating a one-shot response.)

The current lane preserves recorded read-only filesystem, restricted network, user reviewer, and `on-request` or `never` approval policy. Unsupported settings refuse before a prompt. Fresh sessions, native passthrough, explicit `--memory` or `--no-memory`, and competing model, effort, provider or permission options are refused. Memory overrides remain available on ordinary resume; this lane accepts only its verified native settings. Use `--prompt-file PATH` for a file-backed prompt; stdin is reserved for decisions, so `--prompt-file -` is refused.

After the native resume response confirms the exact session and effective settings,
HCN reports an `identity` event with `authority: "harness-minted"` before submitting
the prompt. This confirms the resumed native identity; it does not mean a new
session was created or that the response completed.

The same stream reports native command and file completions as lossless `tool-result`
observations, with `tool.callId` linking starts to results. Thread token updates report
`usage` with `scope: "session"` from `tokenUsage.total`, including thread-only updates
without a turn ID. Session updates can precede identity confirmation; they attest
neither effective settings nor turn completion. These observations grant no approval
and do not change turn verdicts.

The JSON stream adds three version-1 events:

- `approval-request`: opaque `requestId`, exact `sessionId` and native `turnId`, `category`, complete plain-text `details`, and `choices` with `id`, `label`, `scope`.
- `approval-disposition`: decision `id`, `requestId`, `status` (`sent` or `rejected`), and a rejection `reason` when applicable. Malformed IDs are null.
- `approval-cleared`: `requestId` and `reason` (`native-resolved`, `turn-ended`, `process-ended`, `channel-failed`). Clearing says that the request stopped waiting; it does not prove tool success.

Send one UTF-8 NDJSON line on the same live process's stdin:

```json
{"v":1,"op":"approval","id":"<new decision UUID>","requestId":"<offered request UUID>","choiceId":"<offered choice ID>"}
```

Choices alone define authority. Supported command choices include once, native session, deny, cancel, and an explicitly offered persistent command-prefix rule. File choices show the complete patch; their session grant covers future changes to those same files. Permission requests support exact absolute-path entries and an explicit network toggle, with response or session duration and an empty denial. Native decision payloads remain private. Symbolic/glob/legacy permission scopes, grouped network command requests, non-local environments and file `grantRoot` currently terminate as unsupported. Native model questions and MCP elicitation are also unsupported by this responder.

A repeated decision ID with identical content returns its recorded disposition without another native write. Conflicting content is rejected. A decision is consumed before its write, so uncertain delivery is never retried. A cleared request loses its answer right. Native request IDs cannot be reused within the process because a late clear could otherwise affect a different action. HCN stores no approval state across processes; the caller owns durable choice and write-intent records.

Bounds: 4 KiB per decision including newline, 64 KiB UTF-8 details, 16 choices, 32 pending requests or buffered pre-ack records, and 4096 request identities and recorded decisions during one process. Invalid UTF-8, framing overflow or an unsupported request ends the channel and cleans up the child. Details are never truncated into an approvable action.

Human approval waits pause inactivity detection. An explicit `--timeout` still runs. Initialize, resume and turn acknowledgement each have a 30-second protocol deadline. Closing decision stdin ends the response, including when no request is pending. HCN completes child cleanup before `done`. Existing HCN question blocks retain `awaiting-input`; native interruption reports `killed`.

Failures carry `nativeApproval` evidence: `phase` (`preflight`, `initialize`, `resume`, `turn-start`, `running`), `process` (`not-attempted`, `not-started`, `started`, `unknown`), `prompt` (`not-submitted`, `submission-unknown`, `acknowledged`), and `reason`. A prompt write without native acknowledgement is unknown delivery. Exit codes and elapsed time do not prove that a prompt was absent. This evidence never authorizes automatic replay.

## Native settings

### Passive native settings (`hcn inspect codex --native-settings`)

```bash
hcn inspect codex --native-settings --resume <native-session-id> --cwd <absolute-path> --json
```

This reads Codex's saved session without starting a native process. It returns the
latest supported turn or native settings update's exact model and effort, the
most recently recorded provider (initially the session header's provider),
and a SHA-256 source fingerprint. It does not resolve model aliases or apply
HCN profiles or browser preferences. A custom model selector can be inspected
even when ordinary `hcn run --model` does not accept it.

The result is one JSON object, with or without `--json`. `status: "available"`
exits 0; `status: "unavailable"` and a `reason` exit 2. Pi has its own source (below).
Other harnesses return `unsupported-harness`. The operation accepts only `--resume` (or `--session-id`), `--cwd`, and
`--json`; other inspection modes, turn options and native passthrough are refused.

The lookup requires one matching native session file, its matching header ID,
and matching saved folders. Symlinks, special files, incomplete or malformed
records, missing settings, and changed sources refuse. The scan is bounded at
16384 directory entries, 64 MiB per file and 1 MiB per line. An invalid latest
turn or settings update never falls back to earlier settings. Conversation text is never returned.

The `permissions` field reports recorded local-command limits separately from
model settings. The currently recognized native profile is read-only filesystem
access with restricted network access and an explicit `never` or `on-request`
approval policy. These values carry `status: "recorded"`. Missing, extended,
contradictory or unsupported permission metadata carries `status: "unavailable"`
and a permission-specific reason; model inspection can still succeed. An older
v1 producer may omit this field, which means unknown. The latest turn or
settings update supplies both facets; permission grants never fall back to an
earlier record. Named-profile provenance, network overrides and extra filesystem
policy are unavailable until their full restoration semantics are supported.

When recorded, `permissions.approvalsReviewer` identifies `user`, `automatic`, or
`unknown`. An omitted reviewer is also unknown. Codex retains its last explicit
reviewer when a later turn omits or nulls that field; inspection follows this
native rule without inheriting older permission grants. An unrecognized explicit
reviewer replaces older authority with unknown. A settings update without its
required reviewer also yields unknown. The fingerprint includes this facet.

Recorded permissions are observations, not a promise that headless resume can
preserve them. Codex 0.174.0 inherits saved approval policy and reviewer during
`exec resume` unless explicitly overridden (upstream #63515). A live probe
preserved `on-request` with reviewer `user`, while the saved effort changed from
`high` to `xhigh`. The model-settings restoration below is still needed.
See [the probe evidence](../.evidence/codex-followups/README.md).
Codex exec warns when a human reviewer is required and rejects requests that
need interactive approval. The verified settings flag restores model, effort
and provider only; it does not restore the recorded approval policy or native
permission profile. The native-approvals channel remains the supported way to
forward interactive decisions.

The fingerprint identifies this read, including file identity and metadata. Use
it to require the same source when resuming:

```bash
hcn run codex --resume <native-session-id> --cwd <absolute-path> --native-settings-fingerprint <fingerprint> --prompt "continue"
```

Planning and the runner each read the native source again. A matching read
renders the saved model, effort and recorded provider before the prompt. Competing
`--model`, `--effort`, `--provider`, native passthrough, fresh launch and other
harnesses refuse. `inspect --argv` and `inspect --runtime` support the same flag.
Ordinary resume without this flag still follows native settings behavior.

`native-settings-changed` means the fingerprint no longer matches;
`native-settings-unavailable` means the source cannot be read and verified.
Inspect the same native session again before retrying. A planning refusal exits
2; a refusal found at the final runner read uses the failure/done stream and
exits 1. Exit status alone does not prove whether a process started.

These operations grant no ownership or permissions. The fingerprint does not
capture provider configuration contents or freeze another process's writes.

Every available snapshot carries `continuation`: `native-approvals` for Codex
(the app-server channel above) and `resume` for Pi (an ordinary one-turn
resume). A caller picks the transport from this field, not from the harness
name.

### Pi native settings (`hcn inspect pi --native-settings`)

```bash
hcn inspect pi --native-settings --resume <session-id> --cwd <absolute-path> --json
```

This reads the Pi session file (source `pi-session-v1`) from the store Pi uses:
`PI_CODING_AGENT_SESSION_DIR`, else `<PI_CODING_AGENT_DIR or ~/.pi/agent>/sessions/<folder>`.
It applies Pi's own restoration rule (Pi 0.87.1 `session-manager.js`): the path
from the last entry through `parentId` links, the later of a `model_change` or
an assistant message for provider and model, and the last
`thinking_level_change` for effort (`off` when there is none). The header must
be the first parsed entry and match the ID and folder. Blank lines are skipped;
a malformed line, a settings entry without a valid provider and model, a cycle,
or an unknown thinking level refuses. Bounds match the Codex source. Pi records
no approval policy, so Pi snapshots have no `permissions` field.

```bash
hcn run pi --json --resume <session-id> --cwd <absolute-path> --native-settings-fingerprint <fingerprint> --prompt "continue"
```

A matching read spawns a flagless resume (`pi --session-id <id> -p --mode json`),
so Pi restores the settings itself. Beside the fingerprint only `--extension`,
`--env`, `--timeout`, `--questions`, and the prompt are accepted; model, effort,
provider, tools, skills, access, discovery, system prompts, and native
passthrough refuse before spawn.
Callers still own duplicate-session prevention, permissions, input delivery and
process cleanup. This is not completed consumer handoff support.

## Architecture

Three layers, one direction: `knowledge` (frozen descriptors - facts about
each CLI, stamped to `verifiedAgainst`) feeds `interpretation` (pure
functions - argv construction, validation, refusals, option resolution)
feeds `execution` (process lifecycle - the only impure layer, through an
injected `{ spawn, clock, signal }` adapter). The source is public and the
layers are real, but they are internal structure, not an install surface:
the `hcn` CLI is the only supported interface.

A harness that cannot express an option REFUSES rather than guessing -
refusals carry structured fields (`supportedBy`: which harnesses express
it, with native spellings; `hint`: the nearest alternative on your current
harness). A native flag typed before `--` is recognized and redirected to
its normalized spelling.

- Descriptors live in `src/knowledge/` (`claude-code.ts`, `codex.ts`, `pi.ts`, `muse.ts`, `cursor.ts`, `antigravity.ts`, `opencode.ts`), with shared types in `descriptor.ts`.
- Internally, `parseOverrides` (`src/knowledge/overrides.ts`) narrows or overrides a descriptor's facts. An override a harness cannot satisfy throws `OverrideRefusalError` instead of producing a broken argv. `limitMatchers`/`authMatchers` are serializable `{pattern, flags, code/kind}` objects so they can be overridden from JSON; bad patterns are refused at load with file and harness named. The CLI exposes no override input.
