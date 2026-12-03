# codex-0.173.0 verification

Status: Qualified anchor with bounded local-only store inspection.

Six compatibility cells passed on Codex 0.173.0 (homebrew cask
`/opt/homebrew/Caskroom/codex/0.173.0/bin/codex`, upgraded to 0.173.0 for
this refresh) with gpt-6-sol on 2026-12-03; exec streaming remains the
intentional skip ("not token-granular"). The question, compaction and
resume-sandbox probes ran with gpt-6-astra, the escalation model. The
seven suite ran on gpt-6-sol because gpt-6-astra was capacity-throttled
during the capture window (model-specific: gpt-6-sol answered in seconds
while gpt-6-astra stalls exceeded the runner's 90-second turn deadline -
the suite's snapshot records no model, and the cells test harness
mechanics, not model behavior). Four consecutive suite attempts on
gpt-6-astra - after quiet waits of up to 9 minutes - each passed the first
four to five turns and then hung the remaining resume/kill turns past the
deadline; two of those runs are kept as task evidence (seven-captures-run1,
seven-captures-run4), the same transient signature the 0.172.0
re-verification recorded. The hung turns' stdout held only thread.started
and turn.started. The question probe passed (observedOn
{ codex, gpt-6-astra, 0.173.0, 2026-12-03 }). Synthetic turns and
later-process HERON-CODEX-1303 recall passed. Exec emits no compaction
signal. No native compaction failure was observed in the successful
qualifying run, and no failure outcome was forced. The npm source remains
@openai/codex; npm latest and the homebrew cask both reached 0.173.0, so
the installed version and the published latest agree
(`version-source.snapshot.json`).

## Probe settings

- Automatic compaction was exercised with `model_auto_compact_token_limit=20000`, a config override the probe set for its own turns. Lowered thresholds are a probe setting, not an HCN default.
- The executable under test is the machine's own homebrew codex install, upgraded to 0.173.0 for this refresh. `version-source.snapshot.json` records the install.
- The model catalog and the four app-server request schemas came from protocol metadata calls against the same executable: `model/list` with and without `includeHidden`, and `codex app-server generate-json-schema --experimental`. No turn was started, no model inference ran and no auth probe was made.
- The 0.173.0 catalog moves gpt-5.6-sol and gpt-5.6-terra from the visible list to hidden (still offered through includeHidden, same ladders): the visible set is the eight models gpt-6.2-sol, gpt-6.2-astra, gpt-6.1-terra, gpt-6.1-sol, gpt-6-astra, gpt-6-sol, gpt-6-luna and gpt-5.6-luna; hidden are gpt-reserve, gpt-5.6-sol, gpt-5.6-terra and codex-auto-review. No model was added, dropped or re-laddered; the descriptor roster is unchanged.
- The four request schemas are unchanged from 0.172.0 except the `contextFragments` description on `TurnStartParams` and `TurnSteerParams` (now documenting replace-vs-keep semantics). The 0.173.0 protocol bundle adds `ConfiguredHookFailurePolicy`, `GatewayOAuthTarget` and `StartupGatewayOAuthChangedNotification` and removes `WebSearchProvider` - none context-shaped.
- The `project_doc_max_bytes` error item on every probe turn (combined user instructions above 32768 bytes) is pre-existing native behavior, present since the 0.169.0 captures; its size reflects the operator's global instruction file, and no content is echoed.
- Context accounting remains unavailable: the 0.173.0 protocol bundle adds no context-shaped definitions. The context-shaped names it carries (`ThreadTokenUsage`, `ThreadTokenUsageUpdatedNotification`, `AccountTokenUsageSummary`, `ContextCompactedNotification`, `ThreadCompactStartParams`) describe executed-turn usage, not pending-prompt accounting, so `contextInspection` stays null. Historical usage and model-window size are not pending-prompt accounting.

## Replacement installation and store-observation limits

The rollout holds 2 `item_completed/ContextCompaction` events and 2
`compacted` rows with nonempty `replacement_history` arrays, window numbers
1 and 2, window links and `latest_token_usage_record` present. The
payload-nested `compacted` row schema is unchanged from
0.165.0/0.169.0/0.171.0/0.172.0.

The store read was bounded and structural, over this probe's own synthetic rollout only, resolved through the repository's own store resolver. Large rows were truncated: the complete replacement contents were not inspected. Only derived structural metadata is included, not raw protected stores or encrypted content.

Lowered thresholds do not establish full-capacity handling or lossless recall. A smoke pass alone does not prove native replacement-history installation.

## Resume sandbox permissions (#62194)

Release note #62194 (0.172.0) says `codex exec resume` restores saved
sandbox permissions, the working directory and workspace roots unless
explicitly overridden. Re-tested live on 0.173.0
(`resume-sandbox-summary.snapshot.json` and the `resume-sandbox-a2/a3`
captures): unchanged.

- A thread created under read-only could not write. A bare resume (no sandbox override) still could not write: the saved read-only mode is restored. An explicit `-c sandbox_mode="workspace-write"` override lifted the block and the file was written.
- A thread created under the default workspace-write wrote on its first turn and again on a bare resume.
- A resume issued from a different git workspace wrote its file into the thread's saved working directory, not the caller's.
- `codex exec resume --sandbox <mode>` is still rejected (`unexpected argument`, exit 2), so the config-kv spelling remains the only resume surface for the sandbox dimension, as the descriptor's `resumeRender` documents.

Write success and block were observed on the filesystem; the model
replies (BLOCKED / DONE-WRITE) are secondary attestation.

## What this anchor does not establish

- Native model acceptance was not re-probed per model on 0.173.0; the model catalog is the native roster, and the effort ladders come from the catalog's own `supportedReasoningEfforts`.
- No native compaction failure was observed and none was forced.

## Captured evidence

`seven.snapshot.json` and `questions.snapshot.json` are the smoke-suite receipts. `version-source.snapshot.json` records the published npm version observation. Fresh, question, later-recall and resume-sandbox NDJSON files contain selected native identity/assistant/result records, preserved byte for byte. These are excerpts, not complete native streams.

The four app-server request schemas were generated by this CLI, not hand-edited. Native model/list captures cover visible models and includeHidden results.

The live probes use synthetic data only. Old versioned fixtures remain intact.
