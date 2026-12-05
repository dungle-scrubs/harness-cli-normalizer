# Shell tool results carry the exit status the harness states

Status: accepted 2026-12-03. The maintainer approved the addition and its
release in the request. Revised twice on 2026-12-03 before release, after
review. The first revision read Claude's exit 0 from an allowlist of the
completion shape, withheld the status on a plugin rewrite mark, and bounded
`Exit code N` to 0 through 255. The second, the maintainer's decision
"native codes only", drops every Claude exit 0: hcn reports `exitCode` only
where a harness states the status, and for Claude that is a failure's
`Exit code N`, N from 1 to 255. A third revision on 2026-12-04 (#530)
corrects the `tool.call` hook path: it can yield the failure shape too, so
a hook can put a failure code in the stream with no command having run.

## The decision

`tool-result` gains an optional `exitCode: number`. It is present only on a
shell tool's result, and only where the harness states that call's exit
status. Absent means unknown, never zero. hcn infers no status from a
result's shape, so a Claude result never carries `exitCode: 0`.

This is an additive protocol field under ADR 0014: the `./protocol` types
grow by one optional field, and a consumer that does not read it is
unchanged.

## Why this exists

ADR 0012 says a command's completion does not establish a zero exit status
when the native status is missing, and `isError` cannot stand in for it.
Claude's `is_error: false` covers a clean exit, a nonzero exit Claude
reinterpreted (grep finding nothing), and a command started in the
background that has not exited at all. A caller that must prove a command
it watched exited 0, such as a code review that ran the tests, had to read
each harness's native result shape itself.

Reporting the status a harness already states is normalization. hcn
decides nothing: where a harness's data does not state the status, the
field stays absent.

## Per-harness sources

| Harness | Source | Reported when |
|---|---|---|
| claude | the tool_result block's text | a failure: `is_error: true`, text starting `Exit code N`, N from 1 to 255; never 0 |
| codex | `command_execution` item's `exit_code` (exec) or `exitCode` (app-server) | the item carries a finite number |
| cursor | `shellToolCall` `result.success.exitCode` (CLI); `shell` `result.value.exitCode` (SDK) | the result carries a finite number |
| muse | the `bash` result text's JSON `exit_code` | `terminal_status` is `completed` |
| pi, antigravity, opencode | none | never |

Pi's bash result carries no status field. Antigravity prints `Command
exited with code N.` inside its output prose, which ADR 0002 rules out as a
machine signal. No OpenCode bash result has been captured. Each gains the
field only when a capture shows an explicit native value.

Muse is gated on `completed` because it is the only `terminal_status` a
capture has shown. Its other statuses are unobserved, so what `exit_code`
means under them is unknown.

### claude

The tool_result block names only its call, so the reader remembers which
`tool_use` ids belong to the descriptor's `shell` tools (Bash) until their
result arrives, bounded drop-oldest at 128. A result whose call it never
saw claims no status, and a fresh reader has seen none.

| Native result | `exitCode` |
|---|---|
| the record carries a plugin rewrite mark (below) | absent |
| `is_error: true`, text starting `Exit code N`, N from 1 to 255 | N |
| anything else, every `is_error: false` result included | absent |

Claude prints `Exit code N` first on a failed Bash result, the one place it
states the number. A failed call never exited 0, so `Exit code 0` reads as
nothing, as do numbers above 255.

**Why Claude never gets an exit 0.** Claude's stream-json carries no exit
status on a success, only `is_error: false` and the structured result
(`tool_use_result`). Each earlier revision read exit 0 from that result's
shape, and review found four false-zero paths in claude 2.1.334, two per
round, found by two model families. The first two defeated the first
version's list of ruling-out keys; the allowlist that replaced it (only
`stdout`, `stderr`, `interrupted`, `isImage`, `noOutputExpected`,
`persistedOutputPath` and `persistedOutputSize`, with `interrupted:
false`) fell to the second two. The names are claude 2.1.334's minified
bundle:

1. **Hidden failing run.** The Bash output schema (`Cir`) has
   `hiddenRunFailure` ("tests" or "other"): set on an `is_error: false`
   result whose printed output shows a failed test run, build, type check
   or lint after a pipe hid the failing program's status. A list of keys
   that rule exit 0 out misses it, and every later key like it.
2. **Plugin rewrite.** When a plugin's `session.append` hook changes a tool
   result, Claude passes `tool_use_result` through a template that keeps
   booleans, numbers, nulls and listed strings, puts the new text in
   `stdout`, empties `stderr`, and drops every other string,
   `returnCodeInterpretation` and `hiddenRunFailure` among them. A grep that
   exited 1 comes out with the completion shape. This path carries a mark
   (below).
3. **A `tool.call` hook answering in Bash's place.** The `tool.call` hook
   (spec `Lt`) can return `{ result }` instead of letting the tool run.
   That result can hold exactly the completion shape, and review found it
   carries no rewrite mark. It can hold the failure shape too (#530, a
   claude 2.1.334 source reading; no capture exercises it): an answer with
   `interrupted: true` and stdout starting `Exit code 7` maps to an
   `is_error: true` block whose text starts `Exit code 7`, again with no
   rewrite or screen mark. hcn then reports `exitCode: 7` although no
   command ran.
4. **Runner re-parse.** A Bash result dispatched through another process
   is re-parsed with the tool's `outputSchemaAcrossProcesses`, `S8i`. It
   picks `stdout`, `stderr`, `interrupted`, `isImage`, `timedOutAfterMs`,
   `noOutputExpected` and the `background*` keys, and strips the rest:
   `returnCodeInterpretation` and `hiddenRunFailure` go, so a reinterpreted
   grep exit 1 or a hidden failing run arrives as the completion shape.

Paths 3 and 4 leave no trace in the record. Claude's output therefore
cannot prove an exit 0, and hcn reports none. A failure's `Exit code N`
was first claimed safe: every path above produces a success shape, none an
error carrying that line, except a plugin rewrite, which the mark covers.
#530 corrected that: a `tool.call` hook answer (path 3) can produce the
error carrying that line with no mark at all. The 2.1.334 capture shows a
native Bash record's `tool_result_meta` carrying no positive provenance
mark either: it holds only `permission_decision` (a refusal adds
`refused_by` and `non_execution_kind`), and nothing in the record says a
result came from the tool itself. hcn therefore cannot tell a hook's answer
from the tool's own, and a Claude failure's `exitCode` may be a hook's
fabrication. The impact is bounded: a wrong failure code, never a false
success. The reader gains a provenance check only when Claude exposes a
positive mark; through 2.1.336 it does not, which is why this ADR records
the limitation instead of the reader checking one.

**A plugin rewrite mark** is `rewritten_by_plugin` or `screened_by_plugin`
present, whatever its value. Claude 2.1.334 (`qFr`) puts them in the
stream-json `user` record's top-level `tool_result_meta`, a list of
entries keyed by `id` (the `tool_use_id`); its own reader also accepts one
object there. A rewrite is per message, so every entry carries the mark
when the record settles several calls. The reader also accepts the mark on
a tool_result block. Either withholds the status from every result in the
record, because a rewrite can put any text in a result, an `Exit code N`
line included:

- `rewritten_by_plugin`: a plugin's `session.append` hook changed the
  tool_result (path 2).
- `screened_by_plugin`: a plugin hooked tool results when the message was
  made, whether or not it changed this one, or the plugins were not all
  known. Claude cannot say the result is the tool's own, so neither can
  hcn.

The rows the capture (`test/fixtures/shell-exit-code/`, claude 2.1.334)
shows:

- **Exit 0**: `is_error: false`; `tool_use_result` holds `stdout`, `stderr`,
  `interrupted: false`, `isImage`, `noOutputExpected`. Absent.
- **Nonzero exit**: `is_error: true`, text `Exit code 1` or `Exit code 3`.
  Reported as 1 and 3.
- **Reinterpreted nonzero exit**: grep exiting 1 gives `is_error: false` and
  `returnCodeInterpretation: "No matches found"`. Absent.
- **Background start**: `is_error: false` with `backgroundTaskId` and
  `backgroundOutputPath`. Absent: the command has not exited.
- **Timeout**: in `-p` mode a 2-second timeout killed the command, giving
  `is_error: true` and `Exit code 143\nCommand timed out after 2s`.
  Reported as 143, the status Claude printed. A timed-out command Claude
  moves to the background instead carries `timedOutAfterMs` and no error;
  that shape comes from an interactive session's transcript and is not in
  the capture.
- **Hook denial**: `is_error: true`, text `PreToolUse:Bash hook error: ...`.
  Absent.

The `Exit code N` line is per block, so a record that settles several calls
reads each block's own line.

## Consequences

- A caller proving success reads `exitCode === 0`. Absence never counts as
  success, on any harness. On Claude no command can be proven to have
  exited 0 from hcn's stream; a caller that needs that proof runs the
  command through a harness that states the status, or checks it itself.
- `isError` is unchanged. Claude's reinterpreted exits stay
  `isError: false` with no `exitCode`.
- If Claude stops printing `Exit code N` first, the field goes absent on
  its failures rather than wrong. If Claude adds a rewrite mark under a new
  name, a rewritten failure could carry a forged `Exit code N`;
  re-verification against a new Claude version re-runs the capture in
  `test/fixtures/shell-exit-code/capture.sh` and checks the marks Claude
  writes.
- A Claude failure's `exitCode` can also be a `tool.call` hook's fabrication
  (the corrected path 3). hcn reads it anyway, because the record carries no
  positive provenance mark to withhold on, and the wrong code is a failure
  code, never a success. If a re-verification capture shows Claude writing a
  positive provenance field on Bash results, the reader gains the check and
  withholds codes on records that lack it.
- Claude gains an exit 0 only if its output comes to state the status of
  a success natively, as Codex, Cursor and Muse do.

## Rejected alternatives

- **Claude's exit 0 from an allowlist of the completion shape** (the first
  revision of this ADR): `tool_use_result` holding only known completion
  keys with `interrupted: false`. Rejected: the four paths above give a
  command that did not exit 0 that exact shape, and two of them leave no
  mark to withhold on.
- **Ruling Claude's exit 0 out by known keys** (the first version:
  `interrupted: false` and none of `returnCodeInterpretation`,
  `backgroundTaskId`, `timedOutAfterMs`). Rejected: Claude 2.1.334 already
  sets keys that list did not know (`hiddenRunFailure`), a plugin rewrite
  strips `returnCodeInterpretation`, and a key holding null passed.
- **Deriving exit 0 from `is_error: false` alone.** Rejected: it reports a
  reinterpreted grep failure and a background start as exit 0.
- **Parsing Antigravity's `Command exited with code N.` prose.** Rejected
  under ADR 0002: it is output text, not a field.
- **Reading Claude's result without tracking the call's tool.** Rejected:
  the field is defined for shell tools, and only the `tool_use` record
  names the tool.
