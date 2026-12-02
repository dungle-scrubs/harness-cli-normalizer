# Muse 1.4.25-R9361.1 verification, 2026-12-02

Observed evidence for the current shipped build. Historical anchors
(1.4.24-R9131.1, 1.4.2-R4684.1, 1.4.1, 1.3.0, 1.1.1) remain in their own
directories. The seven native capability tripwires passed six applicable
cases (persistent one-process sessions are unsupported and skipped) on
2026-12-02; the native question tripwire passed the same day. The
compaction contract was re-established on 2026-12-02.

## Smoke suites

```sh
SMOKE_HARNESS=muse SMOKE_MODEL=muse-spark-1.3-contributor SMOKE_CWD=/tmp/hcn-smoke-ws/muse-2026-12-02 SMOKE_CAPTURE_DIR=<evidence>/muse/seven-captures bun run smoke:seven
SMOKE_HARNESS=muse SMOKE_MODEL=muse-spark-1.3-contributor SMOKE_CWD=/tmp/hcn-smoke-ws/muse-2026-12-02 SMOKE_CAPTURE_DIR=<evidence>/muse/questions-captures bun run smoke:questions
```

`six pass, one n/a (no session mode)` and `1 pass` (question
"Which environment should deplo..."), the observedOn record transcribed
into the descriptor. `muse --help` and `muse exec --help` are byte
identical to the 1.4.24 captures (help.txt, exec-help.txt here).

## Native compaction

Session `01a234b5-bc2a-7eb0-8c34-a1c64d3020fc` (seed + one 1800-line
file-read turn at soft 0.02 / hard 0.04, model
muse-spark-1.3-contributor, run through the hcn runner so the approval
observer exercised the MSP helper live) holds, in its durable log: a
`soft_threshold_async` pre-turn candidate (status `running`, then
`superseded` - "hard threshold reached before background compaction
installed"), two succeeded `hard_threshold_blocking` mid-turn candidates
with `context_compaction_installed` records, and two failed mid-turn
candidates (`no_progress_exhausted`) whose fallbacks are
warning-severity and survive (`can_continue: true`). A later process
recalled the session codeword `MARIGOLD-1425B` cleanly
(`tool-history-recall.ndjson`).

The strategy id moved on 1.4.25:
`prefix-extension-freeform-checkpoint-with-suffix/v2` (config
fingerprint `...;base=summary-preserved-suffix/v1;soft=0.0200;hard=0.0400;calls=2`)
where 1.4.24 recorded `summary-preserved-suffix/v1`. The threshold
resolution rule is unchanged: 0.02/0.04 multiply the effective context
limit - the model catalog's 1,007,997 tokens - resolving to
20,159/40,319 (`compaction-records.snapshot.json`). `threshold-failure.ndjson`
pins the same rule on the failure side: the resume with
`--context-compaction-soft-threshold 0.001 --context-compaction-hard-threshold 0.002`
refuses to start (`startup prompt estimate 25694 reaches hard threshold
2015`, effective limit 1,007,997), exit 1, and hcn reports `failure`
class `native` and `done` cause `crash` with the native message.

Lowered thresholds prove the mechanisms; they do not prove
full-capacity behavior or lossless recall.

## MSP surface

`msp-missing-limit.ndjson`: `initialize` reports `serverInfo.version`
1.4.25 (schema fingerprint
`sha256:6bf518067b065a503ea7d4f081a44fc056b532cf4b362a1894024863b25fb2aa`,
moved from 1.4.24's `b7fb9137...`); the handshake still requires the
client-to-server `initialized` notification before any call is served;
`approval/listPending` answers empty; the missing-limit `view/page`
still refuses with `-32602`.

## Held-session view reads (issue #494)

The 1.4.24 finding splits on 1.4.25 into two behaviors:

- **During a turn with compaction in flight, every live `view/page`
  reply is still a `-32603` `view range read failed` internal error**
  (`hcn-helper.ndjson`: 45 consecutive failures, all naming the held
  session). The seven suite's helper captures show the same error on
  every held fresh-session turn and every held resume of a session that
  never installed a replacement (raws in the evidence root,
  `seven-captures/02..16.ndjson`). In the compacting case the failure
  persists past the compaction's own end for the rest of the turn.
- **A held resumed session whose last compaction installed a
  replacement serves the view read.** The first `view/page` (no cursor)
  starts at the install boundary and pages forward through the live
  tail, and hcn's observer folds the post-boundary terminal compaction
  items into the live event stream: `tool-history-recall.ndjson`
  carries the read turn's two `failed` compactions
  (`tokensBefore` 52,521 / 85,787, `no_progress_exhausted`) as mid-turn
  `compaction` events, before the recalled `MARIGOLD-1425B` token. The
  raw helper traffic is in the uncommitted evidence root
  (`muse-1425/recall-helper/02.ndjson`, 1.8 MB, not committed; its
  outcome is pinned by the committed event stream).

Successful installs still never report: an install moves the boundary
the no-cursor read starts from, so only failures (and any later
terminal items) can ever fold. The signal is late (a prior process's
compactions, reported on the next resumed turn), failure-biased, and
absent exactly when a compaction is running. `compactionReporting`
therefore stays `null` this cycle; this note and the descriptor comment
record the partial live signal for a later decision.

`msp-view-posthoc.ndjson`: a `muse serve` started after the compacting
read turn pages the view successfully; the rebuilt projection carries
the two failed compaction pairs (`inProgress` plus terminal `failed`,
`tokensBefore` 52,521 and 85,787). On 1.4.24 the same walk carried one
terminal item; the count difference is this session's two failed
candidates, not a projection change.

## Captures

Raw JSON captures remain native byte evidence, apart from the sole
permitted redaction of the operator's discovered agent configuration;
none was present in these captures (the compaction probes passed
`--no-foreign-personal-context`, and muse stdout echoes no rules
files; checked by grep and `scripts/check-capture-redaction.ts`). The
seven/question captures were taken by the 2026-12-02 run of
`bun run smoke:seven` / `smoke:questions`; the identity events' echoed
`escalation.observedOn` is the descriptor at capture time (anchor
1.4.24 then), not the current claim. Unlike the 1.4.24 cycle, this
directory's `help.txt` and `exec-help.txt` raws were kept, so every
file but `VERIFICATION.md` carries a capture receipt.
