# Session preview refusal fields: evidence

Oracle `session-preview-refusal-fields` in `test/oracles/preview.oracle.ts`, law
`refusal fields`. A new law with a production fix (issue #602). Base: main
a876c7a. Owned code: `src/cli/inspect-session.ts#inspectSessionRuntime`, and
through it the module table `ARGV_ONLY_OPTIONS`.

## Law and authority

For every session harness, the session argv preview refuses each of
`--system-prompt`, `--append-system-prompt`, `--no-skills`, `--no-extensions`,
`--no-instruction-files` and a native tail that its launch refuses with the
same issue, option and facet as the launch; the session runtime inspection
refuses `--timeout` and those five options with issue `unsupported-option` and
the option's canonical name, and a native tail with issue
`unsupported-passthrough`; each refusal exits 2 with a failure then done.
Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-16, issue #602: both
halves approved, the runtime shape chosen over keeping `invalid-option-value`
with an added option field. The first review found the approved wording ("every
option its launch refuses") wider than the fix: other refused options, such as
claude `--isolation` (launch option `isolation`) and cursor `--agent` (launch
`unsupported-option`, option `agent`), still refuse without the option. The
same day the law was narrowed to the six options; the rest is issue #607.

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
The driver records the exit status, each record's kind, whether the run
crashed, and the failure line's `issue`, `option` and `facet`, each as
`["present", value]` or `["absent"]`, so a missing field differs from every value
the line could carry, null, a number or the string "absent" included. The check compares all of them: on the 30 runtime-extra rows,
which `preview refusal` does not run, this law is the one that checks the exit
status and the failure-then-done pair. The base control stays with `preview
refusal`.

Calibrations, each rejected under `refusal fields`: a cursor refusal that names
no option; a discovery refusal with the wrong facet; a runtime timeout refusal
with the bad-value issue; a native tail refusal whose option is the number 42;
a native tail refusal whose option is the string "absent"; a runtime native tail
refusal with a null facet; a runtime refusal with the right fields that exits 0
and has no done record; an accepted extra (no failure line). The first version
of the check read only the first line's four fields; the review showed a
refusal with the right first line, status 0 and no done would pass it, and the
fix check showed a present "absent" string would pass the second version, which
read a missing field as that string. The presence pair and the calibrations
after the first three answer both (#606 review).

## RED and GREEN

RED on unchanged production (a876c7a plus the new property): the gap check's
baseline failed 57 of 436 preview tests. The 53 histories the probe predicted
fail under `refusal fields` at checkpoint `refusal`: codex's argv native tail,
cursor's and antigravity's six argv extras, and all 40 runtime rows. The other
4 are the calibrations bound to those histories, which need a history that
passes clean. The run was stopped by its recorded PID during the mutation
phase, so it establishes the baseline failure only; its partial mutant lines
are not used.

GREEN after the change: all three oracle files pass at baseline (preview 436
tests), 0 nondeterministic. Gap check: 2155 gaps (2170 at main a876c7a). After
the review strengthened the check (status, record kinds, field presence, two
more calibrations), the gap check ran again on the same production: preview
438 tests pass, 0 nondeterministic, 2155 gaps, and no mutant changed outcome
between the two runs. A second review round made the check record each field's
presence apart from its value and added the calibration for a present string
`"absent"`; the third gap run on the same production passes preview's 439
tests, 0 nondeterministic, 2155 gaps, and its 2844 mutant results match the
second run's key for key with no outcome changed.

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

## Other effects of the change

A native tail now reaches the launch's argv builder on every harness the
session argv preview runs for. On muse and opencode, which have no session
mode, `inspect <h> --argv --mode headless-session -- --native` now refuses with
`no-session-mode`, as `hcn session <h>` does, where it refused with
`invalid-option-value` before. At 508ecca, both views select the first launch refusal
among the #607 options in launch order. For example, both orders of
`--env K=V` and `--timeout 5` name `env` on Claude. When no option has
launch priority, the first unsupported option in argument order wins.

## Limits

The single-extra grid of `preview refusal` plus the six extras on the runtime
inspection, plus the sixteen spellings of issue #607 on both views, no user
configuration. Before #607, options outside the session preview's list with no
refusal of their own (`--isolation`, `--agent`, `--env` and the rest) refused
with `invalid-option-value` and no option; the revision below names them.
Options with their own refusal (`--closed`, `--setting-sources`) keep its fields and are
outside this grid. The combined cases below extend the original grid. The check
reads issue, option and facet; `supportedBy`, `hint` and the message wording
are outside this law.

## Revision for issue #607

Decision by Kevin Frilot, 2026-12-16, issue #607 ("All 14, add 3 names"):
every other option the session preview refuses names itself. Where every
session launch refuses the option, the preview uses the launch's issue and
option: `--sandbox`, `--write`, `--no-write`, `--shell`, `--no-shell`,
`--isolation`, `--resume-last`, `--env` and `--native-settings-fingerprint`,
all `invalid-option-value`. Where some launch takes it but no preview renders
it, `unsupported-option` and the name: `--skills`, `--agent`,
`--native-approvals`, `--max-steps`, `--extension`, `--stall` and
`--prompt-file`. The first version put `--skills` in the first group; the
review round below moved it. `RefusalOption` gains `env`, `stall` and `promptFile`, an
additive protocol change. At launch, `--env` gained option `env`, and
`--native-settings-fingerprint`, which `hcn session` refused unnamed as an
unknown flag, now refuses with option `nativeSettingsFingerprint`.

Probe before the change (main cfe9e21): all sixteen spellings, both views,
five session harnesses, refused with `invalid-option-value` and no option.
The launch probe, which tried `--skills` only with the unregistered name
`none`, found the ten spellings then taken as launch-refused refuse with the
option on every harness except `--env` and `--native-settings-fingerprint`,
both `invalid-option-value` with no option.

Histories: the grid adds each spelling on the argv view (base `session`) and
on a resumed runtime inspection of each of the five session harnesses, 160
histories, with three calibrations: a sandbox refusal that names no option, a
preview gap refused as a bad value, and a `--no-write` refusal named after its
spelling (`noWrite`) rather than the launch's `write`.

RED on unchanged production (cfe9e21 plus the widened property): the gap
check's baseline failed 163 of 602 preview tests, the 160 new histories and
the three calibrations bound to them. The run was stopped through its harness
task during the mutation phase; it establishes the baseline failure only.

First GREEN: 10 of 602 still failed, `--native-approvals` on both views of
every harness. `hcn inspect` parsed `--native-approvals` only beside
`--closed`, so a plain session preview failed to parse and the turn plan
refused it unnamed. The fix parses it for a session preview as well (mode
`headless-session` with `--argv` or `--runtime`); every other inspection parses
again without it and keeps the turn plan's refusal, which
`test/cli/session-option-names.test.ts` pins for `--argv`, `--capabilities`
and `--models`.

Second GREEN: all three oracle files pass at baseline (preview 602 tests,
1270 in all), 0 nondeterministic, 2155 gaps, the same count as #606. All 95
mutants on the new table and the naming logic (`inspect-session.ts` lines 86
to 130 and 190 to 222) are killed, and `inspectSessionRuntime` keeps the same
38 gaps listed above. Two new gaps sit in the `inspect.ts` gate: M34 (the
re-parse condition forced false, survived) and M42 (the re-parse, unreached).
They change only inspections other than the session preview, which no law
covers; the ordinary test above pins that behavior, and a law for it is a
question for the maintainer.

## Review of the option classifications

The first table classified `--skills` by an unknown skill name. A launch
accepts an empty selection and registered names. With the corrected oracle
against 0e0aa3c, 10 of 602 preview tests failed, one for each combination
of five session harnesses and two views. The failing Claude argv case used
`--skills none`. The production fix preceded this replay in a separate
checkout. The replay shows the oracle detects the old behavior.

At 508ecca, `pnpm test:oracles` passed all 602 preview tests and 1,270 tests
overall with zero nondeterministic results. It reported 2,161 gaps. Five
mutations in the comparator went unreached and one in the approval-channel
check survived. The single-option histories never compare two options.
The CLI tests separately exercise argument order and conflicting inspection
views. At that commit, the oracle did not prove either behavior.

## Combined flags and conflicting views

On 2026-12-16 the maintainer extended the refusal fields law to launch
priority and conflicting views. The model uses the launch priority list
and the harness's approval support. It checks both orders of 15 pairs on
both views of five harnesses (300 cases). Another 30 cases check the full
preflight evidence on conflicts. Two calibrations substitute argument order
for launch order or remove the approval evidence.

With this extension on 0e0aa3c, 152 of 934 preview tests failed. On the
corrected production code, 934 passed. The targeted gap check rejected
all five comparator mutations. Replacing optional access to the session
mode with direct access still survived because all five harnesses support
sessions. Adding Muse and OpenCode to the existing mode check with
`--native-approvals --env A=1` made that mutation fail too (936 tests).
The mode check requires exit 2 and leaves the specific refusal open.

The full gap check passed 1,604 tests twice with no nondeterministic
results. Of 2,934 mutations, 2,152 remained gaps. Comparing keys with
508ecca, no prior kill was lost. Nine more mutations failed the oracle,
including all six above, the two in the inspection gate and one in
`refuse.ts`. This check covers the selected pairs, not every combination.

### Checklist for the refusal fields extension at 99bd1a9 (ORC-012)

This record covers the enumerated histories in `test/oracles/preview.oracle.ts`.
Run `pnpm test:oracles` to reproduce the checks. The order of the production
fix and the skills replay remains a process exception as described above.

- ORC-001 and ORC-003. The opening law, property and model now agree on
  the two classes of option. The decisions for #602, #607 and #611 supply
  the authority. The old opening wrongly put skills in the first class.
  The correction came after the executable change.
- ORC-002 and ORC-011. The model selects the first applicable entry in the
  priority list. It imports no production ordering or descriptors. The CLI
  test independently compares the first refusal from launch and preview
  on reversed suffixes of the launch list. It projects issue and option,
  skips the different terminal records and checks that launch never spawns.
  The oracle checks preview termination separately. No claim covers repeated
  occurrences of one flag or all possible subsets.
- ORC-004. Both orders of env and fingerprint reconstruct the ordering
  defect. Without reversed cases a first-argument rule can pass. Without
  mode conflicts the parser can discard approval evidence. The grid retains
  every prior case and adds 15 distinct pairs in both orders and three
  conflict modes per view and harness. It excludes malformed values such
  as a missing argument to `--env` by constructing complete flag groups.
- ORC-005 and ORC-010. The driver awaits the source CLI dispatcher and
  captures stdout and status before restoring the streams and exit code in
  `finally`. The runtime wrapper restores PATH and removes its directory.
  A dispatch or decode error sets the crash observation. The refusal check
  compares status, all record kinds and the first record's fields, including
  preflight evidence on conflicts. No shrinker runs on this finite grid.
- ORC-006 and ORC-013. The two new calibrations trigger assertion failures
  at the refusal checkpoint for argument order and missing preflight evidence.
  With `--native-approvals --env A=1`, Claude reports env and Cursor reports
  nativeApprovals. Giving approvals unconditional priority fails on Claude.
  On Claude, adding `--models` to an argv preview with just native approvals
  changes a named unsupported option to an unnamed preflight refusal.
- ORC-007 and ORC-008 do not apply. The finite grid runs in full without
  random generation. Each invocation stands alone with no model state.
- ORC-009. The table maps CLI spellings to protocol names. Both write
  polarities map to write, both shell polarities to shell. The two presence
  tags distinguish an omitted field from an explicit null.
- ORC-014. The claim ends at CLI validation. No native provider supplies
  a premise about the refusal. The separate fake-peer test checks that an
  accepted registered skill reaches a launch, without claiming native behavior.
- ORC-015. The 549 enumerated refusal histories include 107 each on Claude
  and Pi, 111 on Codex and 112 each on Cursor and Antigravity. Counting
  the overlapping states in `reached` gives 490 generic options, 300 combined
  flags, 30 mode conflicts, 30 runtime extras, 10 runtime timeouts and nine
  native tails. The framework checks that each declared state is reached.
- ORC-016. Every new case uses the existing property driver and check.
  Standalone CLI tests remain in `test/cli/session-option-names.test.ts`.

The timeout case in #607 mixes an older runtime option with the new grid.
A separate built CLI probe used `inspect claude --json --mode headless-session
--runtime --resume 11111111-1111-4111-8111-111111111111` with `--timeout 5`
and `--env K=V` in both orders. Both gave `invalid-option-value` for `env`
followed by done. This pair is outside the 15 enumerated pairs.

## Retrospective proof for the review fixes

The skills correction preceded its failing replay. The combined-flag and
mode-conflict histories also came after the production fixes. The following
replay uses the HCN recovery rule and keeps that chronology explicit.

Run `pnpm test:oracles --only cli/inspect-session.ts:M64` on each revision
with only `test/oracles/preview.oracle.ts` supplied from `c1dc358`. Its Git
blob is `6bd4965d9c75a4e229a6dd10af48526eea92db3c`. Verify each production
tree with `git diff --exit-code HEAD -- src` and `git rev-parse HEAD:src`.
The selector limits mutation work. Compare the preview baseline, since
both commands exited zero even though the original baseline failed.

| Revision | Production tree | Preview baseline |
| --- | --- | --- |
| Original `0e0aa3c` | `8c97546004692948295c0874557f6d7507bdf334` | 152 of 936 failed |
| Fixed `c1dc358` | `1407978152627ca3a302bba7addaec47c94370d3` | 936 passed |

The first violation was `refusal fields` at `refusal` for Claude argv with
`--skills none`. Direct checks with `inspect claude --mode headless-session
--argv --json` also distinguish all three changes.

| Extra arguments | Original | Fixed |
| --- | --- | --- |
| `--skills none` | invalid-option-value, skills | unsupported-option, skills |
| `--native-settings-fingerprint abc --env A=1` | nativeSettingsFingerprint | env |
| `--models --native-approvals` | missing nativeApproval | preflight, not-attempted, not-submitted, request-refused |

The skills preview still requires an exact issue and option. The new issue
reflects the accepted empty and registered selections. The CLI grid restores
the original unknown-skill launch checks for all five harnesses, including
no spawn or SDK call. The oracle retains the original single-option grid,
termination checks and calibrations. The full gap results above apply to the
same production and oracle. This proof does not settle harness-specific
priority for `--agent`.

## Codex and Cursor agent priority

On 555e6b6, a fake Codex binary and the Cursor SDK fixture showed the same
mismatch. With `--max-steps 3 --agent helper`, launch refused `agent` before
any spawn or SDK call. Both session previews named `maxSteps`. Reversing
the flags made all three name `agent`. The approved rule gives statically
unsupported agents priority after the shared launch checks. A launch may
still reject a value such as an unknown skill before it reaches this check.

The extended oracle failed 9 of 977 tests on unchanged 555e6b6 production
before the fix. All 977 passed after it. The regression in
`test/cli/session-option-names.test.ts` compares launch and both views with
each flag order, asserting exit 2, the exact issue and option, and no spawn
or SDK call.

### ORC-012 update to the checklist above

The model names the two harnesses independently of production descriptors.
The existing pair grammar now includes agent with isolation and with native
approvals, bounding the new priority from above. The calibration substitutes
`maxSteps` for `agent` on Cursor. No states, observations or checks were
removed. The 17 pairs in both orders and both views across five harnesses
give 340 combined cases. Of 589 histories, 115 each cover Claude and Pi,
119 Codex and 120 each Cursor and Antigravity. The generic option count is
530. All other state counts and the earlier limits are unchanged.

The gap check passed 1,645 tests across all three files with no
nondeterminism. Of 2,931 mutations, 779 were killed. All nine new keys in
`inspect-session.ts` were killed. Twelve old keys disappeared with the
ranking code. All shared keys kept their outcomes, including the 2,152 gaps
and the existing timeout in `session-json.ts` at M347.

## Plain agent pairs and closed controls after e27ca16

The earlier rule missed launch checks for prompts and discovery. With
`--agent helper` on a plain session, launch and both previews must name the
same unsupported option in either order for these pairs.

| Other flag | Codex | Cursor |
| --- | --- | --- |
| `--no-skills` | discovery, skills | discovery, skills |
| `--no-extensions` | discovery, extensions | discovery, extensions |
| `--no-instruction-files` | discovery, instructionFiles | discovery, instructionFiles |
| `--append-system-prompt test` | appendSystemPrompt | appendSystemPrompt |
| `--system-prompt test` | agent | systemPrompt |
| `--timeout 5` | agent | agent |
| `--max-steps 3` | agent | agent |

The first six rows produced 96 fixture observations. Each harness ran
both orders at launch, in the argv preview and in the runtime preview
with and without a valid resume ID. All exited 2 without starting Codex
or calling the Cursor SDK. Each group agreed after the fix. The max steps
row retains its separate regression. These comparisons cover static flag
support. At this revision both previews reported `agent` for `--skills none`.
The later Cursor decision below supersedes that result.
In the empty fixture registry launch instead reports `invalid-option-value`
for `skills` in both orders. The oracle tests only preview behavior there.

Closed sessions keep the behavior of 555e6b6. With max steps and agent,
the argv preview names the first one supplied. Runtime refuses closed mode
itself. The same eight CLI cases passed on 555e6b6, failed four times at
e27ca16 (max steps first on both harnesses and runtimes), then passed with
the fix.

### ORC-012 update for prompt and discovery pairs

Before changing production the extended oracle failed 74 of 1,085 tests
at e27ca16. The nine earlier refusals each distinguish two orders, two
views and two resume states. Two more cases catch the closed argv regression.
All 1,085 passed after the fix. The model uses the independent acceptance
table for prompt and discovery support. The existing wrong-agent
calibration and all previous cases remain. Always preferring prompt flags fails the
Codex replacement prompt control. Always preferring agent fails the nine
earlier refusals.

The 108 added histories comprise 96 cases for the first six rows, eight
resumed max steps cases and four closed argv cases. The 697 histories now
include 173 on Codex and 174 on Cursor. Other harness counts are unchanged.
Overlapping states include 448 combined flags, 542 generic options, 70
runtime extras and 18 runtime timeouts. The mode conflict and native tail
counts stay unchanged. The existing driver, exact observations and state
checks still apply. The oracle covers selected pairs only.

The full run passed 1,753 checks with no nondeterminism. Of 2,949
mutations, 797 were killed, including all 42 new keys. The 2,152 gaps
include the existing M347 timeout in session-json.ts.

## Static launch refusals before named agents

At d69c5a5, both Codex and Cursor launched with a synthetic
`--agent helper -- --native-flag` request refused the native tail before
spawn. Both previews instead named `agent`. The revised preview passes
the agent to the launch builder after the shared checks. A valid resume
does not skip those checks. No registry or remote probe supplies the
model's expected fields.

Fixture probes also covered the six permission switches, setting sources,
provider, context window, memory, effort and unknown model. With multiple
discovery switches, instruction files precede extensions and extensions
precede skills. Tool discovery precedes the other discovery switches.
The Codex session rejects setting sources before a native tail. Cursor
accepts the user setting source and rejects that tail. A bare Cursor UUID
fails the SDK identity check before either.

### ORC-012 update for static checks

The expanded oracle failed 228 of 1,569 preview checks on unchanged
d69c5a5, starting with Codex tool discovery. After the fix all 1,569
passed. The model records the fixture outcomes independently of the argv
builder. The grid includes both views with and without a valid resume,
both orders for ordinary flags, and a trailing native tail after the
separator. Cursor identity controls use a bare UUID. Malformed questions,
timeout, effort and model values exercise earlier refusals. Unknown skill
names remain a preview-only assertion. The model makes no assertion about
the wording of diagnostics, live model availability or registry contents.

The 484 additional histories use the same observation and state checks.
They bring the refusal grid to 1,181 histories with 413 on Codex and 418
on Cursor. The overlapping combined and generic counts are 932 and 1,026.
The dedicated single-tail state still counts nine histories. Mixed tails
are counted under agent combinations. The earlier calibrations remain.

All 2,237 oracle checks passed. The gap check killed 814 of 2,953
mutations and reported 2,139 gaps, down from 2,152. Of the new keys, 66
were killed. The remaining key removes the unchanged optional tool map
from the builder call. This configuration-free grid does not reach it
(previously M262 at line 343, now M266 at line 345 in inspect-session.ts).

## Competing invalid values

A probe of b09d74c showed that Codex and Cursor launch named `timeout`
for `--agent helper --max-steps bad --timeout bad` in either order of the
two malformed options. Both previews named `maxSteps`. With an invalid
question mode as well, launch named `questions`. The session and agent
preview now share question and timeout parsing before spawn options.
Launch and preview agree on the synthetic cases without a spawn or SDK call.

### ORC-012 update for validation order

Before editing production, the expanded oracle failed 32 of 1,633 checks
on 5483db1, which has the same production and test trees as b09d74c.
All 1,633 passed after the fix. The 64 extra histories cover an invalid
max step count alone, both orders with an invalid timeout, and a competing
invalid question mode. Each runs with the agent at either end, both views,
two resume states and both harnesses. The model derives answers from
the input flags. The 484 preceding histories retain their inputs and no
longer carry expected fields. A model that prefers the first malformed
argument misses the reverse-order checks.

The 1,245 histories now include 445 on Codex and 450 on Cursor. Combined
and generic counts are 996 and 1,090. All other state counts, exact field
checks, calibrations and limits are unchanged.

The full gap run passed 2,301 tests and killed all 13 new keys. Overall,
821 of 2,961 mutations were killed. Of the 2,140 gaps, one changed outcome
outside this work. The unchanged Claude selection oracle did not detect
removing the model from an unknown-effort diagnostic in vocabulary.ts
(M189). A focused run confirmed the gap. Four earlier runs recorded a
kill for "no progress". This record makes no claim of coverage for that
diagnostic. After clarifying the valid timeout wording in the law, the
focused M215 run passed all 1,633 preview checks and killed the mutation
that removes the shared control check.

## Overlapping permissions and configuration controls

For each harness, 20 synthetic launches and their argv previews agreed on
the ten permission pairs in both orders. Explicit tool lists precede tool
discovery. Adding those pairs to the agent grid revealed a model defect.
It preferred tool discovery over both include and exclude lists, causing
64 failures in 1,953 preview checks. The corrected model passed all 1,953
checks without a production change. Both agent positions, views and resume
states add 320 histories. The 1,565 refusal histories now include 605 on
Codex and 610 on Cursor. Combined and generic counts rise to 1,316 and
1,410. Other counts and the exact comparison are unchanged.

The CLI tests also distinguish the earlier configuration reads. A fixture
with an unknown key in either the user or project file returns
`config-invalid` in the control preview. With an unsupported named agent
the preview must refuse the agent before reading either file. The same
four tests failed at b09d74c and passed at 8e668d3. These are ordinary CLI
regressions outside the configuration-free oracle.

## Cursor skill selection before agent

At 0a89cd7, a fake Cursor SDK and a registry containing the directory
`sample` reproduced the mismatch. With `--agent helper --skills sample`,
launch refused `skills` and the argv preview refused `agent`. Neither called
the SDK. Both refused `agent` for `--skills=`.

The maintainer approved a static check in both plain previews. Cursor
refuses nonempty selections before agent, even for an unknown name.
Launch still checks the registry and can return `invalid-option-value`
instead. Codex supports selection and still refuses the agent.

The new grid adds 52 histories per harness across views, argument orders
and fresh or resumed sessions. It covers blank and comma-separated lists,
a named skill, and overlaps with discovery, native arguments and provider.
The native tail stays last. Of 2,057 preview checks, 28 failed before
the fix and all passed afterward. The 1,669 refusal histories include
657 on Codex and 662 on Cursor. Combined flags now cover 1,420 histories
and generic options cover 1,514. Field comparisons are unchanged.

### Skill selection against model and effort validation

Two additional overlaps distinguish the skill check from the model and
effort checks that follow it. With a registered `sample`, Cursor refused
`skills` before an unknown model at launch and in both previews. Codex
supports selection, so the model or effort refusal still wins.

With the expanded oracle over an archive of 0a89cd7, 44 of 2,089 checks
failed. The 16 additional failures were the two Cursor overlaps in both
orders and views, with and without resume. The same oracle passed all
2,089 against 857f774 with the M215 selector. These 32 histories bring
the total to 1,701, including 673 on Codex and 678 on Cursor. Combined
and generic counts are 1,452 and 1,546.

A synthetic parent registry containing a directory called `none` broke
nine of eleven selected CLI tests. Both fixtures now use the temporary
home's registry unless a test supplies its own. All eleven passed with
the same parent registry. No change to launch was needed.

## Malformed max steps in plain previews

At 2847a7a, the CLI fixture ran `session <h> --json --max-steps bad` and
both `inspect <h> --mode headless-session` views with the same flags for
each of the five harnesses. Launch returned `invalid-option-value` and
both previews returned `unsupported-option`. All reported `maxSteps` and
exited 2 without spawning. After the fix all 15 returned the launch issue.

The approved rule applies when the preview selects max steps. The launch
parser rejects nonfinite numbers. The grid checks `bad`, `Infinity` and
`1e999` against finite controls `1` and `10000`. It also checks that
`--env` retains priority and that the first flag wins against `--stall`
in either order. Both views run fresh and with valid resume IDs.
Closed Codex and Cursor argv previews keep their previous classification.

The first run placed new inputs ahead of an existing calibration and
failed that calibration along with 60 product cases. Appending the
inputs preserves the original calibration. With both stall orders added,
80 of 2,251 checks failed on unchanged production and all passed after
the fix. The 162 new histories bring the total to 1,863. Codex covers 706
and Cursor 711. Combined flags cover 1,512 and generic options 1,708.

### Identity and selection controls

With a named agent, conflicting ID aliases and IDs outside the harness
grammar precede control validation. A bare Cursor UUID passes that grammar,
so malformed questions, timeout or max steps win before the SDK rejects
the ID. The fixture also confirmed that the final skill selection wins
when repeated. Cursor treats `--skills=sample` like `--skills sample`.

The added histories exposed 64 errors in the earlier model across 2,411
checks. It missed 16 conflicting aliases, 32 malformed IDs and 16 joined
selections. The model now checks for a character outside commas and
whitespace in the last selection, independently of the renderer's list
parser. The 160 additional histories bring the total to 2,023, including
770 on Codex and 807 on Cursor. Combined and generic counts are 1,672
and 1,868. The product code stayed unchanged for these controls.

### Joined options and numeric boundaries

The synthetic CLI checks confirmed that joined ID aliases conflict and
that a native tail can contain text such as `--native-approvals` without
requesting HCN approvals. Adding those histories and joined numeric
values exposed 108 model errors in 2,655 checks. The previous model
missed 16 alias conflicts and 60 malformed joined values, and interpreted
32 native arguments as HCN flags.

The model now stops at the separator and reads joined and detached
values. Finite controls include zero, negative and fractional numbers,
an empty value and 10001. A calibration rejects imposing a 10000 ceiling
on the preview parser. All 2,656 focused checks passed on unchanged
production. The 244 histories bring the total to 2,267, including 838 on
Codex and 875 on Cursor. Combined and generic counts are 1,736 and 2,112.

### Flag-like prompt text and malformed agent options

For 25 synthetic inputs per harness with a named agent, Codex and Cursor
launch and both plain previews agreed on the refusal issue and option.
The CLI consumed `--native-approvals` as the text after `--prompt`.
A nonfinite max step count preceded the agent on both harnesses.
Codex rejected an empty replacement prompt as an invalid value, while
Cursor rejected the unsupported option.

The previous model failed 280 of 3,088 checks with the additional
histories. It now separates prompt text from flags, shares the numeric
boundary between both max step grids and distinguishes unsupported
options from invalid values on the fixture inputs. All 3,088 focused
checks passed without a production change. The 432 new histories bring
the total to 2,699, including 1,054 on Codex and 1,091 on Cursor.
Combined and generic counts are 2,168 and 2,544.

### Context, provider and setting sources

With an unsupported agent, Codex and Cursor both refuse a bad context
window before the provider. Codex reports an invalid value and Cursor
reports an unsupported option. Cursor rejects duplicate setting sources,
including duplicates after trimming. The CLI fixture checked both
previews and launch with synthetic values.

The additional grid covers all six pairs of model, effort, context and
provider refusals in both orders, context boundaries, setting sources and
prompt conflicts. The prior model failed 56 of 3,472 checks, including
32 context and provider overlaps and 24 duplicate selections. The 384
new histories bring the total to 3,083, including 1,246 on Codex and
1,283 on Cursor. Combined and generic counts are 2,552 and 2,928.
The 10001 calibration now selects only a standalone max steps history.
