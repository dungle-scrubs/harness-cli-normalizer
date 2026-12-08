# `hcn session` accepts the run spawn configuration

Status: accepted 2026-12-08. The maintainer asked for this in the request
itself (the session-run-spawn-config task, 2026-12-08): "hcn session claude
--json must be able to start Claude Code with the same spawn configuration
hcn run accepts". ADR 0008's freeze requires that ask for the one part this
widens; the rest of the change is normalization the freeze already exempts.

## What changed

`hcn session` now takes, on the claude harness, the spawn configuration a
one-shot `hcn run` turn takes, with the same meaning, validation and
rendering:

- `--system-prompt <text>` and `--append-system-prompt <text>` - rendered by
  the one turn-option owner (`renderTurnOptions`), so claude renders
  `--system-prompt <text> --exclude-dynamic-system-prompt-sections` and
  `--append-system-prompt <text>` exactly as a launch does, and the
  empty-text refusal fires at the same boundary.
- `--no-extensions` and `--no-skills` (and the other discovery facets):
  the extensions facet renders claude's `--setting-sources project`, the
  skills facet `--disable-slash-commands`, the same spellings a run
  renders. `--setting-sources` with `--no-extensions` refuses on a session
  for the same reason it refuses on a run (issue #457: the pair would emit
  one native flag with two meanings).
- `--timeout <seconds>` - the wall-clock budget, now a SESSION budget:
  hcn arms it once at session open and never rearms or pauses it. When it
  passes, the session ends the way a stall ends it - the open turn is
  published and failed, the child is escalated (SIGTERM, then SIGKILL
  after grace), the turn ends and the session closes with cause `stall` -
  and the failure that rides `done` and `closed` is class `timeout`, the
  same classification the run lane's deadline produces. The boundary log
  event is `stall` with `reason: "session-deadline"`, the shape the run
  lane's `turn-deadline` already uses.
- native argument passthrough after `--`, appended to the session argv at
  the same placement the run grammar uses (ADR 0003): wrong-harness flags
  there fail in the harness itself and surface as native errors, never as
  hcn refusals.

A harness whose session grammar cannot express one of these refuses with
exit 2 before spawn, the same unsupported-option shape session already uses
for the permission dimensions. Two new descriptor facts carry the
capability: `sessionMode.turnOptions: "run"` (the session grammar is the
run grammar, so the run turn-option renders are valid on the session spawn)
and `sessionMode.passthrough` (the session argv accepts an appended native
tail). Only claude declares both, on live evidence: probed on 2.1.337
(2026-12-08; the descriptor anchor stays 2.1.336) with the full
configuration on one session argv - the system-prompt pair, both discovery
facet spellings (one given twice, once as the facet render and once in the
tail), and the native tail `--restricted`, `--settings`, `--strict-mcp-config`,
`--mcp-config`, `--permission-prompts none`, `--no-session-persistence`:
exit 0 with a `result` record, the reply following the appended prompt
rule, `skills` and `slash_commands` empty, and no MCP servers under
`--strict-mcp-config`. codex, pi, cursor and antigravity sessions refuse
the new flags and any tail until their own session grammars are probed the
same way; a later widening is a descriptor fact plus its evidence, nothing
else.

## Why this is inside the boundary

Three of the four additions are normalization the freeze exempts outright
("rendering an existing preset onto a harness being added" is the named
non-trigger; this is the same class one layer down - the run renderers,
validation and refusals reused, no new policy): argv construction and
per-harness flag spellings are the first thing CONTEXT.md lists under
"What hcn normalizes", and a spawn property shared by run and session now
lives in one place - the descriptor facts and `renderTurnOptions`, not a
session copy.

The timeout is the one supervising widening, and ADR 0008's second trigger
(another clock) applies: the maintainer asked for it in the request. It
still passes ADR 0007 - it supervises one process hcn spawned, for exactly
as long as it runs, and holds no state across processes. The stall clock
and the deadline stay separate budgets with separate meanings: `--stall`
is per-turn inactivity (rearmed on output, paused while a native approval
waits); `--timeout` is the session's whole wall clock (never rearmed,
never paused - a host deciding an approval does not extend the budget).
`--timeout 0` keeps its run-lane meaning: an explicit disable.

## The boundary it keeps

- No new policy decides anything: the flags translate, the renderers are
  the run lane's, and a harness that cannot express a selection says so
  instead of getting invented behaviour.
- The one deliberate vocabulary difference: a deadline kill ends a RUN
  with cause `killed` (D11 - the run was killed on budget, not stalled),
  but ends a SESSION with cause `stall` - the session's existing
  clock-end cause, requested by the maintainer - with failure class
  `timeout` and the `session-deadline` log reason carrying the
  distinction. A session has no per-turn budget to kill, so reusing the
  turn-lane's `killed` would report a turn-shaped cause on a
  session-shaped ending.
- The passthrough tail is never parsed, never validated, never dropped:
  on a session harness without the declared placement it refuses whole
  (exit 2), and on claude it rides the argv verbatim where the harness's
  own argument parser judges it.
- Sessions still refuse what the session grammar cannot carry: `--env`,
  `--isolation`, `--resume-last`, the run-only permission dimensions
  (`--write`, `--shell`, `--sandbox`), and a `--no-tools` on claude
  (no discovery.tools facet) - each unchanged.

## Consequences

- A host (Support V2's research lane) can move a long tool-using turn from
  `hcn run claude` to `hcn session claude --json` unchanged except the
  prompt: the prompt file becomes a `send` (steer or queue) on stdin, and
  the session can be steered for the turn's whole life.
- The session spawn argv for claude now carries the same flags the run
  argv carries, so argv previews (`inspect --mode headless-session`) and
  spawn diagnostics agree by construction through the one builder.
- `closed.cause` gains no new value; a timed-out session reports `stall`
  with a `timeout` failure, and the boundary log distinguishes
  `session-deadline` from `inactivity`.
- A config-tier `timeout` (project or user) now bounds sessions too, not
  only runs, through the one behaviour resolver - the precedence and the
  documented "resolved on every path, launch, resume, and session alike"
  comment in resolve-options finally has a session consumer.
- Adding the flags to another session harness later (pi, codex) is a
  probe plus two descriptor facts; the refusal machinery, renderers and
  tests already exist.

## Rejected alternatives

- **Render through the descriptor's turn-option specs with no session
  gate.** codex and pi declare system-prompt specs, so their sessions
  would render `-c instructions=...` and `--system-prompt` onto
  `app-server` / `--mode rpc` argvs nobody has probed. Rejected: an
  unprobed render is a parity claim, and the divergence ADR 0007's
  vocabulary exists to report ("this is not available here") is the
  honest answer until each grammar is probed.
- **Report the deadline kill as cause `killed`, matching the run lane.**
  Rejected: the maintainer asked for the stall's ending, `killed` is a
  turn-shaped cause on a session-shaped ending, and the failure class
  `timeout` already carries the distinction for any consumer that needs
  it.
- **Keep the timeout run-only and let hosts bound sessions with `--stall`
  per turn.** Rejected: a whole-session budget is one number the host
  sets once, and a per-turn budget cannot express "this session must not
  outlive N seconds" across an unbounded number of turns.
