# Session preview refusal fields: evidence

Oracle `session-preview-refusal-fields` in `test/oracles/preview.oracle.ts`, law
`refusal fields`. A new law with a production fix (issue #602). Base: main
a876c7a. Owned code: `src/cli/inspect-session.ts#inspectSessionRuntime`, and
through it the module table `ARGV_ONLY_OPTIONS`.

## Law and authority

For every session harness and every option its launch refuses, the session
argv preview refuses with the same issue, option and facet as the launch; a
session runtime inspection refuses an option the launch accepts (`--timeout`,
the system prompts, the discovery flags) with issue `unsupported-option` and
the option's canonical name, and a native tail with issue
`unsupported-passthrough`. Decision by Kevin Frilot (GitHub dungle-scrubs),
2026-12-16, issue #602: both halves were approved as stated, the runtime shape
chosen over keeping `invalid-option-value` with an added option field.

## Probe (main a876c7a, `node dist/cli.js`, PATH at a missing directory)

Before the change, over the six extras of the refusal grid (`--system-prompt`,
`--append-system-prompt`, `--no-skills`, `--no-extensions`,
`--no-instruction-files`, a native tail) on the five session harnesses:

| Input | Preview refusal | Launch refusal |
|---|---|---|
| claude, pi, codex extras the launch refuses, except codex's native tail | same issue, option and facet as the launch | |
| codex native tail | `invalid-option-value`, no option | `unsupported-passthrough` |
| cursor and antigravity, all six | `invalid-option-value`, no option | `unsupported-option` with option and facet, or `unsupported-passthrough` for the tail |
| runtime `--timeout`, all five harnesses | `invalid-option-value`, no option | (the launch accepts it) |

After the change the same probe finds no difference between preview and launch
in the 30 argv cells (refused cells carry equal fields; accepted cells give an
argv on the preview and start on the launch), and the runtime refusals carry
`unsupported-option` with `timeout`, `systemPrompt` or `discovery` and its
facet, and `unsupported-passthrough` for a tail.

## Histories and reach

Enumerated, 59 histories: the 29 of `session-preview-refusals` (19 refused argv
cells and `--timeout 5` and `0` on each harness's runtime inspection) plus the
six extras on a resumed runtime inspection of each of the five harnesses. Reach
as the GREEN run reported it:

| State | Histories |
|---|---:|
| claude | 9 |
| codex | 13 |
| pi | 9 |
| cursor | 14 |
| antigravity | 14 |
| runtime extra | 30 |
| runtime timeout | 10 |
| native tail | 9 |

## Model and check

The model is one table from the refused option to the fields: the launch's
refusal of each extra (`systemPrompt`, `appendSystemPrompt`, `discovery` with
facet `skills`, `extensions` or `instructionFiles`; a native tail
`unsupported-passthrough` with no option) and `timeout` for the runtime
inspection. Neither the harness nor the view enters it: the launch refuses an
extra in the same vocabulary on every session harness without it, and the
runtime inspection uses the launch's names. The table rows for the extras are
the launch's refusals as probed above, which the law names as the authority.
The driver reads `kind`, `issue`, `option` and `facet` from the reply's first
line; the check compares the four. Exit status, the failure-then-done pair and
the base control stay with `preview refusal`.

Calibrations, each rejected under `refusal fields`: a cursor refusal that names
no option; a discovery refusal with the wrong facet; a runtime timeout refusal
with the bad-value issue; a native tail refusal that names an option; an
accepted extra (no failure line).

## RED and GREEN

RED on unchanged production (a876c7a plus the new property): the gap check's
baseline failed 57 of 436 preview tests. The 53 histories the probe predicted
fail under `refusal fields` at checkpoint `refusal`: codex's argv native tail,
cursor's and antigravity's six argv extras, and all 40 runtime rows. The other
4 are the calibrations bound to those histories, which need a history that
passes clean. The run was stopped by its recorded PID after the baseline, so
it holds no mutant results.

GREEN after the change: all three oracle files pass at baseline (preview 436
tests), 0 nondeterministic. Gap check: 2155 gaps (2170 at main a876c7a).

## Mutants

On the changed lines (the unsupported filter, the tail and the refusal, lines
158 to 180) every mutant is killed. `refusal fields` is the first law to reject
M90, M91, M93, M94, M97 and M98 (the named-option lookup and the issue choice);
`preview refusal`, `launch arguments`, `bounded work` and `no progress` take the
rest. All 15 mutants of `ARGV_ONLY_OPTIONS` (each entry and each option and
facet value) are killed.

## Design grammar (trigger: three or more gaps in `inspectSessionRuntime`)

The function keeps 38 gaps, 30 unreached and 8 survived, on the lines that
`.evidence/session-preview-refusal-law/README.md` lists with their law
questions (the parse-error refusal, the mode guards, `--runtime` needing a
resume id and the id shape, the rethrow of errors that are not refusals and the
config error refusal, `--context-window` and the tool map). None is on the
changed lines. The new law adds one observation (the refusal's fields) and one
table; it does not change an existing law's allowed behavior. Parts and
witnesses: `kind` (calibration "an accepted extra"), `issue` ("bad-value
issue"), `option` ("names no option", "names an option"), `facet` ("wrong
facet"). Adjacent form: drive the launch beside the preview and compare the two
refusals directly, which needs the session launch in the driver.

## Limits

The single-extra grid of `preview refusal` plus the six extras on the runtime
inspection, no user configuration. `--env`, several refused options at once and
options outside the six extras are outside it; an unsupported option outside
the table still refuses with `invalid-option-value` and no option. The check
reads issue, option and facet; `supportedBy`, `hint` and the message wording
are outside this law.
