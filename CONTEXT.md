# harness-cli-normalizer

`hcn` is a CLI that drives eight coding-agent harnesses through one surface. It
does two different jobs, and the difference matters enough to name: it
**normalizes** the harnesses' interfaces, and it **supervises** the runs it
starts. This file says which parts are which.

The `hcn` binary is the product. The layers inside it - knowledge,
interpretation, execution - are internal structure, not an install surface.
The one package export is the NDJSON protocol's TypeScript types at
`./protocol` (ADR 0014), and nothing else; there is no supported way to
import the layers themselves.

## Language

### The two jobs

**Normalize**: express what seven harnesses each do in one vocabulary, deciding
nothing. A normalizing part translates. Remove it and you write the translation
yourself, but the same runs succeed and fail at the same moments. _Avoid_:
"abstract", "wrap".

**Supervise**: own a policy, a clock, or state that no harness has. A
supervising part decides. Remove it and behaviour changes - runs that were
killed now hang, defaults shift, questions never get asked. _Avoid_: "manage",
"orchestrate" (an orchestrator is hcn's caller, not hcn).

**Divergence**: a dimension a harness cannot express, reported rather than
faked. Divergence reporting is the clearest normalizing act hcn performs - it
says "this is not available here" instead of pretending parity. _Avoid_:
"unsupported", "fallback".

### The domain

**Harness**: one coding-agent CLI that hcn drives - claude, codex, pi, muse, cursor,
antigravity, opencode, or grok.
_Avoid_: "provider" (that is the model vendor), "agent" (that is the model; a
harness's selectable persona is a **named agent**, never a bare "agent").

**Descriptor**: the immutable data describing one harness - its flags, its
vocabularies, what it can express. Pure data, never behaviour. _Avoid_:
"config", "adapter".

**verifiedAgainst**: the harness CLI version a descriptor's facts were checked
against. Outside that version the facts need re-verification. It is evidence
metadata, not a runtime admission condition. The supported invocation and the
native operation's result determine whether work can run.

**Turn**: one prompt in, one result out. The unit hcn spawns and reports on.

**Session**: one harness process held open across several turns. Claude, codex, pi,
Antigravity, cursor, and grok have one. Cursor's is hcn's own Node worker running the
Cursor SDK, not a native CLI process; grok's is ACP JSON-RPC over stdio
(`grok agent stdio`).

**Turn option**: a per-call dimension hcn can express, keyed by a closed
vocabulary. A harness that cannot express one reports divergence.

**Named agent**: a persona the harness defines natively and hcn only selects
among at launch - `--agent <name>` (claude subagents, antigravity agents).
hcn never defines named agents, and an unknown name is the harness's own
native error: no harness exposes a stable machine roster. Ratified by map
#288, 2026-09-27.

**Extension-registered option**: an option whose expressibility depends on a
harness extension installed on the machine (pi's `--agent`, registered by the
subagent extension). The descriptor declares a runtime probe (`argv`, match
token, providing extension); the CLI verifies it against the installed
harness before spawning - lazily, only when such an option is passed - and
refuses naming the missing extension otherwise (`extension-option-unavailable`,
exit 2). Classified normalizing: it translates the installed harness's
interface, with machine state beside the published version as its information
basis (map #300, 2026-09-28).

**Lifecycle observer**: the executable `HCN_OBSERVER` names. On `hcn run`, hcn
streams its own lifecycle to that command as `hcn-observer/1` NDJSON on its
stdin: one `started` line, each run event, and the terminal outcome. hcn knows
nothing about what the command does with the stream - the reflection intake's
adapter is one consumer. Fire-and-forget by contract: the observer can never
fail or slow a run, and an unset variable leaves the run byte for byte
unchanged (D75, 2026-09-28).

**Failure class**: the named reason a turn failed, from a closed set. Naming it
is normalization; deciding whether to retry it is not - see `retryable` below.

**Refusal**: hcn declining before spawning, because the call cannot be
expressed on that harness. Exit code 2, distinct from a harness's own error.

**Native error**: the harness process failing. hcn exits 1, labelled
`NATIVE ERROR`, never confused with a refusal. The native exit status is
preserved as data; it does not establish that arguments were rejected.

**Escalation**: hcn's protocol for a model to ask its caller a question - a
preamble in, a fenced block out. No harness offers a headless equivalent.

## The scope test

hcn **supervises one process at a time, and nothing wider.** A feature belongs
when it normalizes a harness difference, or supervises one process hcn spawned
for as long as that process runs. Anything tracking or storing state across
process boundaries belongs to the caller, because only the caller knows what a
unit of work is.

Recorded as ADR 0007. `AGENTS.md` carries it as the test applied before adding
functionality. ADR 0008 adds a second gate on top of it: the supervising list
below is closed, and a new supervising part needs the maintainer to ask for it.

## What hcn normalizes

These translate and decide nothing:

- argv construction and per-harness flag spellings
- the `HarnessEvent` vocabulary and the exit-code contract
- native tool results and scoped token/cost observations; callers interpret
  tool-specific outcomes and own cross-turn accounting
- failure **classification** - reading a stream and naming what happened
- the tool vocabulary, with `native:` passthrough for names hcn cannot vouch for
- access presets rendered per harness (`--tools`, `--sandbox`, category switches, and
  the Cursor SDK toolset restrictions)
- session store paths
- forwarding a user-selected Claude configuration directory as native launch
  environment, with inherited and per-run choices taking precedence. hcn
  selects no account and changes no authentication storage
- the saved-session listing: one row shape over seven store layouts (grok files sessions as
  directories hcn does not list yet)
- divergence reporting

## What hcn supervises

These own state, a clock, or a policy that no harness has. Each is deliberate.

- **The escalation preamble.** hcn writes instructions into the model's context.
  Furthest from normalization: hcn becomes a participant in the conversation,
  and the run's output is partly downstream of hcn's own text.
- **The native-approvals responder.** Under `--native-approvals` hcn answers
  Codex permission requests itself: it offers the choices, tracks decision ids,
  refuses a conflicting re-answer, and expires the answer right once the request
  clears. The largest supervising part, and the only one with its own state
  machine. On a Claude session (issues #454/#455, 2026-11-07, maintainer ask
  recorded as ADR 0013) the same responder is widened the other way: it arms
  Claude's `--permission-prompt-tool stdio`, forwards each `can_use_tool`
  request to the session host as an `approval-request` event, writes the
  host's decision back as the native reply, clears the request when the
  harness cancels it or its turn or process ends, and pauses the stall clock
  while a request waits. Forwarding decides nothing - the host's choice is
  the decision - and nothing persists across processes.
- **Pi extension dialog forwarding (issue #469, 2026-11-10, maintainer ask
  in the fix request).** The same responder, on pi's channel: it forwards
  each extension `select` and `input` dialog to the session host as an
  `approval-request` event and writes the host's answer back as pi's
  `extension_ui_response`. The channel widens what the responder forwards,
  not what it decides: the host's choice is the decision, and pi resolves
  the dialog itself (a timeout expires it, an abort cancels it inside pi
  without announcing it). A pi dialog outlives its turn, so the turn-end
  clearing does not apply to it.
- **The hcn structured question dialog (issue #470, 2026-11-10, maintainer
  ask in the issue).** The same responder again, widened to own a format
  of hcn's own: an extension `editor` dialog titled with the
  `[hcn-question] ` marker carries a question set as JSON (format version,
  16-question and 32-option bounds, uniqueness rules), and hcn writes the
  host's answers and notes back as the editor's value. The format and its
  invalid-prefill policy are hcn's (an invalid prefill is reported as an
  `error` event and nothing is written); forwarding still decides nothing -
  the host's choice is the decision.
- **Killing on stall or deadline.** hcn ends the child process and synthesizes
  the failure. `--timeout` is a wall clock hcn enforces; no harness has one.
- **The stall clock.** `stall` appears in no descriptor. hcn invented the idea
  that a turn can be too quiet.
- **`retryable`.** No harness says whether a caller should try again. hcn
  decides, and the whole fallback walk runs on that decision.
- **The defaults profile.** effort medium, autonomy off, discovery on, sandbox
  workspace-write, and a 272,000-token context window on Codex.
  Claude keeps its native auto-compaction default unless a flag or run config
  sets the window. These are hcn's opinions about how a bare run should behave.
- **Send correlation.** In a session, hcn associates each send with the turn it
  opens. The harness owns input queuing; hcn writes input through (ADR 0007)
  - except on pi, whose sends hcn writes one at a time, each only after pi
  answered the previous send's rpc receipt, because pi handles commands
  asynchronously and back-to-back writes race (the later steer starts first
  and the earlier prompt is refused). The hold sequences the wire only; when
  the input runs stays pi's own decision (steer, followUp).
- **The resume-last pre-spawn warning.** On an id-less most-recent turn hcn
  emits one fixed warning plus a store-root diagnostic before any harness
  output, and warns when the per-cwd store directory is absent. No harness
  marks a fresh-or-stranger session; the standing text is hcn's policy.
- **The claude resume-last fork render.** On that path hcn renders
  `--continue --fork-session` instead of the plain native `--continue`,
  choosing the session semantics of the one spawned process: the child
  starts from saved history under a new id and never writes the parent file.

## Relationships

- A **descriptor** describes one **harness** and is pinned to a
  **verifiedAgainst** version
- A **turn option** the descriptor cannot express produces **divergence**
- A **session** holds many **turns**; only harnesses with a session mode have one
- A **refusal** happens before spawn; a **failure class** after it
- **Escalation** ends a turn successfully with cause `awaiting-input`

## Flagged ambiguities

- **"Library API"** is used two ways and both are true. hcn ships no importable
  library: the binary is the product, and the package's one export besides
  the bin is the protocol's types at `./protocol` - data for consumers, not
  code. But `hcn session --json` has named
  operations, typed arguments, typed responses, and ordering rules, which is an
  API by shape. The first claim is about packaging, the second about interface.
  Neither cancels the other, and the README should say which it means.

- **"Normalizer"** describes hcn's identity but not all of its code. Nine parts
  supervise, listed above. Calling the whole product a normalizer overstates
  roughly a third of it.

- **"Question"** means two different things across the harnesses. A *permission
  prompt* is the harness asking about its own tool use, and every harness has
  one. An *open decision question* is the model asking about the work, and no
  harness can answer one headlessly. **Escalation** means only the second.

- **"Access preset"** sits on the line between the two jobs. The per-harness
  renders are descriptor data, and a harness that cannot express a value reports
  divergence rather than getting invented behaviour, which is normalizing.
  Deciding that `read` means the tool preset on claude and `--sandbox read-only`
  on codex is hcn's judgment, recorded once per harness instead of decided per
  call. Classified as normalizing because removing it changes no run's outcome,
  only who writes the flag. A 2026-09-20 review read it as supervision; ADR 0008
  keeps the classification and records the disagreement.

- **"Provider"** is the model vendor on pi, not the harness and not the model.
  hcn's `--provider` flag is pi-only for this reason.
