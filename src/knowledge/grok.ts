/**
 * The grok descriptor: facts about the Grok Build CLI (`grok`) as data.
 * Live evidence: the 2026-12-14 probes against the installed 2.0.15
 * (f5c6f2a85b5a, "public 1.0.106", unified channel), the help
 * texts and the captured walls in test/fixtures/grok-2.0.15, and the
 * 2026-09-16 candidate research (docs/research/2026-09-16-cursor-and-grok-
 * build-harnesses.md section 3) re-checked against 2.0.15 where a fact is
 * relied on.
 *
 * What the live probes establish (grok 2.0.15, weekly-limited account):
 * - `grok -p <P> --output-format streaming-messages-json
 *   --include-partial-messages` emits a `system/init` line (session_id,
 *   apiKeySource, model, cwd, permissionMode, tools, slash_commands,
 *   mcp_servers, skills) then a `result` line; at the account's weekly
 *   limit the result is `subtype error_during_execution`, `is_error true`,
 *   `errors ["Weekly usage limit reached. It resets in 1 day.: Buy credits
 *   to keep going now, or upgrade your plan for more weekly usage."]`,
 *   exit 1, same text on stderr prefixed `Error: `.
 * - An isolated GROK_HOME with a fake `XAI_API_KEY` answers the same shape
 *   with `errors ["Not signed in. To authenticate without a browser, run:\n
 *   grok login --device-code\n\nAlternatively, set the XAI_API_KEY ..."]`,
 *   exit 1 (credentials never read or changed).
 * - One-shot `-r <unknown UUID>` errors promptly (no 90 s registry wait on
 *   this install): `No session found with ID: <id>. Sessions saved to the
 *   session registry weren't searched: no live xAI login is stored here;
 *   run `grok login` to search them.`, exit 1 - resume.onMissing "error".
 * - ACP stdio (`grok agent stdio`): `initialize` then `session/new {cwd,
 *   mcpServers: []}` work with no inference; session/new returns sessionId
 *   (a minted UUID), modes, models (56 ids routed through xAI), and
 *   configOptions (model, reasoning_effort low/medium/high/xhigh, fast).
 *   `session/set_config_option` accepts a BARE string value (the guide's
 *   `value: {value: "low"}` form is rejected `-32602 untagged enum
 *   SessionConfigOptionValue`); the response returns the complete updated
 *   option list. Unknown methods answer -32601. `session/resume` /
 *   `session/load` of an unknown id answer `-32603 Path not found.` at
 *   once. An idle `session/cancel` notification leaves the process alive.
 *   `session/prompt` answers the weekly-limit JSON-RPC error
 *   `{code: -32003, message: "Rate limited", data: {message: "Weekly
 *   usage limit reached...", failure: "usage_pricing_required"}}` after
 *   `_x.ai/session_notification` (turn_completed, stop_reason rate_limit)
 *   and `_x.ai/session/prompt_complete` (stopReason rate_limit).
 * - The agent grammar: options go between `agent` and the mode word
 *   (`grok agent --model x stdio` parses; `grok agent stdio --model x`
 *   is `unexpected argument`), so hcn puts `--no-leader` before `stdio`.
 *   Initialize and session/new succeeded with this flag.
 * - The store groups sessions by URL-encoded cwd
 *   (`~/.grok/sessions/%2Ftmp%2Fx/<id>/`; every byte outside
 *   `[A-Za-z0-9-._~]` percent-encodes, uppercase hex; verified with
 *   space, `.`, `~`, `+`, parens, `!`, `*`, `'`, non-ASCII). Over 255
 *   encoded bytes grok switches to `<last-component>-<16 hex>` with a
 *   `.cwd` file - a fallback whose hash is unverified, so hcn's slug
 *   stays the plain encoding and the divergence is recorded here.
 *
 * What is NOT claimed: the anchor stays 0.0.0 - `bun run smoke:seven` and
 * `bun run smoke:questions` must run green for grok before
 * `verifiedAgainst` becomes 2.0.15, and they cannot until the account's
 * weekly limit resets (~2026-12-15). Successful inference, token streaming,
 * tool calls over either lane, the
 * `session/request_permission` request shape, usage counts, compaction and
 * escalation are all pending that capture; the success-path code is written
 * from the ACP schema and grok's user guide and marked in the report.
 */
import { deepFreeze, type HarnessDescriptor, UUID_SHAPE } from "./descriptor.js";
import { SHARED_AUTH_MATCHERS, SHARED_LIMIT_MATCHERS } from "./matchers.js";

export const grokCli: HarnessDescriptor = deepFreeze({
  name: "grok",
  // Transcript reading is out of scope for the first slice: grok files a
  // session as a DIRECTORY of files (updates.jsonl, chat_history.jsonl,
  // summary.json, ...) rather than one file per session, and no transcript
  // reader is claimed. A null transcript makes `hcn transcript grok`
  // report divergence instead of inventing a reader.
  transcript: null,
  bin: "grok",
  // 0.0.0 until smoke:seven and smoke:questions run green for grok (the
  // account's weekly usage limit blocks them until ~2026-12-15). The
  // non-inference facts above ARE live 2.0.15 evidence; the anchor is the
  // update pipeline's "fully verified" mark, so it waits for the smoke
  // transcription. See the header comment.
  verifiedAgainst: "0.0.0",
  // The binary's `--version` self-reports the channel line
  // ("grok 2.0.15 (f5c6f2a85b5a, public 1.0.106) [unified]"), while npm's
  // @xai-official/grok latest tracks the PUBLIC line (1.0.112 today) -
  // two version numbers that move together but never compare equal, so an
  // npm source would read as permanent "ahead"/drift and never detect a
  // release. The installed `--version` IS the comparable line: the binary
  // self-updates and check:versions/nightly compare against the anchor
  // locally, exactly like muse.
  versionSource: { kind: "installed" },
  launch: {
    baseFlags: [],
    subcommands: [],
    // Headless mode is the `-p <PROMPT>` flag and its value; the prompt
    // must sit right behind the flag (grok reads the next word after -p's
    // value as a command when it names one, so hcn never leaves the prompt
    // dangling after other flags).
    promptStyle: "flag-value",
    promptFlag: "-p",
    // Trailing native flags parse after the prompt (the captured runs and
    // every probe pass `--output-format ...` there), so a tail after hcn's
    // bare `--` appends verbatim.
    passthrough: "after-argv",
    // `--output-format streaming-messages-json` is the Claude-shaped wire
    // (system/init, assistant/user message bodies, a terminal result);
    // `--include-partial-messages` adds the Messages streaming framing
    // whose `content_block_delta` text deltas give token granularity.
    streamFlags: ["--output-format", "streaming-messages-json", "--include-partial-messages"],
    // `-s/--session-id <UUID>` names a NEW session (errors if the id exists
    // under the target directory); it never resumes.
    idFlag: "-s",
  },
  resume: {
    style: "flag",
    flag: "--resume",
    aliases: ["-r"],
    idShape: UUID_SHAPE,
    // Probed 2026-12-14: an unknown UUID errors promptly with "No session
    // found with ID: ...", exit 1 (no silent fresh session, and no 90 s
    // registry wait on this install).
    onMissing: "error",
    extraFlags: [],
  },
  // Start a dedicated ACP agent so process-wide memory settings apply.
  // Identity comes from initialize and the session open requests,
  // the model and effort through `session/set_config_option` written at
  // open, sends through `session/prompt`. The agent mints the session id
  // (idFlag null) and resume is a protocol method choice (resumeFlag
  // null, like codex app-server): `session/new` fresh, `session/resume`
  // with the caller's id (both verified: session/resume of an unknown id
  // answers -32603 "Path not found."). A prompt's JSON-RPC RESPONSE ends
  // its turn (stopReason end_turn/max_tokens/max_turn_requests/refusal/
  // cancelled); an error response ends it failed, classified through the
  // limit and auth matchers off error.data.message. Agent-to-client
  // requests are answered so the agent never hangs: session/
  // request_permission with the cancelled outcome, any unknown method with
  // -32601. No fs or terminal client capabilities are advertised.
  sessionMode: {
    flags: ["agent", "--no-leader", "stdio"],
    disableMemoryEnv: { GROK_MEMORY: "0" },
    idFlag: null,
    resumeFlag: null,
    input: { kind: "acp-jsonrpc" },
    // No native queue/steer mechanism is verified over ACP (grok's
    // _x.ai/queue notifications hint at one, but its semantics are
    // unprobed), so no explicit delivery mode is offered. Interrupt is
    // `session/cancel`, settled by the prompt response's `cancelled`
    // stopReason per the ACP contract.
    controls: { delivery: [], interrupt: { toolCancellation: "best-effort" } },
    // The turn delimiter is the prompt's own JSON-RPC RESPONSE, correlated
    // by the send id it answers - no static field identifies it, so this
    // record is a documentation marker the acp decoder never matches (it
    // routes every JSON-RPC record by correlation before any turnEnd
    // matching runs).
    turnEnd: { method: "session/prompt-response" },
    identityProbe: { command: "session/new", responseIdField: "result.sessionId" },
  },
  output: {
    pins: [
      {
        flags: ["-p", "--output-format", "streaming-messages-json", "--include-partial-messages"],
        granularity: "token",
      },
    ],
    floor: "none",
    flagAliases: { "--single": "-p" },
    // No echo records: every over-long line is judged on its own.
    echoRecords: null,
  },
  identity: {
    authority: "caller-assigned",
    // Every line of the messages format carries session_id; an empty match
    // reads it off any record that has one (opencode's shape), so the
    // not-signed-in init line with session_id "" announces nothing instead
    // of erroring as malformed.
    announce: { match: {}, idField: "session_id" },
  },
  limitMatchers: [
    // Captured 2026-12-14 (test/fixtures/grok-2.0.15): the weekly-limit
    // wall rides the result record's errors[] and stderr, and the ACP
    // prompt response's error.data.message. Must precede the shared
    // usage-limit matcher (first match wins).
    { pattern: "weekly usage limit reached", flags: "i", code: "weekly-limit" },
    ...SHARED_LIMIT_MATCHERS,
  ],
  authMatchers: [
    // Captured 2026-12-14 on both lanes: one-shot errors[] + stderr, ACP
    // session/new error -32000 "Authentication required".
    { pattern: "not signed in", flags: "i", kind: "not-logged-in" },
    { pattern: "authentication required", flags: "i", kind: "not-logged-in" },
    ...SHARED_AUTH_MATCHERS,
  ],
  // `--always-approve` (aliases --yolo, --dangerously-skip-permissions):
  // the documented unattended switch. `--trust` is deliberately absent -
  // it persists folder trust across processes (hidden from help).
  autonomy: { flag: "--always-approve" },
  vocabulary: {
    modelFlag: "-m",
    // The catalog is account-dependent: session/new's models list held 56
    // ids routed through xAI (grok, claude, gpt, gemini, ...) on this
    // account, and `grok models` lists a different set without auth. No
    // list is curated and the vocabulary stays extensible (the opencode
    // stance): a clean unknown selector passes argv validation and the
    // harness answers it.
    models: [],
    aliases: {},
    // From the 2.0.15 session/new configOptions (reasoning_effort's
    // options low/medium/high/xhigh). The CLI --reasoning-effort documents
    // more levels (none/minimal/.../max) and the agent-mode guide lists
    // minimal; the option the settings op sets is this four-rung ladder,
    // so that is the closed vocabulary hcn renders.
    efforts: ["low", "medium", "high", "xhigh"],
    extensible: true,
  },
  store: {
    // URL-encoded cwd groups sessions (verified on disk; see the header).
    // The >255-byte slug+hash fallback is NOT implemented - its hash is
    // unverified - so a path that long resolves to the plain encoding and
    // the guard misses (recorded in the descriptor comment and report).
    template: "{root}/{cwdSlug}/{sessionId}",
    cwdSlug: "url-encoded",
    rootEnv: [{ name: "GROK_HOME", suffix: "sessions" }],
    defaultRoot: "{home}/.grok/sessions",
  },
  contextInspection: null,
  // Compaction is out of scope for the first slice: no claim either way
  // until a live capture shows which channel reports it (streaming-json
  // has auto_compact_* events and the messages format a compact_boundary
  // system record, but neither was captured).
  nativeContextManagement: null,
  // No compaction signal was captured, so silence here is absence of
  // reporting, not absence of compaction.
  compactionReporting: null,
  // `-c/--continue` resumes the most recent session in the cwd,
  // headless-legal per the headless-mode guide. Rendered from the docs;
  // the live end-to-end run waits for the limit reset.
  resumeLast: {
    flag: "-c",
    headless: true,
    warning:
      "hcn: --resume-last resumes the most-recent grok session in {cwd}; the most recent session may be a killed, failed, or unrelated run's session; grok continues the session in place, so this run writes that session's history",
  },
  // No setting-source selection flag (issue #457 is claude-only).
  settingSources: null,
  // `-p <PROMPT>` never reads stdin ("Headless mode does not read piped
  // stdin into the prompt"), and the captured runs exited with stdin
  // inherited.
  stdin: "inherit",
  presence: {
    headlessMarkers: ["-p", "--single", "--prompt-json", "--prompt-file", "agent"],
  },
  capabilities: {
    vision: false,
    images: false,
    streamingByMode: {
      "headless-turn": "token",
      "headless-session": "token",
      interactive: "none",
    },
    session: true,
  },
  // No escalation observation exists for grok: no hcn-question block was
  // ever observed (nothing ran - the account is at its weekly limit).
  escalation: { supported: false },
  turnOptions: {
    effort: {
      kind: "effort",
      render: { kind: "flag-value", flag: "--reasoning-effort" },
    },
    // --no-memory / GROK_MEMORY=0 disable cross-session memory for the
    // process (documented + in --help).
    memory: {
      kind: "toggle",
      polarity: "disables",
      render: { kind: "flag-list", flags: ["--no-memory"] },
    },
  },
  // No per-skill CLI surface on the run grammar (skills load from
  // ~/.grok/skills and the compat directories with no flag).
  skills: null,
  tools: {
    // 2.0.15 init lists all 21 built-ins for --tools "" and zero for
    // --disallowed-tools with all 21 ids plus --disable-web-search.
    // --tools read_file also offers search_tool and use_tool.
    includeFlag: "--tools",
    excludeFlag: "--disallowed-tools",
    emptyIncludeMeans: "all",
    implicitIncludes: ["search_tool", "use_tool"],
    includeIsStrictAllowlist: true,
    builtins: [
      { name: "Delete", defaultEnabled: true, canonical: null },
      { name: "ask_user_question", defaultEnabled: true, canonical: null },
      { name: "exit_plan_mode", defaultEnabled: true, canonical: null },
      { name: "glob", defaultEnabled: true, canonical: "glob" },
      { name: "grep", defaultEnabled: true, canonical: "grep" },
      { name: "image_edit", defaultEnabled: true, canonical: null },
      { name: "image_gen", defaultEnabled: true, canonical: null },
      { name: "image_to_video", defaultEnabled: true, canonical: null },
      { name: "list_dir", defaultEnabled: true, canonical: "list" },
      { name: "read_file", defaultEnabled: true, canonical: "read" },
      { name: "reference_to_video", defaultEnabled: true, canonical: null },
      { name: "run_terminal_command", defaultEnabled: true, canonical: "shell" },
      { name: "search_replace", defaultEnabled: true, canonical: "edit" },
      { name: "search_tool", defaultEnabled: true, canonical: null },
      { name: "send_feedback", defaultEnabled: true, canonical: null },
      { name: "spawn_subagent", defaultEnabled: true, canonical: "subagent" },
      { name: "todo_write", defaultEnabled: true, canonical: null },
      { name: "use_tool", defaultEnabled: true, canonical: null },
      { name: "web_fetch", defaultEnabled: true, canonical: "web-fetch" },
      { name: "web_search", defaultEnabled: true, canonical: "web-search" },
      { name: "write", defaultEnabled: true, canonical: "write" },
    ],
    categories: [
      {
        key: "web",
        disableFlag: "--disable-web-search",
        configKey: null,
        canonical: ["web-fetch", "web-search"],
      },
    ],
    // --disallowed-tools removes tools from the offered set (documented
    // "Built-in tools to remove"), like claude's and pi's lists.
    denySemantics: "remove-from-set",
  },
});
