# Shell tool results carry the exit status the harness reported

Status: accepted 2026-12-03. The maintainer approved the addition and its
release in the request.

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
| `is_error: true`, text starting `Exit code N` | N |
| `is_error: false`, `tool_use_result` an object with `interrupted: false` and none of `returnCodeInterpretation`, `backgroundTaskId`, `timedOutAfterMs` | 0 |
| anything else | absent |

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
them. The `Exit code N` line is per block and still reads.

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
  its failures rather than wrong. If Claude adds a new
  not-really-finished marker to the structured result, the exit-0 rule
  would read it as exit 0; re-verification against a new Claude version
  re-runs the capture in `test/fixtures/shell-exit-code/capture.sh`.

## Rejected alternatives

- **Deriving exit 0 from `is_error: false` alone.** Rejected: it reports a
  reinterpreted grep failure and a background start as exit 0.
- **Parsing Antigravity's `Command exited with code N.` prose.** Rejected
  under ADR 0002: it is output text, not a field.
- **Reading Claude's structured result shape without tracking the call's
  tool.** Rejected: the field is defined for shell tools, and only the
  `tool_use` record names the tool.
