# cursor-sdk-1.7.0 verification

Status: catalog capture only. Not a qualified SDK anchor: the descriptor's
`verifiedAgainst` stays 1.5.4, and `test/fixtures/cursor-sdk-1.5.4` remains
the current anchor.

- `models.json`: `Cursor.models.list()` metadata capture (no agent, no
  turn), taken 2026-12-25 with the repository's `@cursor/sdk` pin at 1.7.0.
  The auth status is reduced to the bare login state; no account identity
  field was captured. The account catalog grew from 57 to 61 ids. It is
  byte-identical, as parsed JSON, to the same call made earlier that night
  with SDK 1.5.4 installed, so the catalog is account data and not an SDK
  1.7.0 change.
- The descriptor's SDK-only roster (`SDK_CATALOG_LADDERS` in
  `src/knowledge/cursor.ts`) transcribes the 32 catalog ids no native CLI
  slug names, each with its own effort parameter's values.
  `test/knowledge/cursor-sdk-roster.ts` derives the same roster from this
  file, and `test/interpretation/cursor-sdk-catalog-models.test.ts` checks
  every id and effort against it.

## What this capture does not establish

- No live turn ran. On 2026-12-25 every Cursor turn, on any model including
  `auto`, `composer-2.5` and `grok-4.7-high`, ended with the native weekly
  usage limit before the model answered. `smoke:seven`, `smoke:questions`,
  the compaction ladder and the per-model selection turns are still to run
  on 1.7.0.
- Whether each SDK-only id answers when selected is not yet observed.
