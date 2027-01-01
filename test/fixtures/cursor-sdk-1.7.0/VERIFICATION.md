# cursor-sdk-1.7.0 verification

Status: qualified SDK anchor since 2026-12-29. The descriptor's
`verifiedAgainst` is 1.7.0 and `test/fixtures/cursor-sdk-1.5.4` is the prior
anchor. Until 2026-12-29 this note said the directory was not an anchor,
because the native-compaction contract had not been re-established on 1.7.0;
the 2026-12-29 section below records the run that established it. The
2026-12-25 sections are kept as written.

## 2027-01-02: seven more catalog ids

- `live-models-2027-01-02.json`: `aws-bedrock-ergo-1-0`, `claude-opus-5-6`,
  `claude-sonnet-5-6`, `gpt-6.2-sol`, `gpt-6.3-astra`, `muse-ember-1.1` and
  `muse-wonder-1.0` answered as themselves bare, at each effort their catalog
  entries offer, in a session and under `--access read` (no file written),
  53 cases read from the SDK's own run record the same way as
  `live-models.json`. Four of these ids have failed cases in
  `live-models.json` (2026-12-25, weekly usage limit); the tests read each
  id only from the newest capture that has any case for it, and require
  that capture to hold exactly its run, session, read and ladder cases.
- The two catalog ids still refused (`SDK_PENDING_IDS` in
  `test/knowledge/cursor-sdk-roster.ts`) ended a one-turn SDK ping that
  night with a native error that names the account or the provider, not the
  model: `claude-fable-5-2` with MODEL_BLOCKED (the account must acknowledge
  the model's data retention policy) and `claude-sonnet-4` with
  PROVIDER_ERROR. The ping's raw output stays in the owner's evidence tree
  and is not committed.
- No version probe ran: `verifiedAgainst` stays 1.7.0, and the 2026-12-29
  captures remain the anchor.

## 2026-12-29: anchor captures

All on grok-4.7-high (the 1.5.4 anchor's model), in fresh synthetic
workspaces, through the repository's `@cursor/sdk` 1.7.0 pin.

- `seven/`, `seven.snapshot.json`: all seven scenarios pass.
- `questions/`, `questions.snapshot.json`: the staging/production decision
  produces a normalized question. The snapshot's date is the probe's UTC
  date, 2026-12-28.
- `compaction-ladder.ndjson`, `compaction-later-recall.ndjson`,
  `compaction.provenance.json`: the native-compaction contract. A
  fifteen-turn synthetic file-read ladder drove input tokens to ~1.12M three
  times and ~816k once; each peak dropped back under half (turns 3, 7, 10
  and 13), and a separate resumed worker process answered exactly
  LANTERN-1229. The excerpt keeps every opened, receipt and turn-end
  record, all fifteen usage records and the final assistant message,
  byte-identical in source order. The raw 3.6 MB capture stays in the
  owner's evidence tree.
- `live-models-2026-12-29.json`: `grok-4.5` and `grok-4.6` answered as
  themselves bare, at each effort their catalog entries offer, in a session
  and under `--access read` (no file written), read from the SDK's own run
  record the same way as `live-models.json`.
- Redaction, per the AGENTS.md operator-configuration convention: every
  `ruleCount` and `skillCount` value in the stderr files is replaced with an
  original-length marker (`seven/10.stderr.txt`, the spawn-failure line,
  has none), and `questions/01.ndjson` has the path of an
  operator skill file the model read replaced the same way (two tool-call
  records). Every other byte is as captured.
- The nine catalog ids still refused (`SDK_PENDING_IDS` in
  `test/knowledge/cursor-sdk-roster.ts`) each ended a one-turn SDK ping
  with USAGE_PRICING_REQUIRED "<model> is not included in your weekly
  usage". That names the account's plan, not the model, so they wait for a
  later run.

## 2026-12-25: model capture and live selection

- `models.json`: `Cursor.models.list()` metadata capture (no agent, no
  turn), taken 2026-12-25 with the repository's `@cursor/sdk` pin at 1.7.0.
  The auth status is reduced to the bare login state; no account identity
  field was captured. The account catalog grew from 57 to 61 ids. It is
  byte-identical, as parsed JSON, to the same call made earlier that night
  with SDK 1.5.4 installed, so the catalog is account data and not an SDK
  1.7.0 change.
- `live-models.json`: one live hcn turn per case on 1.7.0 (2026-12-25), in a
  fresh synthetic git workspace, for 24 of the catalog ids no native CLI
  slug names: bare, at each effort the catalog entry offers, one send on
  `hcn session`, and a write request under `--access read`. Each case keeps
  the last row of the SDK's own `runs` table for that workspace (status,
  model, model parameters, error code, answer length, usage) and, for the
  read case, whether the file exists afterwards. Paths, run ids and
  timestamps are dropped. All 32 ids first had a one-turn sweep; the 24
  that answered it got the full set of cases. 20 ids answered in every
  case; they are the SDK-only roster (`SDK_CATALOG_LADDERS` in `src/knowledge/cursor.ts`,
  `SDK_ONLY_IDS` in `test/knowledge/cursor-sdk-roster.ts`), and
  `test/knowledge/cursor-sdk-live-models.test.ts` checks every one of them
  against this file. Under `--access read` no file was written.
- Catalog ids that hcn still refuses, with the native error their turn ended
  with, are `SDK_PENDING_IDS` in `test/knowledge/cursor-sdk-roster.ts`:
  the account's weekly usage limit (nine ids), a data-retention
  acknowledgement the account has not given (`claude-fable-5-2`), and a
  provider error Cursor called possibly temporary (`claude-sonnet-4`). Five
  of the usage-limit ids, `claude-fable-5-2` and `claude-sonnet-4` ended the
  one-turn sweep that way; that sweep's raw records stay in the owner's
  evidence tree and are not committed. The limit then reached the rest of
  the account during the full run: `gpt-6.2-sol` answered its bare, session,
  read, `low` and `medium` cases first, and `gpt-6.3-astra`, `muse-ember-1.1`
  and `muse-wonder-1.0` ended every case with it (their records are in
  `live-models.json`). `composer-2` ends every
  turn with "Composer 2 is retired" and is in `scripts/skipped-models.json`.

## 2026-12-25: version probes on 1.7.0

- `smoke:seven` passed all seven scenarios and `smoke:questions` passed,
  both on `claude-sonnet-4-6` (2026-12-25). Their captures stay in the
  owner's evidence tree and are not committed, because the anchor did not
  move.
- The compaction ladder did not establish the contract. On
  `claude-sonnet-4-6` the model answered without reading, then read only
  the end of each file, so input never grew past about 100k tokens. On
  `gpt-6-sol` the first turn read the file and every later turn ended with
  the weekly usage limit. The 1.5.4 anchor's model, `grok-4.7-high`, was
  already at the limit.

## What this capture does not establish

- On 2026-12-25: native compaction on 1.7.0 (established 2026-12-29, above).
- Whether the pending ids answer, or which efforts they accept in practice.
- The SDK run stream carries no compaction or summary record; the
  compaction evidence is the usage shape plus cross-process marker recall.
  No threshold override exists on the SDK surface, and full-capacity
  behavior, replacement contents and lossless recall are not claimed.
- Vision and image surfaces remain unprobed.
