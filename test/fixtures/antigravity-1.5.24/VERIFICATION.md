# antigravity-1.5.24 verification

Status: Qualified anchor.

Captured 2026-12-05 against the installed Antigravity CLI 1.5.24
(`~/.local/bin/agy`). All seven scenarios pass; the question probe passed on
gemini-4-hydrogen-medium; the headless-session compaction contract passed at
native defaults, and a separate resumed process recalled LANTERN-1205.

## Probe settings and provenance

- The executable under test is the machine's own install, already at 1.5.24
  for this refresh; no harness was upgraded or reconfigured by the probe.
  `hcn inspect antigravity --runtime` selected `/Users/kevin/.local/bin/agy`
  (1.5.24).
- One machine this time: the pro ran the seven and question captures,
  `models.txt`, the version-source snapshot and both compaction probes
  (capture root `.scratch/antigravity-reverify-1.5.24/pro/`). The 1.5.21
  anchor needed a machine split because the shared account's weekly quota had
  run out; this time `agy usage` reported 100% of the Gemini weekly limit and
  100% of the five-hour limit before the runs.
- The account plan changed since the 1.5.21 capture: `agy usage` now reports
  two quota groups, "Gemini Models" and "Claude and GPT models", and `agy acp`
  reports the tier "Google AI Pro" (`g1-pro-tier`). The 1.5.21 roster was
  captured on the free Individual plan.
- Compaction was exercised at native defaults (no
  `AGY_CLI_AUTO_COMPACT_OVERRIDE`, no threshold override): one persistent
  `--input-format stream-json` session planted the marker, twenty-four inert
  20,000-word blocks crossed the native threshold (the 1.5.21 shape), and a
  separate resumed process answered exactly LANTERN-1205. The session's own
  recall turn is not part of this capture; the contract's later-process
  recall is.
- One `step_update` checkpoint in state DONE normalized as `compacted`
  (duration 11.28 s). As on 1.5.9, 1.5.13 and 1.5.21, the checkpoint record
  carries a `usage` object (the checkpoint's own model call: input 22,331,
  cache read 494,441, output 930) - the decoder still deliberately reads no
  token counts from it, so `compactionReporting.tokens` stays false.
- The model roster is twenty slugs (`agy models` capture in `models.txt`):
  the gemini-4-neon, gemini-4-carbon and gemini-4-hydrogen generations
  (four effort slugs each for neon and hydrogen, three for carbon), the
  three orchestrator slugs, and the two Claude model families (Opus 5.5 and
  Sonnet 5.5) at three
  efforts each. The 1.5.21 four-slug free-plan roster stays in the 1.5.21
  fixture, and the 1.5.13 six-slug roster in that one.

## The threshold override, run separately

A second probe on the same day set the native threshold override
`AGY_CLI_AUTO_COMPACT_OVERRIDE=800K` for the probe process only (hcn has no
option for it; the spawn inherits the parent environment unchanged). With
that value the checkpoint arrived later than at native defaults - after
forty-five blocks instead of twenty-four, at a visibly larger fill - which
shows the native control works. That run's summary did not carry the planted
marker, so its later-process recall failed; it evidences the override only
and establishes no recall claim. A capture made with the override does not
establish the native default threshold.

## What this anchor does not establish

- No native compaction failure was observed and none was forced.
- Synthetic fill proves no full-capacity, pending-accounting, or
  lossless-recall claim; the checkpoint summary contents live in the brain
  store and were not inspected.
- No new permission, sandbox, or store surface was probed; the 1.2.7
  corpus still anchors those.
- The release notes for 1.5.22 through 1.5.24 do not explain the roster
  change: it follows the account plan, not a CLI release.
- The ACP `session/fork` method (1.5.23) was probed live over stdio JSON-RPC
  on a session this probe created: `initialize` advertises
  `sessionCapabilities.fork`, `session/fork` answered with a new session id
  and the forked session took a prompt immediately. That is evidence only;
  hcn gains no interface from it.

## Captured evidence

`seven.snapshot.json` and `questions.snapshot.json` are the smoke-suite
receipts. `version-source.snapshot.json` records the installed-version
observation. `fresh.ndjson`, `question.ndjson`, `compaction.ndjson` and
`later-recall.ndjson` are the raw native stream captures, byte for byte;
the init records list the harness's native tools only. The live probes
use synthetic data only. Old versioned fixtures remain intact.
