# codex-0.180.0 verification

Status: Qualified anchor with bounded local-only store inspection.

Six compatibility cells passed on Codex 0.180.0 (standalone installer
`~/.codex/packages/standalone/releases/0.180.0-aarch64-apple-darwin/bin/codex`,
reached through `~/.local/bin/codex`, the executable `hcn inspect codex
--runtime` selects) with gpt-6-astra on 2026-12-26 (UTC); exec streaming
remains the intentional skip ("not token-granular"). The question probe passed
(observedOn { codex, gpt-6-astra, 0.180.0, 2026-12-26 }). On this machine an
operator PreToolUse hook blocked the model's first native
`request_user_input_async` call, and the model then wrote hcn's fenced question
block; the two `tool_call` items in `question.ndjson` are those calls. No hook
text reaches the committed excerpt. A machine without that hook may produce a
different capture; the pass rests on the final message's question block.
Synthetic turns and
later-process HERON-CODEX-1801 recall passed. Exec emits no compaction signal.
No native compaction failure was observed in the successful qualifying run,
and no failure outcome was forced. The npm source remains @openai/codex; npm
latest and the standalone install are both 0.180.0
(`version-source.snapshot.json`).

The first two nightly attempts (2026-12-25 and 2026-12-26) stopped at an
account usage limit on every model before any qualifying turn. Those runs
recorded only `done=limit` and contribute no evidence here.

## Probe settings

- Automatic compaction was exercised with `model_auto_compact_token_limit=20000`, a config override the probe set for its own turns. Lowered thresholds are a probe setting, not an HCN default.
- The model catalog and the four app-server request schemas came from protocol metadata calls against the same executable: `model/list` with and without `includeHidden`, and `codex app-server generate-json-schema --experimental`. No turn was started, no model inference ran and no auth probe was made. They were captured on 2026-12-25 and captured again on 2026-12-27 (local time) from the same binary; both captures are byte-identical.
- The 0.180.0 catalog lists the same 13 models with the same ladders as the 0.177.3 catalog: visible gpt-6.3-astra, gpt-6.2-astra, gpt-6.2-sol, gpt-6.1-terra, gpt-6.1-sol, gpt-6-astra, gpt-6-sol, gpt-6-luna and gpt-5.6-luna; hidden gpt-reserve, gpt-5.6-sol, gpt-5.6-terra and codex-auto-review. Only gpt-6.2-astra and gpt-6.2-sol swap places. The descriptor roster is unchanged.
- The catalog gives hidden gpt-5.6-sol and gpt-5.6-terra an upgrade target and a retirement date of 2026-12-23 ("retires on December 23, 2026"), as the 0.174.0 catalog already did. After that date, on 2026-12-26, each answered one read-only `codex exec --model <id>` turn, and each session's own `turn_context` records the requested model. The roster keeps them, as it kept gpt-5.5 past its listing. Whether to drop them is the owner's decision.
- Request schema delta from 0.174.0: ThreadStartParams adds optional `isolatedDynamicTools` and `useSearchMcp` and now describes `daybreakProgramPropagationEnrolled` as ignored; ThreadResumeParams adds optional `useSearchMcp`; TurnStartParams changes the `environments` and `responsesapiClientMetadata*` descriptions and adds the `FunctionCallOutputKind` definition; TurnSteerParams is byte-identical. hcn sends none of the new fields, and every key it sends is still declared.
- The protocol bundle grows from 894 to 946 definitions and drops `ThreadItemEntry`. The additions cover account sessions, automations, browser and site surfaces, thread listing and turn metadata, image reads and environment attachment. `CodexErrorInfo` adds `gatewaySpendLimitExceeded`.
- Context accounting remains unavailable: none of the added definitions describe pending-prompt accounting, so `contextInspection` stays null. Historical usage and model-window size are not pending-prompt accounting.
- The `project_doc_max_bytes` item on every turn (combined user instructions above 32768 bytes) is pre-existing native behavior, present since the 0.169.0 captures. Since 0.178.0 it carries `"severity":"warning"`. Its size reflects the operator's global instruction file, and no content is echoed.

## Replacement installation and store-observation limits

The rollout holds 2 `item_completed/ContextCompaction` events (lines 31 and
54) and 2 `compacted` rows with nonempty `replacement_history` arrays (8 and
9 items), window numbers 1 and 2, window links and
`latest_token_usage_record` present. The payload-nested `compacted` row
schema is unchanged from 0.165.0 through 0.174.0.

The store read was bounded and structural, over this probe's own synthetic rollout only, resolved through the repository's own store resolver. Large rows were truncated: the complete replacement contents were not inspected. Only derived structural metadata is included, not raw protected stores or encrypted content.

Lowered thresholds do not establish full-capacity handling or lossless recall. A smoke pass alone does not prove native replacement-history installation.

## Resume sandbox permissions (#62194)

Release note #62194 (0.172.0) says `codex exec resume` restores saved sandbox
permissions, the working directory and workspace roots unless explicitly
overridden. 0.180.0 adds "Eligible `workspace-write` sessions now default to
automatic approval review". Re-tested live on 0.180.0
(`resume-sandbox-summary.snapshot.json` and the `resume-sandbox-a2/a3`
captures): unchanged.

- A thread created under read-only could not write. A bare resume (no sandbox override) still could not write: the saved read-only mode is restored. An explicit `-c sandbox_mode="workspace-write"` override lifted the block and the file was written.
- A thread created under the default workspace-write wrote on its first turn and again on a bare resume, with no approval prompt.
- A resume issued from a different git workspace wrote its file into the thread's saved working directory, not the caller's.
- `codex exec resume --sandbox <mode>` is still rejected (`unexpected argument`, exit 2), so the config-kv spelling remains the only resume surface for the sandbox dimension, as the descriptor's `resumeRender` documents.
- The read-only turns printed "This thread is configured to ask a human for approval" on stderr; the workspace-write turns did not.

Separately, `hcn run codex --access read` (argv `--sandbox read-only`) was
asked to create a file: the command was denied, the model replied BLOCKED,
and no file appeared in the workspace. That raw capture is kept locally.

Write success and block were observed on the filesystem; the model
replies (BLOCKED / DONE-WRITE) are secondary attestation.

## What this anchor does not establish

- Native model acceptance was not re-probed per model on 0.180.0; the model catalog is the native roster, and the effort ladders come from the catalog's own `supportedReasoningEfforts`.
- No native compaction failure was observed and none was forced.
- The 0.174.0 spend-limit probe cited in the hcn skill was not repeated.
- The 0.174.0 bare-resume settings probe was repeated on 0.180.0: the saved effort `high` was kept and the reviewer recorded `auto_review` (`.evidence/codex-followups/README.md`). Provider restoration and permission profiles were not checked.

## Captured evidence

`seven.snapshot.json` and `questions.snapshot.json` are the smoke-suite receipts. `version-source.snapshot.json` records the published npm version observation. Fresh, question, later-recall and resume-sandbox NDJSON files contain selected native identity/assistant/result records, preserved byte for byte. These are excerpts, not complete native streams.

The four app-server request schemas were generated by this CLI, not hand-edited. Native model/list captures cover visible models and includeHidden results.

The live probes use synthetic data only. Old versioned fixtures remain intact.
