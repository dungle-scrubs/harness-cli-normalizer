# pi-1.7.0 verification

Status: Qualified anchor.

Seven compatibility cells and the question probe passed on Pi 1.7.0
(pi-managed install, npm latest 1.7.0) with the hosted zai/glm-5.3 on
2026-12-02 - no local inference ran. JSON and RPC automatic compaction
completed at the 1.6.0 reserve threshold with a lowered keepRecentTokens.
The installed summaries retained HERON-PI-1130, and later processes recalled
it. No native compaction failure was observed in the successful qualifying
run, and no failure outcome was forced.

## Probe settings

- JSON-mode compaction: a project `.pi/settings.json` in the probe's
  disposable workspace, with the compaction settings nested under a
  `compaction` object (`compaction.reserveTokens` 985000,
  `compaction.keepRecentTokens` 50) and `--approve`. The threshold crossed
  on turn 2 (the 1.6.0 run crossed on turn 1), the threshold compaction
  landed at that turn's end (85,096 -> 27,142 tokens), turn 2 answered
  exactly the marker, and a separate later process answered exactly the
  marker (another threshold compaction installed there, 26,838 ->
  27,465). The session store holds two installed compaction entries, each
  summary carrying the marker.
- The 1.6.0-qualifying `keepRecentTokens` 500 no longer installs a
  compaction on this probe shape: the threshold still crosses (context
  ~85K tokens over the 15K free under the 1M window at reserve 985000),
  but this run's assistant reply estimated ~35 tokens (133-char thinking
  plus "SAVED") where the 1.6.0 run's estimated ~493 (1964-char thinking),
  so the cut-point walk reaches keepRecentTokens only inside the one giant
  user message, the cut lands on that turn-start entry itself, and
  `prepareCompaction` returns undefined (nothing before it except the
  system message is summarizable). That is model variance, not a pi
  change: 1.6.0 and 1.7.0's compaction modules are byte-identical apart
  from an `estimateTokens` fix that zeroes bash-execution messages marked
  `excludeFromContext`, and pi 1.7.0's docs still document the same
  trigger. Lowering keepRecentTokens to 50 puts the cut back on the
  assistant message (the 1.6.0 split-turn mechanism).
- RPC-mode compaction: the same nested settings shape at
  `compaction.reserveTokens` 1000000 and `keepRecentTokens` 50, driven
  over the `--mode rpc` JSONL command stream with three turns; the
  threshold compaction landed at the crossing turn's end (82,235 ->
  24,256 tokens), the marker was recalled before and after the
  compaction, and the capture ends with a trailing `compaction_start`
  whose end never arrived (the probe closed stdin while a second
  compaction was beginning - the same artifact the 1.5.2 capture holds).
- The 1.5.2-era compaction-warning lesson partly held: near the
  threshold the operator's compaction-warning extension appends a custom
  message quoting the operator's global instructions, but in these
  compaction captures the model's thinking did not echo them (the quote
  sits in `entry_appended` records, which the excerpts drop). The question
  capture separately echoed a 99-character instruction quote in thinking;
  only that quote is redacted, with its digest pinned in the receipt policy.

## Observed compaction numbers

- JSON mode: threshold compaction at the end of turn 2 (`reason=threshold`,
  `result` present, not aborted), 85,096 tokens before and 27,142
  estimated after; the later-process run installed another (26,838 ->
  27,465).
- RPC mode: threshold compaction at the crossing turn's end, 82,235
  tokens before and 24,256 estimated after, `result` present, not
  aborted.
- Turn 2 and a separate later process recalled HERON-PI-1130 exactly.
- Native core tool descriptions (read, bash, edit, write) hash identical
  to the 1.4.0 SDK digests, re-derived against the installed Pi 1.7.0
  SDK.

## What this anchor does not establish

- Lowered thresholds do not establish full-capacity behavior or lossless
  recall.
- No native compaction failure was observed and none was forced.
- MCP tool-selection behavior was not exercised.
- `--agent-dir`, the 1.7.0 command-line form of `PI_CODING_AGENT_DIR`, is
  observed in `pi --help` but not exercised; resolving a caller-named
  agent directory is a later ticket.

## Captured evidence

`seven.snapshot.json` and `questions.snapshot.json` are the smoke-suite
receipts. `version-source.snapshot.json` records the published npm
version observation. Fresh and question NDJSON files contain selected
native identity/assistant/result records. Configuration-bearing system,
user and custom frames are omitted; these are excerpts, not complete
native streams. The fresh capture's assistant reply carried no thinking
block at all, so none is excerpted. The question capture redacts one
99-character operator-instruction quote inside its thinking block; all
surrounding native thinking text remains unchanged.

`installed-compactions.snapshot.json` holds the two compaction entries
pi installed in its own session store for the qualifying session. Each
entry's system message carries the operator's discovered agent
configuration: operator-owned `project_context`, `docs`, `skills`,
`rules` and `tools` sections and extension tool descriptions carry
field-naming markers with their original character counts. The native
`read`, `bash`, `edit` and `write` descriptions match the installed Pi
1.7.0 SDK and remain byte for byte. The summaries, the entry
identifiers, the token counts and every other field are unchanged.

The live probes use synthetic data only. Old versioned fixtures remain
intact.
