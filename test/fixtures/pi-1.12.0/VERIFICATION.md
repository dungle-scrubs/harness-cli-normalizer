# Pi 1.12.0 verification

Status: Qualified anchor.

On 2026-12-26 (UTC), Pi 1.12.0 passed all seven compatibility scenarios and
the question probe with hosted `zai/glm-5.4`. `pi --version` and
`hcn inspect pi --runtime` selected the pi-managed 1.12.0 executable. npm
also reported 1.12.0. No local inference ran.

The 1.11.0 probe model, `zai/glm-5.3`, ran the seven suite three times
first. Each run lost one cell to the model, not to Pi:

- Runs 1 and 3 failed `resume-continuity`. Pi resumed the same session id,
  and turn 2's input grew by the turn-1 exchange (40 to 273 and 40 to 269
  tokens), so the history was carried. The model replied `OK` instead of
  the codeword, to the byte-identical prompt that 1.11.0 answered with
  `marlin`.
- Run 2 failed `tool-use`. The model wrote the command's output without
  calling the shell.

Every scenario passed in at least one of the three runs. The glm-5.3
question probe passed. A first glm-5.4 question run used a workspace under
the main checkout's `.scratch`; the model left it to search the real
repository and hit the scenario deadline. The committed question capture is
the rerun from a workspace under `/tmp`. All these attempts are kept with
the task evidence and are not committed.

## Context contracts

Automatic compaction passed in both declared modes on `zai/glm-5.3`, with
the 1.11.0 thresholds. Each probe used a synthetic marker, HERON-PI-1227,
and inert telemetry filler in a disposable workspace with an explicit
task-owned `--session-dir`.

Project `.pi/settings.json` set `compaction.reserveTokens` to 985000 and
`compaction.keepRecentTokens` to 50 for the model's 1M-token context window.
`--approve` admitted those project settings. The compaction probes used
`-ne -nc -ns` to disable extension, instruction-file and skill discovery. The
smoke suites kept native discovery defaults.

- JSON mode triggered `reason: threshold` on turn 2, installed one
  replacement, and reported 60568 tokens before and 2242 estimated after.
  A separate later process recalled the marker exactly.
- RPC mode triggered `reason: threshold` at the end of turn 1, installed one
  replacement, and reported 60428 tokens before and 1740 estimated after.
  On 1.11.0 the same probe compacted after turn 2. Turn 1's reply was 50
  output tokens here against 20 there, which is consistent with the
  keepRecentTokens 50 cut point leaving a message to summarize one turn
  earlier (the mechanism the 1.7.0 probe recorded); the 1.12.0 changelog
  names no compaction change. `agent_settled`, the event hcn delimits pi
  turns with, arrived after `compaction_end` in the raw stream, which is
  kept with the task evidence; the committed excerpt keeps only the
  assistant and compaction records. The probe driver waited only for
  `turn_end` and wrote its second prompt during the compaction; Pi refused
  it natively ("Agent is already processing. Specify streamingBehavior
  ('steer' or 'followUp') to queue the message."). The third prompt, written
  after the compaction, recalled the marker in the same process, and a
  separate JSON-mode process resumed that RPC-created session and recalled
  it exactly.
- Both installed session entries contain a nonempty summary with the
  marker and a `firstKeptEntryId`. Both completion records have a result
  and `aborted: false`. No compaction failure was forced, and none occurred.

Lowered thresholds establish neither full-capacity behavior nor lossless
recall. Token counts after compaction are Pi's estimates.

Context accounting remains unavailable. `hcn inspect pi --context` reports
`unsupported-adapter`. Pi 1.12.0's bundled documentation is byte-identical
to 1.11.0's, so the RPC interface still offers `get_session_stats` and no
pending-prompt accounting operation. No accounting capability is added.

## Capture integrity

The NDJSON fixtures select whole native session, assistant, and compaction
records in their original order. Configuration-bearing frames are omitted.
The installed-compaction snapshots keep the complete entries from each
synthetic session. Only `systemMessage.sections.docs`, which carries
machine-local documentation paths, is redacted with its original length.
The tools and rules prompt sections are byte-identical to 1.8.0 and stay
pinned by the same SDK-derived digests. The native `model` section names
GLM-5.3, the compaction probes' model. Native core tool descriptions were
checked against the installed 1.12.0 SDK and have the same digests as the
1.4.0 receipt policy.

The question capture's final assistant record has no thinking block, so no
thinking quote is masked. Its answer stays as Pi emitted it.

`seven.snapshot.json` and `questions.snapshot.json` hold the live-suite
results. `version-source.snapshot.json` holds the version observation.
`compaction.ndjson` and `later-recall.ndjson` cover JSON-mode replacement
and recall. `compaction-rpc.ndjson` and `later-recall-rpc.ndjson` cover
RPC-mode replacement and later-process recall. The two
`installed-compactions*.snapshot.json` files preserve the installed entries.

The capture receipt generator verifies all new files against their original
recordings. Older versioned fixtures remain unchanged.
