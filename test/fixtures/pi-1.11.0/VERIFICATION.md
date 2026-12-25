# Pi 1.11.0 verification

Status: Qualified anchor.

On 2026-12-25, Pi 1.11.0 passed all seven compatibility scenarios and the
question probe with hosted `zai/glm-5.3`. `pi --version` and
`hcn inspect pi --runtime` selected the pi-managed 1.11.0 executable. npm
also reported 1.11.0. No local inference ran.

The first attempt used `openai-codex/gpt-6-sol`, the 1.8.0 probe model. Every
turn failed natively with "Codex error: The usage limit has been reached", so
the probes moved to `zai/glm-5.3`, the 1.7.0 probe model, with its 1.7.0
thresholds. That attempt is kept with the task evidence and is not committed.
It did show the native compaction failure shape on 1.11.0: the threshold
still crossed, and each `compaction_end` had `aborted: false`, no `result`
key, and `errorMessage: "Auto-compaction failed: Summarization failed: Codex
error: The usage limit has been reached"`. That failure came from the provider,
not from the probe.

## Context contracts

Automatic compaction passed in both declared modes. Each probe used a
synthetic marker, HERON-PI-1225, and inert telemetry filler in a disposable
workspace with an explicit task-owned `--session-dir`.

Project `.pi/settings.json` set `compaction.reserveTokens` to 985000 and
`compaction.keepRecentTokens` to 50 for the model's 1M-token context window.
`--approve` admitted those project settings. The compaction probes used
`-ne -nc -ns` to disable extension, instruction-file and skill discovery. The
smoke suites kept native discovery defaults.

- JSON mode triggered `reason: threshold` on turn 2, installed one
  replacement, and reported 60533 tokens before and 1968 estimated after.
  A separate later process recalled the marker exactly.
- RPC mode triggered `reason: threshold`, installed one replacement, and
  reported 60467 tokens before and 1851 estimated after. The same process
  recalled the marker after compaction, and a separate JSON-mode process
  resumed that RPC-created session and recalled it exactly.
- Both installed session entries contain a nonempty summary with the
  marker and a `firstKeptEntryId`. Both completion records have a result
  and `aborted: false`. No compaction failure was forced, and none occurred
  in the qualifying probes.

A first RPC run at reserveTokens 1000000, the 1.7.0 RPC value, also passed.
Because that threshold sits at the whole window, every later turn crossed it
again: the session installed three compactions, and closing stdin cut the
last one off after its `compaction_start`, as in the 1.7.0 capture. That run
is kept with the task evidence. The committed RPC capture is the rerun at
985000, which compacted once.

Lowered thresholds establish neither full-capacity behavior nor lossless
recall. Token counts after compaction are Pi's estimates.

Context accounting remains unavailable. `hcn inspect pi --context` reports
`unsupported-adapter`. Pi 1.11.0's RPC documentation still exposes session
usage and the current context estimate through `get_session_stats`, but no
pending-prompt accounting operation. No accounting capability is added.

## Capture integrity

The NDJSON fixtures select whole native session, assistant, and compaction
records in their original order. Configuration-bearing frames are omitted.
The installed-compaction snapshots keep the complete entries from each
synthetic session. Only `systemMessage.sections.docs`, which carries
machine-local documentation paths, is redacted with its original length.
The tools and rules prompt sections are byte-identical to 1.8.0 and stay
pinned by the same SDK-derived digests. The `model` section that Pi 1.9.1
added to the system prompt is native and stays unchanged. Native core tool
descriptions were checked against the installed 1.11.0 SDK and have the same
digests as the 1.4.0 receipt policy.

The question probe ran with native discovery, so the model's final thinking
block quotes four lines of the operator's global instructions, two of them
twice. Each of the six spans is masked with its length; one was already digest-approved, and the receipt
policy gains the digests of the other three. The rest of the thinking and
the whole answer stay as Pi emitted them.

`seven.snapshot.json` and `questions.snapshot.json` hold the live-suite
results. `version-source.snapshot.json` holds the version observation.
`compaction.ndjson` and `later-recall.ndjson` cover JSON-mode replacement
and recall. `compaction-rpc.ndjson` and `later-recall-rpc.ndjson` cover
RPC-mode replacement and later-process recall. The two
`installed-compactions*.snapshot.json` files preserve the installed entries.

The capture receipt generator verifies all new files against their original
recordings. Older versioned fixtures remain unchanged.
