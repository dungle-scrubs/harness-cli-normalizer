# Pi 1.8.0 verification

Status: Qualified anchor.

On 2026-12-04, Pi 1.8.0 passed all seven compatibility scenarios and the
question probe with hosted `openai-codex/gpt-6-sol`. `pi --version` and
`hcn inspect pi --runtime` selected the pi-managed 1.8.0 executable. npm
also reported 1.8.0. No local inference ran.

## Context contracts

Automatic compaction passed in both declared modes. Each probe used a
synthetic marker, HERON-PI-1204, and inert telemetry filler in a disposable
workspace with an explicit task-owned `--session-dir`.

Project `.pi/settings.json` set `compaction.reserveTokens` to 260000 and
`compaction.keepRecentTokens` to 50 for the model's 272000-token context
window. `--approve` admitted those project settings. The qualifying
compaction probes used `-ne -nc -ns` to disable extension, instruction-file,
and skill discovery. The smoke suites kept native discovery defaults.

- JSON mode triggered `reason: threshold` on turn 2, installed one
  replacement, and reported 51871 tokens before and 1561 estimated after.
  A separate later process recalled the marker exactly.
- RPC mode triggered `reason: threshold`, installed one replacement, and
  reported 51853 tokens before and 1551 estimated after. The same process
  recalled the marker after compaction, and a separate JSON-mode process
  resumed that RPC-created session and recalled it exactly.
- Both installed session entries contain a nonempty summary with the
  marker and a `firstKeptEntryId`. Both completion records have a result
  and `aborted: false`. No compaction failure was observed or forced.

Lowered thresholds establish neither full-capacity behavior nor lossless
recall. Token counts after compaction are Pi's estimates.

The initial compaction probes also passed with native discovery enabled.
Their installed entries included an operator-specific MCP tool selector in
an extension tool schema. Those originals remain task evidence. They are
not committed because masking schemas would exceed the receipt policy.
The qualifying captures below come from the discovery-disabled probes.

Context accounting remains unavailable. `hcn inspect pi --context` reports
`unsupported-adapter`. Pi 1.8.0's RPC documentation exposes session usage
and the current context estimate through `get_session_stats`, but no
pending-prompt accounting operation. No accounting capability is added.

## Capture integrity

The NDJSON fixtures select whole native session, assistant, and compaction
records in their original order. Configuration-bearing frames are omitted.
The installed-compaction snapshots keep the complete entries from each
synthetic session. Only `systemMessage.sections.docs`, which carries
machine-local documentation paths, is redacted with its original length.
Native tool and rule prompt sections remain unchanged and are pinned by
SDK-derived digests. This check rejected the inherited builder's blanket
section masks before they were removed. Native core tool descriptions were
checked against the installed 1.8.0 SDK and have the same digests as the
1.4.0 receipt policy.

`seven.snapshot.json` and `questions.snapshot.json` hold the live-suite
results. `version-source.snapshot.json` holds the version observation.
`compaction.ndjson` and `later-recall.ndjson` cover JSON-mode replacement
and recall. `compaction-rpc.ndjson` and `later-recall-rpc.ndjson` cover
RPC-mode replacement and later-process recall. The two
`installed-compactions*.snapshot.json` files preserve the installed entries.

The capture receipt generator verifies all new files against their original
recordings. Older versioned fixtures remain unchanged. The HCN skill audit
found no changed normalized flags, defaults, harness support, or event
contracts that require a skill edit.
