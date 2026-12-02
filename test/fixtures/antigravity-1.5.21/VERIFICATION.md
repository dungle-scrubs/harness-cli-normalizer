# antigravity-1.5.21 verification

Status: Qualified anchor.

Captured 2026-12-02 against the installed Antigravity CLI 1.5.21
(`~/.local/bin/agy`, free Individual plan). All seven scenarios pass; the
question probe passed on gemini-4-hydrogen-medium; the headless-session
compaction contract passed; a later process recalled
LANTERN-1521-DEC02-7731.

## Probe settings and provenance

- The executable under test is the machine's own install, already at 1.5.21
  for this refresh; no harness was upgraded or reconfigured by the probe.
  `hcn inspect antigravity --runtime` selected `/Users/kevin/.local/bin/agy`
  (1.5.21).
- Machine split: the seven and question captures, `models.txt` and the
  version-source snapshot are the pro's own runs (2026-12-02, capture root
  `.scratch/antigravity-reverify-1.5.21/pro/`). The compaction session and
  its later-process recall are the mini's post-sign-in verification run the
  same morning (raws copied to
  `.scratch/antigravity-reverify-1.5.21/pro/mini-verify-post-signin/`, with
  its own `VERIFY-FINDINGS.md` and `compaction-summary.json`): the two
  machines share one account and the same 1.5.21 install, and the init
  record's 60-tool list is byte-identical on both.
- Why the split: the pro re-ran compaction at the 1.5.13 fourteen-block
  shape and the session completed all sixteen turns cleanly with no
  checkpoint (kept at `.scratch/.../pro/compaction-14blocks-miss/`) - the
  gemini-4-hydrogen generation needs more fill than gemini-3.8 did. The
  pro's thirty-block escalation then failed on the shared account's quota
  ("Individual quota reached", HTTP 429, resets ~2026-12-08; kept at
  `.scratch/.../pro/compaction/`), so the passing compaction evidence is
  the mini's twenty-four-block native-defaults run.
- Compaction was exercised at native defaults (no
  `AGY_CLI_AUTO_COMPACT_OVERRIDE`, no threshold override; agy 1.5.15+
  exposes that variable but this anchor deliberately does not use it): one persistent
  `--input-format stream-json` session planted the marker, twenty-four
  inert 20,000-word blocks crossed the native threshold, and a separate
  resumed process answered exactly LANTERN-1521-DEC02-7731. The session's
  own recall turn is not part of this capture; the contract's
  later-process recall is.
- One `step_update` checkpoint in state DONE normalized as `compacted`
  (duration 8.95 s). As on 1.5.9 and 1.5.13, the checkpoint record carries
  a `usage` object (input 21,543 / output 866 / cache read 475,171 /
  total 22,409) - the checkpoint's own model call; the decoder still
  deliberately reads no token counts from it, so `compactionReporting.
  tokens` stays false.
- The free-plan model roster is four slugs (`agy models` capture in
  `models.txt`): gemini-4-hydrogen-high/-xhigh/-medium/-low. The gemini-3.8
  generation, claude-sonnet-4-6, claude-opus-4-6-thinking and
  gpt-oss-120b-medium are gone; the 1.5.13 six-slug roster stays in the
  1.5.13 fixture.

## What this anchor does not establish

- No native compaction failure was observed and none was forced.
- Synthetic fill proves no full-capacity, pending-accounting, or
  lossless-recall claim; the checkpoint summary contents live in the brain
  store and were not inspected.
- The pro did not itself reproduce the compaction trigger; the quota wall
  (above) prevented it. The trigger is evidenced by the mini's run, and
  the pro's fourteen-block clean miss corroborates that the threshold
  moved up with the model change.
- No new permission, sandbox, or store surface was probed; the 1.2.7
  corpus still anchors those.

## Captured evidence

`seven.snapshot.json` and `questions.snapshot.json` are the smoke-suite
receipts. `version-source.snapshot.json` records the installed-version
observation. `fresh.ndjson`, `question.ndjson`, `compaction.ndjson` and
`later-recall.ndjson` are the raw native stream captures, byte for byte;
the init records list the harness's native tools only. The live probes
use synthetic data only. Old versioned fixtures remain intact.
