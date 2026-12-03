# Shell tool results carry the exit status the harness reported

Status: accepted 2026-12-03. The maintainer approved the addition and its
release in the request. Revised 2026-12-03 before release, after review:
Claude's exit 0 comes from an allowlist of the completion shape instead of
a list of keys that rule it out, a plugin rewrite mark withholds the status,
and `Exit code N` reads only for N from 0 to 255.

## The decision

`tool-result` gains an optional `exitCode: number`. It is present only on a
shell tool's result, and only when the harness reported that call's exit
status. Absent means unknown, never zero.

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

Reporting the status a harness already reports is normalization. hcn
decides nothing: where a harness's data does not settle the status, the
field stays absent.

## Per-harness sources

| Harness | Source | Reported when |
|---|---|---|
| claude | the tool_result block, and the record's `tool_use_result` | see below |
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

Claude's stream-json `user` record carries the structured result beside the
message, as top-level `tool_use_result`: an object on a completed call, the
string `Error: <block text>` on an error. The tool_result block names only
its call, so the reader remembers which `tool_use` ids belong to the
descriptor's `shell` tools (Bash) until their result arrives, bounded
drop-oldest at 128. A result whose call it never saw claims no status.

| Native result | `exitCode` |
|---|---|
| the record carries a plugin rewrite mark (below) | absent |
| `is_error: true`, text starting `Exit code N`, N from 0 to 255 | N |
| `is_error: false`, the record's only result block, `tool_use_result` exactly a known completion (below) | 0 |
| anything else | absent |

**A known completion** is a plain object whose own keys are all in this set,
with `interrupted` exactly `false`:

- `stdout`, `stderr`, `interrupted`, `isImage`, `noOutputExpected`: the
  captured exit-0 shape;
- `persistedOutputPath`, `persistedOutputSize`: where output too large to
  inline was written, and its size. In claude 2.1.334 the Bash tool sets
  both from the copy of the command's output file and nothing else, and its
  output schema describes them as "set when output is too large for
  inline".

Any other key leaves the status unknown, whatever its value, null
included. That covers the keys known to mean something else, and every key
Claude adds later:

- `returnCodeInterpretation`: a nonzero exit Claude reinterpreted, such as
  grep's "No matches found";
- `backgroundTaskId` and the other `background*` keys: a background start,
  or a command moved there;
- `timedOutAfterMs`: a timeout moved to the background;
- `hiddenRunFailure`: Claude read a failed test run, build, type check or
  lint in the printed output of a command whose exit status can be another
  program's, as after a pipe. The result stays `is_error: false`.

**A plugin rewrite mark** is `rewritten_by_plugin` or `screened_by_plugin`
present, whatever its value. Claude 2.1.334 puts them in the stream-json
`user` record's top-level `tool_result_meta`, a list of entries keyed by
`id` (the `tool_use_id`); its own reader also accepts one object there. A
rewrite is per message, so every entry carries the mark when the record
settles several calls. The reader also accepts the mark on a tool_result
block. Either withholds the status from every result in the record:

- `rewritten_by_plugin`: a plugin's `session.append` hook changed the
  tool_result. Claude then passes `tool_use_result` through a fixed
  template: it keeps every boolean, number and null, keeps the string keys
  the template lists (`backgroundTaskId`, `persistedOutputPath` and
  others), puts the changed text in `stdout`, empties `stderr`, and drops
  every other string. `returnCodeInterpretation` and `hiddenRunFailure`
  are strings it drops, so a grep that exited 1 comes out with exactly the
  completion shape. The text may be the plugin's, so an `Exit code N`
  line is not read either.
- `screened_by_plugin`: a plugin hooked tool results when the message was
  made, whether or not it changed this one, or the plugins were not all
  known. Claude cannot say the result is the tool's own, so neither can
  hcn.

The rows the capture (`test/fixtures/shell-exit-code/`, claude 2.1.334)
shows:

- **Exit 0**: `is_error: false`; `tool_use_result` holds `stdout`, `stderr`,
  `interrupted: false`, `isImage`, `noOutputExpected`. Reported as 0.
- **Nonzero exit**: `is_error: true`, text `Exit code 1` or `Exit code 3`.
  Reported as 1 and 3.
- **Reinterpreted nonzero exit**: grep exiting 1 gives `is_error: false` and
  `returnCodeInterpretation: "No matches found"`. Absent: Claude does not
  report the number.
- **Background start**: `is_error: false` with `backgroundTaskId` and
  `backgroundOutputPath`. Absent: the command has not exited.
- **Timeout**: in `-p` mode a 2-second timeout killed the command, giving
  `is_error: true` and `Exit code 143\nCommand timed out after 2s`.
  Reported as 143, the status Claude printed. A timed-out command Claude
  moves to the background instead carries `timedOutAfterMs`; that shape
  comes from an interactive session's transcript and is not in the capture.
- **Hook denial**: `is_error: true`, text `PreToolUse:Bash hook error: ...`.
  Absent.

`tool_use_result` is one per record. A record that settles several calls
cannot say which block it belongs to, so it claims no exit 0 for any of
them. The `Exit code N` line is per block and still reads, unless the
record carries a rewrite mark.

The `Exit code N` line is Claude's own text, read only at the start of an
error block of a known shell call, the one place Claude puts its status.
Claude reports the number nowhere else on a failed call.

## Consequences

- A caller proving success reads `exitCode === 0`. Absence never counts as
  success, on any harness.
- `isError` is unchanged. Claude's reinterpreted exits stay
  `isError: false` with no `exitCode`, so a caller can tell "Claude called
  it fine" from "it exited 0".
- If Claude stops printing `Exit code N` first, the field goes absent on
  its failures rather than wrong. If Claude adds a key to the structured
  result, exit 0 goes absent until a re-verification shows the key says
  nothing about the status and adds it to the completion set. If Claude
  adds a rewrite mark under a new name, a rewritten result could read as
  exit 0 again; re-verification against a new Claude version re-runs the
  capture in `test/fixtures/shell-exit-code/capture.sh` and checks the
  marks Claude's output schema lists.

## Rejected alternatives

- **Ruling exit 0 out by known keys** (the first version of this ADR:
  `interrupted: false` and none of `returnCodeInterpretation`,
  `backgroundTaskId`, `timedOutAfterMs`). Rejected in review: Claude
  2.1.334 already sets keys that list did not know. `hiddenRunFailure`
  marks a hidden failing run on a non-error result, a plugin rewrite strips
  `returnCodeInterpretation`, and a key holding null passed. Each read as
  exit 0.

- **Deriving exit 0 from `is_error: false` alone.** Rejected: it reports a
  reinterpreted grep failure and a background start as exit 0.
- **Parsing Antigravity's `Command exited with code N.` prose.** Rejected
  under ADR 0002: it is output text, not a field.
- **Reading Claude's structured result shape without tracking the call's
  tool.** Rejected: the field is defined for shell tools, and only the
  `tool_use` record names the tool.
