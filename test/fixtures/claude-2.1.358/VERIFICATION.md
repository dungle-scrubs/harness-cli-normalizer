# claude-2.1.358 verification

Status: Anchor (npm latest and the installed target agree at 2.1.358, the
version every probe ran against).

Seven compatibility cells and the question probe passed on Claude 2.1.358
with sonnet on 2026-12-25, run unattended by the nightly harness agent from
the Mini's signed-in shell. Fresh and resumed native context estimates passed
(3,053 and 27,703 tokens; 1,000,000 context window, 967,000 input limit), and
the original synthetic source transcript hash did not change. Automatic
compaction completed (104,191 to 1,640 tokens); a later process recalled
HERON-CLAUDE-442. No native compaction failure was observed in the successful
qualifying run, and no failure outcome was forced. The npm source remains
@anthropic-ai/claude-code.

Malformed and failed accounting operations remain unavailable through the
deterministic inspect-context suite (test/cli/inspect-context.test.ts), which
validates the operation independent of version metadata; no live malformed
probe was re-run for this anchor.

## Probe settings

- Tool isolation on the accounting and compaction probes: `--tools '' --strict-mcp-config --mcp-config {"mcpServers":{}}`; the compact turn and the later recall pass the same. The seven-scenario and question smokes run with the harness's default tools. Their init lists the same 26 built-ins plus tools contributed by connected claude.ai remote MCP servers: nine in the seven-scenario capture (35 entries), one in the question capture (27 entries), as the servers finished connecting at different times.
- The executable under test was the machine's own claude at
  ~/.local/share/claude/versions/2.1.358 (~/.local/bin/claude), the binary
  `hcn inspect claude --runtime` selects. `version-source.snapshot.json` records
  the npm observation: at capture time the latest dist-tag was 2.1.358 and the
  installed target was 2.1.358.
- The smokes ran through hcn, which resolves its `sonnet` alias to
  claude-sonnet-5-5 (their init records name it). The compaction probe calls
  claude directly with `--model sonnet`, which Claude 2.1.358 resolves to
  claude-sonnet-5-6 (its init records name it). Claude's initialize reply
  likewise resolves native `opus` to claude-opus-5-6. hcn's aliases are
  unchanged.
- The compaction ladder's compact turn resumed the session with `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=2` exported for that child only (104,191 to 1,640 tokens). Lowered thresholds are a probe setting, not an HCN default.
- The accounting probes rendered `--setting-sources project` and named
  claude-sonnet-5-5. The resumed fork counts 27,703 tokens where 2.1.336
  counted 12,837: its `instructions` attachment is 12,736 tokens here
  (683 on 2.1.336). The probing shell's config directory changed between the
  two anchors (`~/.claude` here, `~/.claude_47_pixels` then), and the seed turn
  loads that directory's instruction files, so the difference follows the
  operator configuration, not the version.
- The ladder used `--resume` for turns after the first.
- The seed and probe transcripts resolved through the repository's own store
  root, which honours `CLAUDE_CONFIG_DIR` (`~/.claude` in the probing shell),
  so `accounting-source-hashes.snapshot.json` records that store's transcript
  path.

## Init deltas versus the 2.1.336 anchor

- Built-in tools: `McpTaskCheck` and `SavePlugin` are new; `Artifact`,
  `ArtifactComments`, `ArtifactData` and `DesignSync` are absent. A 2.1.353
  init under the same config directory lists the same built-ins as 2.1.358.
  The 2.1.336 capture's config directory also lists none of the four on
  2.1.358, but its account can no longer run a turn (the native result is a
  subscription 403), so version and account gating are not separated.
  WebFetch, Glob, Grep, ListMcpResourcesTool, ReadMcpResourceDirTool,
  ReadMcpResourceTool and TaskOutput stay absent, as on 2.1.336.
- Bundled skills: design, slides, artifact-diagramming, whiteboard and
  artifact-capabilities are no longer listed; eval-builder (added in 2.1.347)
  is new. The design-consent and design-revoke commands are gone.
- Built-in agents: claude-code-guide is no longer listed.
- Builtin plugins: cc-plugin-flag-gate and cc-plugin-flag are new.
- `memory_paths` and `scratchpad_path` are absent from the init record.
  The cause is not isolated: the config directory also changed.
- The init's `capabilities` array adds nine strings:
  `voice_call_talk_line_v1:next`, `ask_remote_control_permission_v1`,
  `mcp_set_servers_starts_in_v1`, `rewind_replaces_restart_v1`,
  `rewind_replaces_restart_v2`, `rewind_refuse_if_open_elsewhere_v1`,
  `draft_activity_no_model_request_v1`, `notification_turn_card_host_v1` and
  `rewind_if_unanswered_v1`. No descriptor branch reads them.
- The accounting control response adds an `autoWindowAhead` field, which the
  adapter does not read.

## What this anchor does not establish

- Lowered thresholds do not establish full-capacity behavior or lossless recall. Summary retention is checked through marker recall, not byte-for-byte comparison.
- No native compaction failure was observed and none was forced.
- The question probe passed on its first run; no rerun evidence exists this generation.

## Captured evidence

`seven.snapshot.json` and `questions.snapshot.json` are the smoke-suite receipts. `version-source.snapshot.json` records the published npm version observation. Fresh and question NDJSON files contain selected native identity/assistant/result records. Configuration-bearing hook and user frames are omitted; these are excerpts, not complete native streams. Their init records replace operator skill and command names, custom agent names, configured MCP names, configured MCP tool names, and operator-configured plugin names/paths/name-bearing sources with field-naming markers that report the original character length of the content they replace. Native commands, bundled skills, built-in agents and plugins, native terminal command names, native tool names and all bytes outside those configuration fields are preserved. Non-init records are unchanged.

Compaction/accounting files are selected native records. The accounting `memoryFiles` paths remain session metadata, not operator instruction content. Other fields remain unchanged.

`accounting-fresh.proof.snapshot.json` and `accounting-resume.proof.snapshot.json` are per-probe proof snapshots derived from the raw captures: the captured argv, the exact staged synthetic prompt, a frame-type listing of the complete native recording, the replayed user message, the terminal result record and the usage control response copied verbatim (each pinned by the SHA-256 of its original native line), and the adapter's accounting result. The recordings' operator hook and init frames, the initialize control response and the command_lifecycle records are omitted under an explicit excerpt note inside each proof; copied records are not edited, truncated or redacted.

The live probes use synthetic data only. Old versioned fixtures remain intact.
