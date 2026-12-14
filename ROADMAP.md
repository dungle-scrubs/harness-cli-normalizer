# Roadmap

Planned work for hcn. Each item must pass the scope test in `AGENTS.md`.

## New harnesses

- **Junie CLI** - qualify a pinned stable release, then add a descriptor and
  support in the interpretation and execution layers. Verify headless streaming,
  approvals, cancellation, usage, and resume behavior. Blocked on an authenticated
  qualification because no Junie account or API key is available. Public and
  unauthenticated probes confirm the CLI shape but not execution behavior. See the
  [candidate research](docs/research/2026-09-19-junie-pricing-and-harness-fit.md).

## Shipped harnesses

- **Grok Build CLI (grok) 2.0.15, partially verified** - ships as the eighth
  harness: a one-shot `hcn run grok` over `-p <PROMPT> --output-format
  streaming-messages-json --include-partial-messages` (Claude-shaped wire),
  and a persistent `hcn session grok --json` over ACP stdio (`grok agent
  --no-leader stdio`). The descriptor's anchor stays `0.0.0`: the live probes
  (2026-12-14, weekly-limited account) verified the non-inference surfaces -
  handshake, session/new, `session/set_config_option` with a bare string
  value (the guide's `value: {value: ...}` form is rejected -32602),
  session/resume and session/load of unknown ids (-32603, immediate),
  idle cancellation and the weekly-limit wall (JSON-RPC -32003 with
  `data.message`), the "Not signed in" wall, the agent argv grammar
  (options between `agent` and the mode word), and the URL-encoded
  sessions-store cwd slug (evidence: test/fixtures/grok-2.0.15). The
  account's weekly limit blocked every inference capture, so token
  streaming, tool calls, `session/request_permission`, per-turn usage,
  compaction and escalation still need live verification. So do successful
  resume without an echoed id, in-flight cancellation and model changes.
  The capture confirms only the reasoning effort change.
  `verifiedAgainst` becomes 2.0.15 only after
  `bun run smoke:seven` and `bun run smoke:questions` run green for grok,
  and their observedOn values are transcribed into the descriptor.

  The first slice's deliberate gaps: a session spawn takes no permission
  dimension, no tools/access/sandbox preset, no system prompt, no
  passthrough tail, and no skills selection - the grok agent grammar takes
  no flags after the mode word (`grok agent stdio --model x` is an
  unexpected-argument error), so every one of those refuses before spawn.
  hcn sends model and effort through `session/set_config_option` after
  opening the session. It cancels permission requests and answers any
  agent request it does not implement with JSON-RPC -32601. `--trust` is never rendered (it
  persists trust across processes). The sessions-store slug beyond 255
  encoded bytes uses grok's own slug-plus-hash fallback, which hcn does not
  model. Still open: per-turn token counts on the session lane (the ACP
  `usage_update` field `used` measures occupancy), interactive mode, transcript
  reading (a session is a directory of files), native approvals forwarding,
  context inspection, and the `session/load` replay path.

- **OpenCode CLI 1.19.6** - ships as a one-shot harness (verified on 1.19.6,
  2026-11-20, `test/fixtures/opencode-1.19.6`; the 1.19.5 captures stay
  beside it). `opencode run
  --format json` normalizes into hcn events: the harness-minted session id
  on the first line, one tool and its result per `tool_use` line, the whole
  text part as one message, the step's token counts and cost as a
  message-scoped usage observation, and a terminal failure from the `error`
  line. Model selection rides the native `--model provider/model`, and a
  session resumes with `-s`. The use is keyless free-tier inference on a
  fresh machine: the captures ran with empty XDG directories, no API key and
  no account (2026-11-10, recaptured 2026-11-20 on 1.19.6,
  `test/fixtures/opencode-1.19.6`). The free roster
  rotates, so hcn curates no model list and the model vocabulary stays
  extensible.

  The first slice is the one-shot turn. There is no persistent session mode,
  no transcript reading (1.19.6 files its sessions in a SQLite store), no
  context inspection, no compaction claim, no tool selection and no access
  preset: those options refuse before spawn. `run` auto-rejects permission
  requests, so autonomy renders the native `--dangerously-skip-permissions`
  flag.

  `run` takes a variadic positional message and joins trailing text into
  it, so a passthrough tail refuses before spawn instead of silently
  rewriting the prompt. An unknown session id is a refusal (exit 1,
  `Session not found`), not a fresh session, and an unknown model arrives as
  an opaque `UnknownError`.

  `run` resolves its directory from `PWD` before `process.cwd()`, so the
  spawn adapter now sets `PWD` to the spawn cwd for every harness, as a
  shell does; without it OpenCode worked in hcn's directory, not `--cwd`.

  Still open: a captured free-limit failure (the `FreeUsageLimitError` and
  `GoUsageLimitError` matchers come from the 1.19.5 bundle, not from a
  captured run; OpenCode retries the wall silently up to five times before
  reporting it), an explicit prompt starting with `-` under
  `--questions none` (OpenCode parses it as a flag; rendering it after `--`
  needs a prompt-placement descriptor value), the read access preset, the
  `--variant` model variant, and `opencode serve`, which would expose retry
  status and text deltas over SSE. Data terms differ per free model:
  `glm-5.3-flash-free` and a few others keep no data, `big-pickle` may train
  on prompts; hcn does not choose the model.

- **Antigravity CLI 1.2.8** - authenticated qualification covers headless
  streaming, native permissions, cancellation, timeout, model selection,
  persistent sessions, named resume, resume last, native store creation,
  native transcript reads, and structured failures. Quota exhaustion remains
  uncaptured. See the
  [assessment](docs/research/2026-09-19-antigravity-cli-harness-assessment.md).
  The behavioural corpus behind that list was captured on 1.2.7
  (`test/fixtures/antigravity-1.2.7`) and stands; the anchor moved to 1.2.8
  when the capability tripwires were re-run on it
  (`test/fixtures/antigravity-1.2.8`).

## Removed harnesses

- Popeye removed on 2026-11-21 at the maintainer's request; its evidence
  remains in git history.

## Native stream and access normalization

- **Tool results and usage (#372)** - built: preserve native tool payloads,
  call identifiers and error flags, and report native tokens/costs as scoped
  observations. Clean completion is not a tool-success verdict. See the
  [event contract](docs/reference.md#tool-results-and-usage).
- **Shell exit codes (ADR 0015)** - built 2026-12-03: a shell tool's
  `tool-result.exitCode` where Codex, Cursor or Muse states it, and on a
  Claude failure that states `Exit code N`; Claude never reports 0, and
  absent means unknown.
- **Cursor access (#373)** - built on the native CLI: read selected native
  ask mode, write rendered `--force`. Write was explicitly unconfined; normalized sandbox
  options remained unsupported. The SDK backend (#440) replaced these renders; the probes
  stay as evidence in [the access doc](docs/cursor-access.md).
- **Cursor SDK backend (#440)** - built: `hcn run cursor` and
  `hcn session cursor` execute the pinned `@cursor/sdk` local runtime in one
  owned Node worker, with sessions, question escalation, best-effort
  interrupt, and resume by SDK conversation id (`agent-<uuid>`, reattached
  through `Agent.resume` after a process restart). The native `agent` CLI no
  longer runs headless; its grammar facts and access probes stay as
  historical evidence in [the access doc](docs/cursor-access.md), and the
  CLI chats store remains the transcript reader's source. The access preset
  now selects the SDK toolset: read picks the strict read-only allowlist,
  write and bare autonomy run unconfined. Bare runs and sessions use the SDK's
  native defaults, without hcn tool restrictions. SDK authentication is separate
  from the native CLI login.
- **Cursor SDK observations and settings (#521)** - built: live shell tool
  output streams as lossless `tool-output` chunks. A committed native SDK
  retry emits a reconnect warning without changing retry or timeout policy.
  `--setting-sources project` selects project settings on run and session,
  suppressing user hook registrations. The SDK still discovers user skills
  regardless of this setting. Per-model-call step events remain excluded.
- **Claude read access (#411)** - built: `--access read` renders a closed
  inventory (`--tools Read,Grep,Glob,WebFetch,WebSearch`) plus
  `--permission-mode dontAsk` and an explicit `--disallowedTools mcp__*`
  deny (deny wins over native MCP pre-approvals), never allow rules; the
  builtin roster is
  classified against every committed fixture's init tool list
  (`test/knowledge/claude-builtin-roster.test.ts`). The optional
  readable-files option from the ticket was declined: not asked for in the
  fix request, and a fresh-directory copy scheme is caller policy, not
  normalization.

- **Session permissions (#443)** - built for Claude and Pi: explicit tool
  selection, autonomy and access controls use the run renderers at session
  spawn. Callers repeat controls on resume; hcn stores no cross-process
  permission policy. Unsupported options refuse before spawn. Native tool
  and permission limits apply, including Pi's MCP proxy reach. See
  [session permission controls](docs/reference.md#session-permission-controls).

- **Session host controls (#454, #455, #456, #457)** - built: Claude
  sessions can forward native permission requests, AskUserQuestion and
  plan approvals to the session host (`--native-approvals`, ADR 0013);
  Claude and Pi sessions change model and effort mid-session (the `settings`
  op plus `verbatim` sends for slash commands); `--setting-sources`
  chooses which settings scopes a Claude run or session loads. See
  [session native approvals](docs/reference.md#session-native-approvals)
  and [machine session](docs/reference.md#machine-session).

- **Session run spawn configuration (ADR 0016, 2026-12-08)** - built for
  Claude: a session spawn takes the run configuration a one-shot turn
  takes - the system-prompt pair, the discovery facets (extensions,
  skills), the `--timeout` whole-session wall clock, and the native
  passthrough tail - through the same renderers, validation and refusals
  the run lane uses. Claude's session grammar is the run print grammar
  (live-verified 2.1.337); the other session harnesses refuse these exit 2
  until their own grammars are probed, so widening to pi or codex later is
  a probe plus two descriptor facts (`sessionMode.turnOptions`,
  `sessionMode.passthrough`). A host moves a `hcn run claude` research
  command to `hcn session claude --json` keeping the whole flag line and
  steering the turn with `send` ops on stdin.

- **Pi extension dialogs (#469)** - built: a pi session forwards each
  extension `select` dialog, and each `input` dialog as a free-text
  question, to the session host as an `approval-request` event
  (`--native-approvals`), answered with an `extension_ui_response`. The
  dialog outlives the turn that raised it, may arrive between turns, and is
  cleared `native-resolved` when its own timeout expires. `confirm` and
  an unmarked `editor` are not forwarded.

- **Rich question approvals (#470)** - built: one question approval shape
  for every harness. A question carries `allowOther` (the answer may be
  free text) and `allowNotes` (the decision may carry a note for it);
  Claude's AskUserQuestion offers both, pi's plain dialogs neither. A
  decision carries `notes`, one per question, and Claude receives them as
  native `annotations`. On pi, hcn defines one marked `editor` dialog
  (`[hcn-question] `) whose prefill is the question JSON, so an extension
  can ask hcn's own question set - checkboxes, free text and notes - and
  hcn answers it with the whole question set. See
  [Question approvals](docs/reference.md#question-approvals).

- **Pi extension `confirm`/`editor` dialogs** - planned: the remaining pi
  extension dialog methods on the session approvals channel. `confirm` is
  a yes/no, so it needs its own proposal shape before it can be
  forwarded. `editor` is forwarded only in hcn's marked structured
  question format (issue #470); an unmarked `editor` dialog stays
  ignored.

- **Claude launch environment (#446)** - built: the user config key
  `claudeConfigDir` (non-empty absolute path, no shell expansion) supplies a
  fallback `CLAUDE_CONFIG_DIR` for Claude run and session launches, fresh
  and resumed. A per-run `--env` entry (the empty delete included) and an
  inherited variable (an inherited empty value included) both outrank it;
  with no setting hcn adds no variable, other harnesses are unchanged, and
  the project config refuses the key at load. hcn performs no auth
  preflight, reads no credentials and changes no authentication state; a
  launch that applies the setting prints
  `provenance: claudeConfigDir = "<path>" (user-config)` on stderr.
  Inspection previews and `inspect --context` follow the same selection.
  Session resume guards follow the selected native store. Sessions refuse
  unsupported `--env` entries rather than silently ignoring account choices.
  Transcript and interactive commands continue to use the native environment
  variable; older hcn callers sharing the user config need upgrading first.

- **Pi 1.7.0 follow-ups (#524), checked on 1.8.0** - run guards and
  resume-last diagnostics honor native `--agent-dir` passthrough. Dialog
  labels remain blocked upstream: Pi's RPC select/input records omit
  `blockedKind`, including when the extension supplies it. Program resume
  stays native, as recorded below. A hosted codemode probe found no eligible
  authenticated image model, so image generation remains unverified and no
  image API was added. See the [probe findings](.evidence/pi-follow-ups/findings.md).

## Waiting on other projects

Closed as not planned on 2026-12-05, at the maintainer's request, because
each waits on another project. No job rechecks these; read this list when the
named harness is next re-verified.

- **Claude: MCP-served skills under `--disable-slash-commands` (#519)** -
  unverified. Claude 2.1.336 never sent `skills/list` to a server that
  declares the skills extension, with skills enabled. Rerun
  `.evidence/claude-followups/probe.sh` on a later version; the enabled side
  must list the probe skill first.
- **Claude: smaller candidates (#519)** - not built. The `lifecycle_idle_v1`
  init capability is unverified. The 2.1.335 `Interrupt` hook event, the
  `source` and `via` fields on `session.stop`, and the 2.1.336 line for
  automatic compaction giving up each need a capture before any change.
- **Pi: dialog labels (#524)** - Pi 1.8.0 omits `blockedKind` from its RPC
  select and input records. Pass it through once Pi sends it.
- **Pi: codemode image generation (#524)** - unverified until an image model
  is set up.
- **Muse: live compaction (#494)** - on Muse 1.4.24 and 1.4.25, `view/page`
  fails on a held session, so `compactionReporting` stays `null`. Restore it
  from a fresh capture once a later Muse pages a held session without errors.

## Provider configurations

- **OpenCode Go through Pi** - verify and document the subscription as a Pi
  provider configuration used through hcn. Check Go's dedicated endpoints,
  model selection, session headers, and subscription usage accounting with a
  harmless authenticated run. Keep billing credentials in the native provider
  configuration.
- **Ollama through Pi** - verify and document the cloud subscription as a Pi
  provider configuration used through hcn. Check authentication, cloud model
  selection, tool use, and subscription usage accounting with a harmless
  authenticated run. Keep billing credentials in the native provider
  configuration.

## Compaction reporting

Partly built. hcn reports live harness compaction as
`HarnessEvent` kind `compaction`. The design is settled in
[ADR 0009](docs/adr/0009-compaction-status-event.md); the decision map is
[#229](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/229).

**All nine have shipped.** The event exists; claude, pi, antigravity and muse
report on it; a caller can ask which harnesses do and set a stall budget above
the measured pause bands; the descriptors are re-verified; the vacancy the
event replaced is gone; and the vendored skill matches the shipped CLI.

- lucid [#296](https://github.com/dungle-scrubs/lucid/issues/296) - **shipped.**
  Lucid accepts the kind, classes it lossless and renders it. It had to land
  first, because lucid's context projector throws on an hcn event kind it does
  not list.
- [#238](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/238) -
  **shipped.** The event vocabulary, and claude's mapping end to end. The
  fixture was re-captured live: 50467 to 4182 tokens over 47.1 s. That capture
  also showed claude sending two `compacting` status records for one
  compaction, so starts repeat and a counting consumer counts ends.
- [#239](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/239) -
  **shipped.** pi's mapping. `threshold` normalizes to `auto`; a resultless
  end record reports `aborted` or `failed`, because pi drops the `result` key
  rather than setting it to null as its docs say. A pi compaction can also
  land outside the turn markers and reach the caller on the next turn.
- [#240](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/240) -
  **shipped.** antigravity's mapping. One `checkpoint` record in state DONE,
  carrying only a duration, so `compacted` is the only state it can report.
- [#241](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/241) -
  **shipped.** muse's mapping, through the MSP view - its stdout carries no
  compaction signal at all. The attach-timing risk closed by mechanism: the
  view is a durable cursor-paged log, so hcn's first page is taken with no
  anchor and still returns a compaction that ran before the observer attached.
- [#242](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/242) -
  **shipped.** The reserved `context` event is gone, with its decoder, its
  `DROPPABLE_KINDS` entry and the `contextHook` descriptor field on all six
  harnesses. This also resolved RFC-02 open question 3, which had recommended
  keeping the kind.
- [#243](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/243) -
  **shipped.** `compactionReporting` on every descriptor, carried onto the
  identity event and printed by inspect, so silence is never read as no
  compaction happening. Codex and cursor are null: both compact, neither
  reports. No per-run divergence line - nobody asks for the key.
- [#244](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/244) -
  descriptor re-verification across four harnesses. **Done**: pi, cursor and
  antigravity record their probed compaction facts, pi anchors 0.87.0,
  antigravity anchors 1.2.8, and muse records its moved build at an unchanged
  1.3.0. Closes
  [#227](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/227).
- [#245](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/245) -
  **shipped.** The vendored skill no longer documents the retired `context`
  event, carries the compaction contract, the reporting roster and the pause
  bands, and its claim check now reads the roster off the binary so it cannot
  drift silently. Source: `~/dev/skills/skills/vendor/hcn` at f590116.

Nothing here is takeable: the map is complete.

## Named-agent flips

The normalized `--agent <name>` flag shipped on claude, antigravity, and
popeye, since removed (map
[#288](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/288);
popeye flipped in 0.7.7, verified against popeye 0.1.4). Pi shipped as
the fourth through the extension-registered route (map
[#300](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/300),
ADR 0010): the subagent extension registers the flag on the maintainer's
install, hcn verifies it at run with a runtime probe, and stock pi
installs refuse naming the extension. A pi core release carrying the
flag can drop the probe declaration at that harness's next
re-verification.

## Declined - supervision

ADR 0008 closed the supervising list in `CONTEXT.md`. A supervising candidate
declined under that rule is recorded here with its date and reason, so the next
session that thinks of it reads the answer instead of judging it from scratch.

### Register Pi terminal resume commands in hcn

Declined 2026-12-04 while checking #524 on Pi 1.8.0. A live PTY probe
observed Pi register an OSC 7577 command with its session, profile and
restriction flags, then clear it on exit. Terminal trust and relaunch policy
belongs to the caller across processes. An hcn registrar would duplicate Pi's
native mechanism and widen frozen supervision. See the
[probe findings](.evidence/pi-follow-ups/findings.md).

### Probe the public output channel for a vanished consumer

Declined 2026-10-11, while fixing the release-0.9.7 CI failure in the
native-approvals broken-pipe test.

The candidate: while a native approval awaits its consumer's decision (and the
public output stream is otherwise idle), periodically probe stdout - a
keepalive write or a poll - so a consumer that broke its read end is detected
even when no further event write ever happens. The liveness clocks and the
native-approvals responder are marked supervising surfaces (ADR 0008), so this
needed the maintainer's ask.

The reason it was declined: the existing contract closes the session after
stdout fails with EPIPE or stdin reaches EOF. Detecting a vanished consumer
while both channels are idle adds a decision to a frozen supervising surface;
the maintainer did not ask for it.

The regression test instead routes stdout through a FIFO and synchronously
closes its read descriptor before inducing the CLI's next write. The test
retains the owned-process termination, absent approval reply, and exit-code
assertions without adding a product liveness probe.

### Teach the inactivity clock about compaction

Declined 2026-09-22, by the maintainer, while resolving the compaction map
(#229, design ticket #236, recorded as ADR 0009).

The candidate: pause the supervisor's inactivity clock between a
`compaction` event's `started` state and its end state, so a long compaction
pause is not reported as a stall. ADR 0008 names the liveness clocks as a
marked supervising surface, so this needed the maintainer's ask.

The reason it was declined: the pause can only be taken on the three
harnesses that announce a start (claude, pi, muse), and those are not where
the risk sits. Codex and cursor have the longest measured pauses (24 to 32 s
and 25 to 39 s) and announce nothing at all, so no clock change can reach
them. Antigravity announces no start either. A change that covers only the
harnesses already telling the caller what is happening buys little and widens
a frozen surface.

What was done instead: the measured pause bands per harness are documented,
so a caller sets `--stall` above them. `--stall` is opt-in and unset by
default, so nothing regresses today.

### Deadline on codex's startup handshake

Declined 2026-10-05, while resolving issue #345.

The candidate: a wall-clock bound on `codex app-server`'s
`initialize` plus `thread/start` handshake, so a codex process that
opens and never replies still ends the session instead of leaving hcn
waiting on stdin forever. ADR 0008 names the liveness clocks as a marked
supervising surface, so this needed the maintainer's ask.

The reason it was declined: the observed stall was a refused
`thread/start` (codex answered `initialize`, then `thread/start` with
`-32600` for an invalid `config.toml`). hcn mishandled the refusal: it
parked the error in pre-turn events, left the buffered send's
registered receipt unsettled, and never ended stdin, so `close()` waited
forever. That is fixed in the same change by settling the receipt,
stashing a session failure, and calling `close(false)`. A codex
`app-server` which never answers anything still waits on the caller,
because bounding it needs a new clock the maintainer has not asked for.

What was done instead: the open codex handshake is no longer a stall
trap. A refused `thread/start` ends the session with `closed.cause
"failed"` and `closed.failure` carrying the codex config error. A
codex process that never replies at all is a separate case the caller
must end.

### Re-read the Muse view after the turn to report compaction

Declined 2026-11-21, by the maintainer (#495).

The candidate: after a Muse turn ends, read the MSP view once more and report
the turn's compaction from it. Muse 1.4.24 fails every live `view/page` read
on a held session (#494), so the live fold sees nothing, but a `muse serve`
started after the session ends can page the view. The view fold is a
supervising part. Whether a read after the process ends would fix that part or
widen it was left open, and the maintainer declined the candidate either way.

The reason it was declined: the post-session view rebuild keeps only the last
terminal item, so a re-read could report at most one outcome per turn, not
each install, and only by reading after the process hcn supervised has ended.
The defect is Muse's, and the fix belongs there.

What was done instead: Muse's `compactionReporting` is `null` (#497), so a
caller reads silence as "no live signal", not as "no compaction". #494 tracks
the Muse fix that would restore the live signal.
