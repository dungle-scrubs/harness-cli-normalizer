# claude-2.1.333 verification

Status: Anchor (npm latest already 2.1.334; claude's own installer has not
reached it, so the installed and verified target is 2.1.333).

Seven compatibility cells and the question probe passed on Claude 2.1.333 with
sonnet on 2026-12-02, run by the lead from its signed-in shell (the worker's
own shell has no working Claude sign-in: fresh processes get "OAuth session
expired and could not be refreshed" against the default `~/.claude` store on
every local binary - 2.1.330, 2.1.332, 2.1.333 - while the lead's shell, whose
`CLAUDE_CONFIG_DIR` points at the `~/.claude_47_pixels` store, authenticates;
the failed-auth captures are retained in the evidence tree under
`diagnostics/failed-auth-run/`). The worker built this fixture from the lead's
captures only. Fresh and resumed native context estimates passed (2,993 and
12,487 tokens; 1,000,000 context window, 967,000 input limit), and the
original synthetic source transcript hash did not change. Automatic compaction
completed (88,731 to 1,681 tokens); a later process recalled HERON-CLAUDE-442.
No native compaction failure was observed in the successful qualifying run,
and no failure outcome was forced. The npm source remains
@anthropic-ai/claude-code.

Malformed and failed accounting operations remain unavailable through the
deterministic inspect-context suite (test/cli/inspect-context.test.ts), which
validates the operation independent of version metadata; no live malformed
probe was re-run for this anchor.

## Probe settings

- Tool isolation on the accounting and compaction probes: `--tools '' --strict-mcp-config --mcp-config {"mcpServers":{}}`; the compact turn and the later recall pass the same. The seven-scenario and question smokes run with the harness's default tools (their init lists 36 tool entries: 28 built-ins plus eight tools contributed by the connected claude.ai remote MCP server; the second configured remote server is needs-auth and contributes none).
- The executable under test was the machine's own claude at
  ~/.local/share/claude/versions/2.1.333 (~/.local/bin/claude), the binary
  `hcn inspect claude --runtime` selects. `version-source.snapshot.json` records the
  npm observation: at capture time the latest dist-tag was 2.1.334 while the
  installed target stayed 2.1.333.
- The compaction ladder's compact turn resumed the session with `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=2` exported for that child only (88,731 to 1,681 tokens). Lowered thresholds are a probe setting, not an HCN default.
- The accounting probes rendered `--setting-sources project`, the adapter's discovery option, and this generation observed the 1M model default window on claude-sonnet-5-5: 1,000,000 context window, 967,000 input limit, 2,993 tokens fresh and 12,487 tokens on the resumed fork. The 2.1.329 and 2.1.330 generations observed a 500,000/467,000 env-sourced window under the same flag; the reported window follows the probing shell's environment and the setting scope, not the version.
- The ladder used `--resume` for turns after the first.
- The seed and probe transcripts resolved through the repository's own store
  root, which honours `CLAUDE_CONFIG_DIR`: the lead's probing shell points it
  at `~/.claude_47_pixels`, so `accounting-source-hashes.snapshot.json`
  records that store's transcript path.

## Init deltas versus the 2.1.330 anchor

- The init capture lists 28 built-in tools. WebFetch stays absent, as on
  2.1.329 and 2.1.330: an unauthenticated 2.1.333 probe (no account or
  organization policy could be fetched) listed WebFetch, while every
  authenticated capture omits it, which supports the account/organization
  gating read over a harness default (CLAUDE_CODE_DISABLE_WEB_FETCH is not
  set; 2.1.323 notes organization policy can disable WebFetch). The
  descriptor keeps `defaultEnabled: false`.
- ListMcpResourcesTool, ReadMcpResourceDirTool and ReadMcpResourceTool are
  absent from this init (2.1.330 listed all three). The anchors' MCP server
  sets differ - two remote claude.ai servers connected here, nine mostly
  local servers on 2.1.330 - so version-versus-configuration attribution
  stays open; the descriptor flips them to `defaultEnabled: false` to match
  the captured init list.
- The 2.1.333 init adds one bundled skill to the 2.1.325 set:
  `claude-approvals`. Artifact, ArtifactComments, ArtifactData and
  RemoteTrigger remain in the list; Glob, Grep and TaskOutput stay absent.

## What this anchor does not establish

- Lowered thresholds do not establish full-capacity behavior or lossless recall. Summary retention is checked through marker recall, not byte-for-byte comparison.
- No native compaction failure was observed and none was forced.
- Whether the three MCP-resource tools' absence is a 2.1.333 change or follows the connected MCP server set is not established by this capture.
- The question probe passed on its first run; no rerun evidence exists this generation.

## Captured evidence

`seven.snapshot.json` and `questions.snapshot.json` are the smoke-suite receipts. `version-source.snapshot.json` records the published npm version observation. Fresh and question NDJSON files contain selected native identity/assistant/result records. Configuration-bearing hook and user frames are omitted; these are excerpts, not complete native streams. Their init records replace operator skill and command names, custom agent names, configured MCP names, configured MCP tool names, and operator-configured plugin names/paths/name-bearing sources with field-naming markers that report the original character length of the content they replace. Native commands, bundled skills (including the `claude-approvals` addition this generation lists), built-in agents and plugins, native terminal command names, native tool names and all bytes outside those configuration fields are preserved. Non-init records are unchanged.

Compaction/accounting files are selected native records. The accounting `memoryFiles` paths remain session metadata, not operator instruction content. Other fields remain unchanged.

`accounting-fresh.proof.snapshot.json` and `accounting-resume.proof.snapshot.json` are per-probe proof snapshots derived from the raw captures: the captured argv, the exact staged synthetic prompt, a frame-type listing of the complete native recording, the replayed user message, the terminal result record and the usage control response copied verbatim (each pinned by the SHA-256 of its original native line), and the adapter's accounting result. The recordings' operator hook and init frames, the initialize control response and the command_lifecycle records are omitted under an explicit excerpt note inside each proof; copied records are not edited, truncated or redacted.

The live probes use synthetic data only. Old versioned fixtures remain intact.
