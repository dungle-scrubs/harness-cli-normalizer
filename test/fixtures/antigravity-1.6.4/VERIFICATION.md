# antigravity-1.6.4 verification

Status: Qualified anchor.

Captured 2026-12-25 against the installed Antigravity CLI 1.6.4
(`~/.local/bin/agy`). All seven scenarios pass; the question probe passed on
gemini-4-hydrogen-medium; the headless-session compaction contract passed at
native defaults, and a separate resumed process recalled LANTERN-1225.

## Probe settings and provenance

- The executable under test is the machine's own install, brought to 1.6.4 by
  the nightly harness job before this run; the probe upgraded and reconfigured
  nothing. `hcn inspect antigravity --runtime` selected
  `/Users/kevin/.local/bin/agy` (1.6.4).
- One machine: the mini ran the seven and question captures, `models.txt`, the
  version-source snapshot and the compaction probe (capture root
  `.scratch/antigravity-reverify-1.6.4/`, git-ignored). `agy usage` showed
  two quota groups, "Gemini Models" and "Claude and GPT models". The reading
  kept after the runs shows 98% of the Gemini weekly limit and 95% of its
  five-hour limit remaining, and 100% of both Claude and GPT limits.
- Compaction was exercised at native defaults (no
  `AGY_CLI_AUTO_COMPACT_OVERRIDE`, no threshold override): one persistent
  `--input-format stream-json` session planted the marker, twenty-four inert
  20,000-word blocks were sent (the 1.5.21 and 1.5.24 shape), and the
  checkpoint arrived on the twenty-third block. A separate resumed process
  answered exactly LANTERN-1225.
- One `step_update` checkpoint in state DONE normalized as `compacted`
  (duration 6.41 s, inside the 4.5-19 s band the hcn skill documents). As on
  1.5.9 through 1.5.24, the checkpoint record carries a `usage` object (the
  checkpoint's own model call: input 22,391, cache read 475,882, output 908);
  the decoder still deliberately reads no token counts from it, so
  `compactionReporting.tokens` stays false.
- The stream records keep the 1.5.24 shape: the set of scalar field paths
  across the new seven and question captures equals the set across the 1.5.24
  captures.
- The model roster is twenty-three slugs (`agy models` stdout in
  `models.txt`): the gemini-4-neon, gemini-4-carbon, gemini-helium and
  gemini-4-hydrogen generations (four effort slugs each, three for carbon),
  two orchestrator slugs and the two Claude model families (Opus 5.5 and
  Sonnet 5.5) at three efforts each. Against 1.5.24 the four gemini-helium
  slugs are new and gemini-pro-orchestrator-argon is gone. Display labels
  dropped the "4" (for example "Gemini Neon (High)"). The 1.5.24 twenty-slug
  roster stays in its fixture.
- `gemini-helium-medium` answered a live turn through
  `hcn run antigravity --model gemini-helium-medium` in a disposable
  workspace. The run's own native record (the `PLANNER_RESPONSE` step in
  `brain/<id>/.system_generated/logs/transcript.jsonl`) names
  `gemini-helium-medium` as the model. No fixture holds that run.

## Unchanged behaviour re-observed

- An unknown conversation id still fails before any session is created, for
  `--conversation`, `-r` and `--resume` alike: exit 1, a `result` record with
  status `ERROR`, `num_turns` 0, zero usage and the error
  `conversation "<id>" not found`, which `resumeRefusalMatchers` classifies.
- `hcn transcript read antigravity --id <id>` reads a 1.6.4 step log, and
  `hcn transcript ls --harness antigravity --cwd <workspace>` lists 1.6.4
  headless runs once the native index has no uncheckpointed writes.

## Observed, not adopted

- The native conversation index (`conversation_summaries.db`) carries a
  `non_top_level` column, and every headless run this probe started on 1.6.4
  has `non_top_level = 1` with no parent conversation and nesting depth 0.
  This matches the 1.6.4 note that unresumed headless runs are left out of
  native listings. hcn's listing decides child rows only from
  `parent_conversation_id` and `nesting_depth`, so it still lists these runs.
  Its mode stays `unknown`: using the column to report headless runs is left to
  the owner.

## What this anchor does not establish

- No native compaction failure was observed and none was forced.
- Synthetic fill proves no full-capacity, pending-accounting, or
  lossless-recall claim; the checkpoint summary lives in the brain store and
  was not inspected.
- No permission, sandbox, or store surface beyond the listing and read above
  was probed; the 1.2.7 corpus still anchors those.
- The release notes for 1.5.25 through 1.6.4 do not mention the gemini-helium
  slugs or the removed orchestrator slug.
- The threshold override `AGY_CLI_AUTO_COMPACT_OVERRIDE` was not re-run; the
  1.5.24 record of it stands.

## Captured evidence

`seven.snapshot.json` and `questions.snapshot.json` are the smoke-suite
receipts. `version-source.snapshot.json` records the installed-version
observation. `fresh.ndjson`, `question.ndjson`, `compaction.ndjson` and
`later-recall.ndjson` are the raw native stream captures, byte for byte;
the init records list the harness's native tools only. The live probes
use synthetic data only. Old versioned fixtures remain intact.
