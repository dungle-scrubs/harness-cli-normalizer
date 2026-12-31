# antigravity-1.6.7 verification

Status: Qualified anchor. Compaction ran with a lowered native threshold.

Captured 2026-12-31 (UTC) against the installed Antigravity CLI 1.6.7
(`~/.local/bin/agy`). All seven scenarios pass, the question probe passed on
claude-sonnet-5-5-medium, and the headless-session compaction contract passed
with `AGY_CLI_AUTO_COMPACT_OVERRIDE=300K`. A separate resumed process
recalled LANTERN-1230.

This anchor moves from 1.6.5 straight to 1.6.7. An attempt on 1.6.6
(2026-12-30) passed every probe except compaction and was never committed.
Its raw evidence stays under `.scratch/antigravity-reverify-1.6.6/` in the
main checkout.

## Probe settings and provenance

- The executable under test is the machine's own install, brought to 1.6.7
  by the nightly harness job before this run. The probe upgraded and
  reconfigured nothing. `hcn inspect antigravity --runtime` selected
  `/Users/kevin/.local/bin/agy` (1.6.7).
- One machine: the mini ran every capture here (capture root
  `.scratch/antigravity-reverify-1.6.7/`, git-ignored).
- Model: `agy usage` before the runs showed the Gemini weekly limit at 0%
  (resets 2027-01-03T01:57:30Z), with 50% of the weekly Claude and GPT limit
  left. A direct `agy --print --model gemini-4-hydrogen-medium` turn ended
  with "Individual quota reached" (exit 3). Every probe here therefore ran on
  `claude-sonnet-5-5-medium`, which the question probe's `observedOn` records.
- Compaction used a lowered threshold, set for the probe process only:
  `AGY_CLI_AUTO_COMPACT_OVERRIDE=300K`. The 1.6.6 attempt ran the same shape
  at native defaults on this model. It sent eleven 20,000-word blocks without
  a checkpoint, then the twelfth turn hit Antigravity's Claude five-hour
  limit. hcn's cumulative session input then read about 995K tokens. At the
  growth measured here, about 47K per block, the eleventh request carried
  roughly 535K. The limit stopped the twelfth turn before any checkpoint
  could be observed, so whether a request had crossed the native default
  threshold is unknown. The native default is not re-established on 1.6.7.
- With the override, one persistent `--input-format stream-json` session
  planted the marker, six inert 20,000-word blocks followed, and then the
  session's own recall turn. Each request grew by about 47K tokens. The
  sixth block's request was the first past 300K, at 301,495 prompt tokens
  (fresh input plus cache read). The checkpoint ran at the start of the next
  turn, the session's own recall turn, which answered LANTERN-1230 from a
  55,391-token prompt. A separate resumed process answered exactly
  LANTERN-1230 from 55,700. `test/knowledge/antigravity-evidence.test.ts`
  checks the threshold crossing and the drop.
- One `step_update` checkpoint in state DONE normalized as `compacted`
  (duration 5.93 s, inside the 4.5-19 s band the hcn skill documents). As on
  1.5.9 through 1.6.5, the checkpoint record carries a `usage` object (the
  checkpoint's own model call: input 48,077, cache read 254,711, output 557).
  The decoder still deliberately reads no token counts from it, so
  `compactionReporting.tokens` stays false.
- The model roster is unchanged: `agy models` stdout (`models.txt`) is byte
  for byte the 1.6.5 capture, twenty-three slugs.

- The question probe was captured twice. The first capture's model ran
  `git config -l | grep -i remote`, which printed this machine's git colour
  settings into a tool result. That is machine configuration, which this
  fixture should not carry and redaction may not touch, so the probe was
  rerun with `GIT_CONFIG_GLOBAL=/dev/null` and `GIT_CONFIG_NOSYSTEM=1`.
  `question.ndjson` and `questions.snapshot.json` are the second run. Both
  runs passed. The first is kept with the run evidence.

## Changed native behaviour observed

- The init record's native tool list changed. 1.6.7 lists `edit_file`,
  `read_file` and `write_file`, and no longer lists `replace_file_content`,
  `view_file` and `write_to_file`. The 1.6.6 attempt saw the same list on
  claude-sonnet-5-5-medium and could not tell whether it followed the model or
  the version. On 1.6.7 the quota-refused gemini-4-hydrogen-medium turn's init
  record lists the same new names, so the change follows the version. Tool
  events carry the native names (`read_file`, `edit_file`), and hcn maps none
  of these names. The `--access read` deny list names permissions
  (`write_file(*)`, `command(*)`), not tools, and still holds (below).
- The stream records otherwise keep the 1.6.5 shape. The fresh and
  question captures carry the same 31 scalar field paths as 1.6.5's, and the
  compaction and later-recall captures carry the same field paths and step
  types (`user_input`, `agent_response`, `checkpoint`, `system_message`).

## Unchanged behaviour re-observed

- An unknown conversation id still fails before any session is created, for
  `--conversation`, `-r` and `--resume` alike: exit 1, a `result` record with
  status `ERROR`, `num_turns` 0, zero usage and the error
  `conversation "<id>" not found` (also printed on stderr as an `error:`
  line), which `resumeRefusalMatchers` classifies.
- `--effort` still accepts `none|low|medium|high|xhigh|max` (`agy --help`
  on 1.6.7, kept with the run evidence).
- `hcn run antigravity --access read` on claude-sonnet-5-5-medium read the
  workspace README and was refused both writes it was asked for. The run's
  native step log records the model `claude-sonnet-5-5-medium`,
  `Permission denied for write_file(...)` and
  `Permission denied for command(echo WRITTEN > probe2.txt)`, each "Matches
  user-configured deny rule", and neither `probe.txt` nor `probe2.txt` exists
  in the workspace afterwards. A second run asked for an `edit_file` edit of
  an existing README. The native log records `edit_file` refused as
  `Permission denied for write_file(...)`, and the file's SHA-256 is unchanged.
  No fixture holds these runs.
- `hcn transcript read antigravity --id <id>` reads a 1.6.7 step log, and
  `hcn transcript ls --harness antigravity --cwd <workspace>` lists the run.
- A quota refusal also prints an `AGY_ERROR:` JSON line on stderr carrying
  `short_error`, `status`, `error_code`, `code_kind` and `retryable`. hcn's
  stderr supervisor (`src/execution/supervisor.ts`) matches limit wording in
  every stderr line, this one included. No hcn code parses the line's JSON
  fields.

## What this anchor does not establish

- The native default compaction threshold on 1.6.7. The override proves the
  checkpoint path, its installed replacement and later-process recall at
  300K only.
- No native compaction failure was observed and none was forced.
- Synthetic fill proves no full-capacity, pending-accounting, or
  lossless-recall claim.
- The marker is the one the 1.6.5 probe used (LANTERN-1230). The recall is
  still this session's own: a separate process resumed this session's id in
  the same workspace, and the 1.6.5 session is a different conversation.
- No Gemini model ran a turn on 1.6.7.
- No permission, sandbox, or store surface beyond the read preset, the
  listing and the read above was probed. The 1.2.7 corpus still anchors those.

## Captured evidence

`seven.snapshot.json` and `questions.snapshot.json` are the smoke-suite
receipts. `version-source.snapshot.json` records the installed-version
observation. `fresh.ndjson`, `question.ndjson`, `compaction.ndjson` and
`later-recall.ndjson` are the raw native stream captures, byte for byte.
The init records list the harness's native tools only. The live probes
use synthetic data only. Old versioned fixtures remain intact.
