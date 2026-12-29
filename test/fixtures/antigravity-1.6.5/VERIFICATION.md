# antigravity-1.6.5 verification

Status: Qualified anchor.

Captured 2026-12-29 (UTC) against the installed Antigravity CLI 1.6.5
(`~/.local/bin/agy`). All seven scenarios pass; the question probe passed on
gemini-4-hydrogen-medium; the headless-session compaction contract passed at
native defaults, and a separate resumed process recalled LANTERN-1230.

## Probe settings and provenance

- The executable under test is the machine's own install, brought to 1.6.5 by
  the nightly harness job before this run; the probe upgraded and reconfigured
  nothing. `hcn inspect antigravity --runtime` selected
  `/Users/kevin/.local/bin/agy` (1.6.5).
- One machine: the mini ran the seven and question captures, `models.txt`, the
  version-source snapshot and the compaction probe (capture root
  `.scratch/antigravity-reverify-1.6.5/`, git-ignored). `agy usage` showed
  two quota groups, "Gemini Models" and "Claude and GPT models". The reading
  kept after the runs shows 27% of the Gemini weekly limit and 94% of its
  five-hour limit remaining, and 100% of both Claude and GPT limits.
- Compaction was exercised at native defaults (no
  `AGY_CLI_AUTO_COMPACT_OVERRIDE`, no threshold override): one persistent
  `--input-format stream-json` session planted the marker, twenty-four inert
  20,000-word blocks were sent (the 1.5.21, 1.5.24 and 1.6.4 shape), and the
  checkpoint arrived on the twenty-third block. A separate resumed process
  answered exactly LANTERN-1230.
- One `step_update` checkpoint in state DONE normalized as `compacted`
  (duration 6.54 s, inside the 4.5-19 s band the hcn skill documents). As on
  1.5.9 through 1.6.4, the checkpoint record carries a `usage` object (the
  checkpoint's own model call: input 22,346, cache read 475,589, output 869);
  the decoder still deliberately reads no token counts from it, so
  `compactionReporting.tokens` stays false.
- The replacement was installed, not only triggered. The native store for
  the session (`brain/<id>/.system_generated/logs/transcript.jsonl`) holds one
  `CHECKPOINT` step from source `SYSTEM` in status `DONE` at step 47, whose
  content opens "# Resuming from a compaction" and carries the marker
  request. The model request after it carried 31,843 prompt tokens (fresh
  input plus cache read) where the one before it carried 475,588, and the
  later resumed process answered from a 53,148-token prompt.
  `test/knowledge/antigravity-evidence.test.ts` checks that drop in the
  1.5.24, 1.6.4 and 1.6.5 captures. The stored checkpoint content is
  truncated by the store, so the summary text itself was not read.
- The stream records keep the 1.6.4 shape: the set of scalar field paths
  across the new seven and question captures equals the set across the 1.6.4
  captures (31 paths each), the init record lists the same native tools, and
  the compaction and later-recall captures carry the same step types.
- 1.6.5's release notes say print and stream-json runs now emit response text
  "in fewer small chunks". The streaming scenario shows it: its capture holds
  three `step_update` records where 1.6.4's held four, and hcn's decoded
  token and message text are unchanged (`one two three`).
- The model roster is unchanged: `agy models` stdout (`models.txt`) is byte
  for byte the 1.6.4 capture, twenty-three slugs.

## Unchanged behaviour re-observed

- An unknown conversation id still fails before any session is created, for
  `--conversation`, `-r` and `--resume` alike: exit 1, a `result` record with
  status `ERROR`, `num_turns` 0, zero usage and the error
  `conversation "<id>" not found` (also printed on stderr as an `error:`
  line), which `resumeRefusalMatchers` classifies.
- `--effort` still accepts `none|low|medium|high|xhigh|max` (`agy --help`
  on 1.6.5, kept with the run evidence).
- `hcn run antigravity --access read` on gemini-4-hydrogen-medium read the
  workspace README and was refused both writes it was asked for: the run's
  native step log (`brain/<id>/.system_generated/logs/transcript.jsonl`)
  records `Permission denied for write_file(...)` and
  `Permission denied for command(echo WRITTEN > probe2.txt)`, each "Matches
  user-configured deny rule", and neither `probe.txt` nor `probe2.txt` exists
  in the workspace afterwards. No fixture holds that run.
- `hcn transcript read antigravity --id <id>` reads a 1.6.5 step log
  (status `complete`), and `hcn transcript ls --harness antigravity --cwd
  <workspace>` lists 1.6.5 headless runs once the native index has no
  uncheckpointed writes.

## What this anchor does not establish

- No native compaction failure was observed and none was forced.
- Synthetic fill proves no full-capacity, pending-accounting, or
  lossless-recall claim.
- The 1.6.5 change to cancellation of `--input-format stream-json` runs was
  not probed. The seven suite's kill-and-resume scenario, which passed,
  abandons a one-shot `--print` turn, not a stream-json session. hcn still
  declares no session interrupt for Antigravity.
- No permission, sandbox, or store surface beyond the read preset, the
  listing and the read above was probed; the 1.2.7 corpus still anchors those.
- The threshold override `AGY_CLI_AUTO_COMPACT_OVERRIDE` was not re-run; the
  1.5.24 record of it stands.

## Captured evidence

`seven.snapshot.json` and `questions.snapshot.json` are the smoke-suite
receipts. `version-source.snapshot.json` records the installed-version
observation. `fresh.ndjson`, `question.ndjson`, `compaction.ndjson` and
`later-recall.ndjson` are the raw native stream captures, byte for byte;
the init records list the harness's native tools only. The live probes
use synthetic data only. Old versioned fixtures remain intact.
