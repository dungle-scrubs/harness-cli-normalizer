# cursor-sdk-1.7.0 verification

Status: model capture and live model selection. Not a qualified SDK anchor:
the descriptor's `verifiedAgainst` stays 1.5.4, and
`test/fixtures/cursor-sdk-1.5.4` remains the current anchor, because the
native-compaction contract has not been re-established on 1.7.0 (below).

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

## Version probes on 1.7.0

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

- Native compaction on 1.7.0, so the anchor stays 1.5.4.
- Whether the pending ids answer, or which efforts they accept in practice.
