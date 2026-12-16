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
pi and 2 for cursor and antigravity (memory refused: issue #601). The resume id
is a UUID, except for cursor, which takes an SDK conversation id
(`agent-<uuid>`): without `--timeout`, a bare UUID gives cursor's separate
resume-id refusal instead of the memory refusal.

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

Between the first-pushed run and the base-control run, production was the
same and only the oracle changed. Recorded transitions, cause not assigned:

- survived, then killed: `inspect.ts` M158 (`command: "inspect"`), `refuse.ts`
  M35, M37, M38 (the `supported:` stderr line);
- killed, then survived: `refuse.ts` M4, M6 (`facet`, `supportedBy`), M24
  (`markJsonCrashStream(json)`), M25, M26 (the message and hint stderr lines),
  M52, M53 (`configKey`, `configScope`), and `vocabulary.ts` M182 (`id:
  effort`), M189 (`JSON.stringify(model)`).

Gap runs on the same production before this work, not kept with this record,
also moved between outcomes in `refuse.ts`.

Attribution as the gap check recorded it: the runner records the first law that
rejects a mutant and can stop there, so a recorded law is the first to reject,
not proof that no other law would. In the base-control run the gap check
recorded `preview refusal` for 18 mutants in `src/cli/inspect-session.ts`,
among them:

- M87 (line 163): the `Unsupported persistent session preview options` refusal
  call deleted. Before this law the refusal was unreached (PR #599's
  description lists it among that run's open gaps).
- M220 (line 291): the runtime record's stdout write deleted. The first-pushed
  run recorded another law for it; the base control check is what makes
  `preview refusal` reject it.

Not among those 18: M81 (line 162), the refusal condition forced false. The
first-pushed run recorded it under `preview refusal` (the review checked it),
the base-control run under `no progress`.

## Design grammar (trigger: three or more gaps in `inspectSessionRuntime`)

Preservation relation: named laws; this is a refinement (a new law), so no
existing law's allowed behavior changes. Parts and their witnesses: the base
kind (calibrations "writes nothing", "crashed", "refusal without the option
too"), the status (calibrations "renders --no-skills", "ignores --timeout"),
and the failure-then-done pair (the JSON refusal law's shape; a refusal with
exit 2 and no pair fails it). The `crashed` field, which reads the run with the
extra, is defensive: the "crashed" calibration corrupts the base run, which the
base kind already rejects, and the driver leaves no lines after a throw, so the
pair check already rejects a crashed refusal. Ablation over the calibrations:
without the base kind, "writes nothing", "crashed" and "refusal without the
option too" pass, so it is necessary. The status and the pair overlap: both
status calibrations also break the pair, so no calibration shows either one
necessary alone; the law states the exit status, so the check keeps both.
Without `crashed`, every calibration is still rejected. Adjacent forms: drive the launch beside the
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
supported pi native switch, is excluded. The check does not compare which
option a refusal names (issue #602). Until PR #605 the runtime half left out
cursor and antigravity (issue #601); the section below records that change.

## Revision for issue #601 (PR #605)

A strengthening of the adopted law inside its stated domain ("every session
harness"): the law sentence, authority, model, check and calibrations are
unchanged. The runtime grid now covers all five session harnesses, so the
limit that excluded cursor and antigravity is removed. Production change:
`useNativeMemory` in `src/cli/inspect-session.ts` no longer excludes
`--runtime`, so a cursor or antigravity runtime inspection with no memory
option resolves memory to the native default, as the argv preview and the
launch do. Base: main 1ad83ea.

Histories: 29 (the 19 refused argv cells and `--timeout 5` and `0` on the
runtime inspection of all five harnesses; cursor resumes `agent-<uuid>`).

Reach as the GREEN run's enumerated reach line reported it:

| State | Histories |
|---|---:|
| claude | 3 |
| codex | 7 |
| pi | 3 |
| cursor | 8 |
| antigravity | 8 |
| runtime timeout | 10 |
| native tail | 4 |

RED on unchanged production (1ad83ea plus the widened grid): the gap check's
baseline failed 4 of 370 preview tests, exactly `cursor --runtime --timeout 5`
and `0` and `antigravity --runtime --timeout 5` and `0`. The replay it printed
fails under `preview refusal` at checkpoint `exit`: the base without
`--timeout` refused memory, so it was not a runtime record. The run was then
stopped by its recorded PID during the mutation phase, so it establishes the
baseline failure only; its partial mutant lines are not used (correction from
the #606 review, which found the log continues past the baseline).

GREEN after the change: all three oracle files pass at baseline (preview 370
tests), 0 nondeterministic. Gap check: 2170 gaps (2173 in the base-control run
above).

Mutants, as the gap check recorded them (first law to reject, as above): the
three on the changed condition, M180 to M182 (`&&` to `||` and both `===` to
`!==`), are recorded killed under the framework's built-in `no progress` law. The memory lines after it, M183 to M211, are all killed.
The original defect, `!wantRuntime &&` restored, is the RED run.

Design grammar (trigger: three or more gaps in `inspectSessionRuntime`): the
function keeps 38 gaps, 30 unreached and 8 survived, on the same lines as the
list above (113-120, 123, 129, 151, 182, 188-196, 203-212, 250, 253, 300-304).
None is on the changed condition or the memory lines after it. The parts and
witnesses above are unchanged: the four new histories reuse the base kind,
status and pair fields. Those 38 belong to the law questions listed above, and
this change adds none.
