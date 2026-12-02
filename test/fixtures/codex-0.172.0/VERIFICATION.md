# codex-0.172.0 verification

Status: Qualified anchor with bounded local-only store inspection.

Six compatibility cells passed on Codex 0.172.0 (homebrew cask
`/opt/homebrew/Caskroom/codex/0.172.0/bin/codex`, upgraded to 0.172.0 for
this refresh) with gpt-6-astra on 2026-12-02; exec streaming remains the
intentional skip ("not token-granular"). The question probe passed. The
first seven-suite run failed one cell (resume-continuity: the resumed
turn's model request produced no output within the 90-second deadline; a
re-run passed and an isolated fresh-then-resume pair recalled the
codeword, so the miss was transient, not a 0.172.0 interface change).
Synthetic turns and later-process HERON-CODEX-1202 recall passed. Exec
emits no compaction signal. No native compaction failure was observed in
the successful qualifying run, and no failure outcome was forced. The
npm source remains @openai/codex; npm latest was 0.173.0 at capture time
and the homebrew cask had not reached it, so 0.172.0, the installed
version, is the verified anchor (`version-source.snapshot.json` records
both readings).

## Probe settings

- Automatic compaction was exercised with `model_auto_compact_token_limit=20000`, a config override the probe set for its own turns. Lowered thresholds are a probe setting, not an HCN default.
- The executable under test is the machine's own homebrew codex install, upgraded to 0.172.0 for this refresh. `version-source.snapshot.json` records the install.
- The model catalog and the four app-server request schemas came from protocol metadata calls against the same executable: `model/list` with and without `includeHidden`, and `codex app-server generate-json-schema --experimental`. No turn was started, no model inference ran and no auth probe was made.
- The 0.172.0 catalog is identical to the 0.171.0 one: the same ten visible models in the same order (gpt-6.2-sol, gpt-6.2-astra, gpt-6.1-terra, gpt-6.1-sol, gpt-6-astra, gpt-6-sol, gpt-6-luna, gpt-5.6-sol, gpt-5.6-terra, gpt-5.6-luna), gpt-reserve and codex-auto-review hidden, and the same per-model ladders. Nothing was added or dropped.
- The four request schemas: `ThreadStartParams` alone changed - it gains the optional `daybreakProgramPropagationEnrolled` property (release note #62507's Daybreak surface). The other three are byte-identical to the 0.171.0 snapshots.
- The `project_doc_max_bytes` error item on every probe turn (combined user instructions above 32768 bytes) is pre-existing native behavior, present in the 0.169.0 and 0.171.0 captures too; its size reflects the operator's global instruction file, and no content is echoed.
- Context accounting remains unavailable: the 0.172.0 protocol bundle adds only `DaybreakAvailability` and `ThreadRealtimeSessionInputReason` definitions over 0.171.0. The context-shaped names it already carries (`ThreadTokenUsage`, `ThreadTokenUsageUpdatedNotification`, `AccountTokenUsageSummary`, `ContextCompactedNotification`, `ThreadCompactStartParams`) describe executed-turn usage, not pending-prompt accounting, so `contextInspection` stays null. Historical usage and model-window size are not pending-prompt accounting.

## Replacement installation and store-observation limits

The rollout holds 2 `item_completed/ContextCompaction` events (lines 33 and 57) and 2 `compacted` rows with nonempty `replacement_history` arrays (8 and 9 items), window numbers 1 and 2, window links and `latest_token_usage_record` present. The payload-nested `compacted` row schema is unchanged from 0.165.0/0.169.0/0.171.0.

The store read was bounded and structural, over this probe's own synthetic rollout only, resolved through the repository's own store resolver. Large rows were truncated: the complete replacement contents were not inspected. Only derived structural metadata is included, not raw protected stores or encrypted content.

Lowered thresholds do not establish full-capacity handling or lossless recall. A smoke pass alone does not prove native replacement-history installation.

## Resume sandbox permissions (#62194)

Release note #62194 says `codex exec resume` restores saved sandbox
permissions, the working directory and workspace roots unless explicitly
overridden. Re-tested live on 0.172.0 (`resume-sandbox-summary.snapshot.json`
and the `resume-sandbox-a2/a3` captures):

- A thread created under read-only could not write. A bare resume (no sandbox override) still could not write: the saved read-only mode is restored. An explicit `-c sandbox_mode="workspace-write"` override lifted the block and the file was written.
- A thread created under the default workspace-write wrote on its first turn and again on a bare resume.
- A resume issued from a different git workspace wrote its file into the thread's saved working directory, not the caller's.
- `codex exec resume --sandbox <mode>` is still rejected (`unexpected argument`, exit 2), so the config-kv spelling remains the only resume surface for the sandbox dimension, as the descriptor's `resumeRender` documents.

Write success and block were observed on the filesystem; the model
replies (BLOCKED / DONE-WRITE) are secondary attestation.

## What this anchor does not establish

- Native model acceptance was not re-probed per model on 0.172.0; the model catalog is the native roster, and the effort ladders come from the catalog's own `supportedReasoningEfforts`.
- No native compaction failure was observed and none was forced.

## Captured evidence

`seven.snapshot.json` and `questions.snapshot.json` are the smoke-suite receipts. `version-source.snapshot.json` records the published npm version observation. Fresh, question, later-recall and resume-sandbox NDJSON files contain selected native identity/assistant/result records, preserved byte for byte. These are excerpts, not complete native streams.

The four app-server request schemas were generated by this CLI, not hand-edited. Native model/list captures cover visible models and includeHidden results.

The live probes use synthetic data only. Old versioned fixtures remain intact.
