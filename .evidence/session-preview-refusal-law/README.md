# Session preview refusal law: evidence

Oracle `session-preview-refusals` in `test/oracles/preview.oracle.ts`, law
`preview refusal`. New law over production that already obeys it; no
production change. Base: main e9274fd. The record below is for the revision
that answers the first review (the base control check); the PR head names it.

## Law and authority

For every session harness, the session argv preview refuses (exit 2) each
option its launch refuses: cursor and antigravity refuse `--system-prompt`,
`--append-system-prompt`, `--no-skills`, `--no-extensions`,
`--no-instruction-files` and a native tail; the runtime inspection also refuses
`--timeout`. Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-16;
`docs/reference.md`, the session preview paragraph, lists the extras each
harness's session accepts.

## Probe (main e9274fd, `node dist/cli.js`, PATH at a missing directory)

For six extras across claude, codex, pi, cursor and antigravity (30 cells),
`inspect <h> --argv --mode headless-session <extra>` and `session <h> --json
<extra>` agree: the 19 cells the docs do not list as accepted exit 2 on both,
and the 11 accepted cells exit 0 on the preview and 1 on the launch (accepted,
then the spawn fails on the empty PATH). The independent review reproduced all
30. `inspect <h> --runtime --mode headless-session --resume <id> --timeout 5`
exits 2 for all five; the base without `--timeout` exits 0 for claude, codex and
pi and 2 for cursor and antigravity (memory refused: issue #601).

## Histories and reach

Enumerated, 25 histories: the 19 refused argv cells and `--timeout 5` and `0`
on the claude, codex and pi runtime inspection. Each runs the inspection
without the extra (the base control) and with it.

| State | Histories |
|---|---:|
| claude | 3 |
| codex | 7 |
| pi | 3 |
| cursor | 6 |
| antigravity | 6 |
| runtime timeout | 6 |
| native tail | 4 |

## Model and check

The model predicts, from the plan alone: the base is the inspection's own
well-formed record (argv for `--argv`, the `v: 1` `redacted-preview` record
with a non-empty argv for `--runtime`), the extra exits 2 with a failure then
done, and neither run crashed. The check compares those four fields.

## Calibrations (each rejected under `preview refusal`)

- a cursor preview that renders `--no-skills`
- a runtime inspection that ignores `--timeout`
- a runtime base inspection that writes nothing (added after review; the
  first check, which read only the base status, accepted it: RED, 2 of 366
  preview tests failed on that check)
- an argv base preview that crashed (added after review; RED as above)
- a refusal the preview gives without the option too

## Gap check

| Run | Preview tests | Gaps |
|---|---:|---:|
| e9274fd before this law (the #599 branch's last run, same production) | 334 | 2267 |
| law as first pushed (881b322) | 364 | 2168 |
| law with the base control check | 366 | 2173 |

The totals vary by a few between runs on unchanged production, all in
`src/cli/refuse.ts` refusal fields (`facet`, `hint`, `supportedBy`); runs on
unchanged code before this work showed the same variance there.

In the base-control run, `preview refusal` is the only law that kills 18
mutants in `src/cli/inspect-session.ts`, among them:

- M87 (line 163): the `Unsupported persistent session preview options` refusal
  call deleted. No law reached it before.
- M81 (line 162): the refusal condition forced false. Killed under
  `preview refusal` in the first-pushed run (the review checked it) and under
  `no progress` in the base-control run, which credits the first law to reject.
- M220 (line 291): the runtime record's stdout write deleted. The first push's
  check let this through on the base control; the base control check kills it.

## Design grammar (trigger: three or more gaps in `inspectSessionRuntime`)

Preservation relation: named laws; this is a refinement (a new law), so no
existing law's allowed behavior changes. Parts and their witnesses: the base
kind (calibrations "writes nothing", "crashed", "refusal without the option
too"), the status (calibration "renders --no-skills", "ignores --timeout"), the
failure-then-done pair (the JSON refusal law's shape; a refusal with exit 2 and
no pair fails it), crashed (calibration "crashed"). No part can be removed
without one of those passing. Adjacent forms: drive the launch beside the
preview and compare refusals directly (costs a spawn boundary in the oracle);
predict acceptance for the accepted cells too (a law change).

The 38 mutants of `inspectSessionRuntime` still alive belong to promises this
law does not make, each a law question for a later oracle:

- the parse-error refusal (lines 113-120);
- the mode guards (lines 123, 129), which the dispatcher in `inspect.ts`
  already decides before it calls this function;
- `--runtime` requires an explicit `--resume` (lines 188-196; documented in
  `docs/reference.md`) and the resume id shape (lines 203-212);
- the rethrow of errors that are not refusals (lines 151, 182, 304) and the
  config error refusal (lines 300-302);
- `--context-window` and the tool map on the runtime record (lines 250, 253).

## Limits

The grid is the documented support matrix for single extras: one spelling and
one synthetic value per extra, one unknown switch as the native tail, fresh
argv previews and one resumed runtime inspection, no user configuration. Other
inputs the launch refuses (an empty `--system-prompt`, `--setting-sources` on
codex, several extras at once) are outside it; an accepted extra, such as a
supported pi native switch, is excluded. The runtime half leaves out cursor and
antigravity (issue #601). The check does not compare which option a refusal
names (issue #602).
