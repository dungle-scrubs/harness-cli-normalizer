# Muse 1.5.5-R11585.1 verification, 2026-12-25

Observed evidence for the current shipped build, captured on the Mini by the
nightly harness update. Historical anchors (1.4.25-R9361.1, 1.4.24-R9131.1,
1.4.2-R4684.1, 1.4.1, 1.3.0, 1.1.1) remain in their own directories. The seven
native capability tripwires passed six applicable cases (persistent
one-process sessions are unsupported and skipped); the native question
tripwire passed; the compaction contract was re-established. All on
2026-12-25.

## Smoke suites

```sh
SMOKE_HARNESS=muse SMOKE_MODEL=muse-spark-1.3 SMOKE_CWD=/private/tmp/hcn-smoke-ws/muse-2026-12-25b SMOKE_CAPTURE_DIR=<evidence>/muse-155/seven-captures bun run smoke:seven
SMOKE_HARNESS=muse SMOKE_MODEL=muse-spark-1.3 SMOKE_CWD=/private/tmp/hcn-smoke-ws/muse-2026-12-25b SMOKE_CAPTURE_DIR=<evidence>/muse-155/questions-captures bun run smoke:questions
```

`6 pass, 1 n/a` and `1 pass` (question "Which environment should deplo..."),
the observedOn record transcribed into the descriptor.

The model moved from `muse-spark-1.3-contributor` to `muse-spark-1.3`. A first
run with the old model failed every live case: muse answered "model
`muse-spark-1.3-contributor` does not exist or you lack access", and
`--contributor-mode on` did not change that. `muse-spark-1.2-contributor`
fails the same way. Both contributor ids are still in the ACP model picker
but not in `muse exec --list-models`. Whether the cause is the account or the
release is not established.

`help.txt` and `exec-help.txt` changed from 1.4.25 only in prose: the
`openai-apply-patch` preset and the `mxp` command are gone, the
`--reasoning-effort` default text now names the Meta model's own default and
a tier saved in settings.json, and `--trust-workspace` now also starts MCP
servers. No flag hcn renders changed.

## Models

Muse 1.5.5 offers four ids hcn refused: `muse-wonder-1.0`, `muse-ember-1.1`,
`muse-ember-1.0` and `muse-spark-1.3`. The model catalog muse caches
(`model-catalog/*.json`, `reasoning_effort_variants`) lists `minimal` through
`max` for each, no `ultra`. Asked for `ultra` natively, muse prints
`reasoning effort ultra is not available (gate ultra_reasoning_effort is
closed); using xhigh` and runs xhigh, exit 0. hcn therefore lists the four
with `minimal`..`max` through `effortsByModel` and refuses `ultra` for them.
The catalog lists `muse-spark-1.2` up to `xhigh`; a native `max` turn on it
fails with API error 400 `reasoning_effort 'max' is not supported`. That
ladder predates this change and is left as it was.

The live matrix ran the built `dist/cli.js`. Model and effort come from native
records: the session log's `run.model.configured.model_id` and muse's own
stderr line `reasoning effort: <tier> (set by --reasoning-effort)`. The durable
log does not record the main turn's effort. Before the change, `hcn run muse
--model <id>` exited 2 with `unknown muse model` for all four ids, and a
direct native turn with each answered `OK`. After it, 40 live cases passed:

- 24 turns, one per id at each effort from `minimal` to `max`: exit 0, reply
  `OK`, the session log names the id, muse's stderr names the effort asked
  for, and no downgrade warning appears.
- 4 resumed turns at `medium`, one per id, on the first turn's session: the
  log gains a second `run.model.configured` with the same id.
- 8 refusals of `ultra`, new and resumed: exit 2 with the
  `minimal, low, medium, high, xhigh, max` ladder, and muse never spawned.
- 4 `--access read` runs asking for a file write, shell as the fallback: no
  file appeared, the native argv carried `--disable-write --disable-shell`,
  the session log's `capability_policy` context says filesystem writes and
  shell execution are disabled, and the log records no tool call.

## Native compaction

Session `01a2ab34-63b3-7d82-8924-83774cc58b51` (a seed turn and one 1800-line
file-read turn at soft 0.07 / hard 0.09, model `muse-spark-1.3`, run through the
hcn runner so the approval observer exercised the MSP helper live) holds, in
its durable log: a `soft_threshold_async` pre-turn candidate (status
`running`, then `superseded`), two succeeded `hard_threshold_blocking` mid-turn
candidates with `context_compaction_installed` records, and six failed
mid-turn candidates whose fallbacks are warning-severity and survive
(`can_continue: true`). A later process recalled the session codeword
`MARIGOLD-155` cleanly (`tool-history-recall.ndjson`). The strategy id and
fingerprint shape are unchanged from 1.4.25
(`prefix-extension-freeform-checkpoint-with-suffix/v2`,
`...;base=summary-preserved-suffix/v1;soft=0.0700;hard=0.0900;calls=2`).

The threshold base changed. On 1.4.25 the fractions multiplied the model
catalog's 1,007,997 tokens. On 1.5.5 they multiply 512,000: 0.07/0.09 resolved
to 35,840/46,080 (`compaction-records.snapshot.json`). A first read attempt at
0.02/0.04 refused to start because the 28,947-token startup estimate already
reached the 20,480 hard threshold. `threshold-failure.ndjson` pins the
failure side through the CLI: the resume with
`--context-compaction-soft-threshold 0.001 --context-compaction-hard-threshold 0.002`
refuses to start (`startup prompt estimate 29101 reaches hard threshold
1024`), exit 1, and hcn reports `failure` class `native` and `done` cause
`crash` with the native message. The message still names the catalog's
1,007,997 limit. The muse settings file sets no `provider_context_limit_tokens`.
No capture shows what produced the 512,000 base, so the cause is not
established.

Lowered thresholds prove the mechanisms; they do not prove full-capacity
behavior or lossless recall.

## MSP surface

`msp-missing-limit.ndjson`: `initialize` reports `serverInfo.version` 1.5.5
(schema fingerprint
`sha256:3021e84b1e324a9e5b68e24ad3434460aaee7c2c767f0bfe8fc862901f4b54d1`,
moved from 1.4.25's `6bf51806...`); `approval/listPending` answers empty; the
missing-limit `view/page` still refuses with `-32602`.

## Held-session view reads (issue #494)

The 1.4.25 split is gone. Every live `view/page` reply on a held session is a
`-32603` `view range read failed` internal error:

- the compacting read turn (`hcn-helper.ndjson`: 57 consecutive failures, all
  naming the held session);
- every held turn of the seven suite (raws in the evidence root,
  `seven-captures/02..16.ndjson`);
- a resumed session that has installed a replacement - the case 1.4.25
  served. `recall-helper.ndjson` is the helper of a second recall turn on the
  compaction session (8 failures). The first recall's stream,
  `tool-history-recall.ndjson`, holds no `compaction` event.

`msp-view-posthoc.ndjson`: a `muse serve` started after the session ended pages
the view successfully; the rebuilt projection carries the six failed
compaction pairs (`inProgress` plus terminal `failed`, `tokensBefore` 50,514
through 94,098). The two installs do not appear, as on 1.4.25.

`compactionReporting` stays `null`.

## Captures

Raw JSON captures remain native byte evidence. The only permitted redaction
is the operator's discovered agent configuration, and none was present in
these captures: the compaction probes passed `--no-foreign-personal-context`,
and muse stdout echoes no rules files. This was checked by hand and by
`scripts/check-capture-redaction.ts`. The seven and question captures come
from the 2026-12-25 runs of `bun run smoke:seven` and `smoke:questions`. The
identity event in `tool-history-recall.ndjson` echoes the descriptor at
capture time, not the current claim: it was taken through the CLI built before
the anchor moved, so its `escalation.observedOn` names 1.4.25 and
`muse-spark-1.3-contributor`.
Every file but `VERIFICATION.md` carries a capture receipt.
