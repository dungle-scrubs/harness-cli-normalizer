/**
 * The claude-code descriptor: facts about the `claude` CLI as data, verified
 * against claude 2.1.358 (test/fixtures/claude-2.1.358), with prior-anchor
 * evidence in test/fixtures/claude-2.1.336, claude-2.1.334, claude-2.1.333,
 * claude-2.1.330, claude-2.1.329 and test/fixtures/claude-2.1.312, and
 * historical context/decode evidence
 * in test/fixtures/claude-2.1.288, claude-2.1.296 and claude-2.1.304, and the
 * 00-chat-substrate spike evidence (A-001, A-002, A-005). No process logic
 * lives here.
 *
 * Discovery: claude 2.1.233 has no isolated instruction-file toggle.
 * `--bare` would stop `CLAUDE.md` discovery, but it also skips hooks, LSP,
 * plugin sync, auto-memory and keychain reads, and forces auth to
 * `ANTHROPIC_API_KEY` / `apiKeyHelper` (OAuth never read) - so a caller
 * authenticated via OAuth would break. The descriptor therefore offers no
 * `instructionFiles` facet and a call passing it must refuse. Likewise
 * `tools` has no discovery flag on claude and refuses. The explicit
 * tool-free isolation composite below accepts the bare-mode auth cost and
 * disables native tools too. It is separate from a granular discovery facet.
 *
 * Effort: A-002 showed `--effort bogus` warns on stderr and runs at DEFAULT
 * effort, exit 0, with nothing echoed in the stream. The library-side
 * `validateEffort` refusal is therefore load-bearing, not cosmetic.
 */
import { deepFreeze, type HarnessDescriptor, UUID_SHAPE } from "./descriptor.js";
import { SHARED_AUTH_MATCHERS, SHARED_LIMIT_MATCHERS } from "./matchers.js";
import { CLAUDE_TRANSCRIPT } from "./transcript/claude.js";

const STREAM_INPUT_FLAGS = ["--input-format", "stream-json"] as const;

export const claudeCode: HarnessDescriptor = deepFreeze({
  name: "claude",
  transcript: CLAUDE_TRANSCRIPT,
  bin: "claude",
  verifiedAgainst: "2.1.358",
  versionSource: { kind: "npm", package: "@anthropic-ai/claude-code" },
  launch: {
    baseFlags: ["-p"],
    subcommands: [],
    promptStyle: "positional",
    // Passthrough placement (ADR 0003, probed 2026-09-17 on claude
    // 2.1.274): appended native flags parse once hcn's bare `--` is gone
    // (an appended `--session-id <uuid>` is honored as the session id; a
    // bogus flag is rejected natively as an unknown option). The tail
    // renders past hcn's own argv with no separator.
    passthrough: "after-argv",
    // Print mode accepts piped text. Keep ordinary argv introspection
    // stable while staying below per-argument limits for large requests.
    stdinPrompt: { argument: "", aboveBytes: 65_536 },
    // A headless turn launches with the full stream-json output set so the
    // runner can decode identity/limits and stream token deltas; bare -p
    // (granularity none) is a degraded invocation this builder never emits.
    streamFlags: ["--output-format", "stream-json", "--verbose", "--include-partial-messages"],
    idFlag: "--session-id",
  },
  resume: {
    // A-005: claude resumes are id-stable - the caller-assigned id survives
    // every resume, so there is no rotation handling. Forking is the
    // explicit --fork-session flag (deliberate branching) on the resume-id
    // path, and the default on the resume-last path (RFC-06: --continue
    // --fork-session, so a most-recent turn never writes the parent file).
    style: "flag",
    flag: "--resume",
    aliases: ["-r"],
    idShape: UUID_SHAPE,
    onMissing: "error",
    extraFlags: ["-p"],
  },
  sessionMode: {
    // A-001: one process, many turns; `result` delimits turns; mid-turn sends
    // queue. Token deltas require this exact output flag set.
    // sessionMode.flags is the complete flag list after the binary, so -p
    // lives here rather than being inherited from launch.baseFlags.
    // claude has two session-id flags with opposite unknown-id behaviour:
    // `--session-id` NAMES a fresh session (creates if missing, silent) while
    // `--resume` RESTORES an existing one (refuses unknown id, exit 1
    // "No conversation found" - verified phase11,
    // test/fixtures/phase11-claude-session-resume/resume-unknown-id.stderr.txt).
    // `idFlag` is the naming flag (`--session-id`); `resumeFlag` is the
    // restoring flag (`--resume`) - distinct as data so the renderer cannot
    // pick the wrong one. Unknown-id behaviour reuses `resume.onMissing:
    // "error"` as the single source; sessionMode does not restate it.
    // Verified phase11 (test/fixtures/phase11-claude-session-resume):
    // `session-id-establish.ndjson` creates with `--session-id`, and
    // `resume-restores.ndjson` restores the same id with `--resume` and
    // recalls codeword "pomegranate".
    // The setting-sources default (project) renders from the descriptor's
    // `settingSources` fact (issue #457), so an explicit --setting-sources
    // replaces it in one place.
    flags: [
      "-p",
      ...STREAM_INPUT_FLAGS,
      "--output-format",
      "stream-json",
      "--include-partial-messages",
      "--verbose",
    ],
    idFlag: "--session-id",
    resumeFlag: "--resume",
    input: { kind: "claude-sdk-user-message" },
    // Issue #426, verified 2.1.312: priority "later" runs as a later native
    // turn, priority "next" can join the current turn (one result names both
    // input uuids). Issue #429: interruption is the native `interrupt`
    // control request. This is the curated potential support; a running
    // process offers it only once its system/init advertises
    // interrupt_receipt_v1 (Agent SDK reference, SDKControlInterruptResponse).
    // A success response only acknowledges the request; a result with
    // terminal_reason aborted_streaming or aborted_tools confirms it.
    controls: {
      delivery: ["queue", "steer"],
      interrupt: { toolCancellation: "best-effort" },
      // Issue #454/#455, verified 2.1.319 with --permission-prompt-tool
      // stdio: each permission-gated tool call (including AskUserQuestion
      // and ExitPlanMode, which carry requires_user_interaction instead of
      // description/permission_suggestions) arrives as a can_use_tool
      // control request and the child waits for the host's control_response.
      // An allow reply carries updatedInput (AskUserQuestion answers ride
      // inside it); a deny reply's message reaches the model as the tool
      // result; an interrupt while a request waits makes the child send
      // control_cancel_request for it. Claude resolves deny rules, hooks
      // and managed policy BEFORE it asks; the channel adds no rule of
      // its own. Session-only: the one-shot run lane has no host answering.
      approvals: {
        kind: "claude-can-use-tool",
        spawnFlags: ["--permission-prompt-tool", "stdio"],
      },
      // Background jobs (verified 2.1.319, evidence 2026-11-09): stopping
      // one is the native `stop_task` control request, answered by a
      // control_response. The receipt says only that the request was sent;
      // the job's own end arrives on the stream as a task_updated /
      // task_notification pair, which hcn emits as `background` events.
      stopBackground: { kind: "claude-stop-task" },
    },
    turnEnd: { type: "result" },
    identityProbe: null,
    // Issue #443: the claude session grammar carries the run permission
    // dimensions: --allowedTools/--disallowedTools (the tool lists),
    // --permission-mode/--tools (the access presets) and
    // --dangerously-skip-permissions (an autonomy grant). The claude
    // session has NO discovery.tools facet, so `--no-tools` still refuses
    // here exactly as it refuses on a turn.
    permissions: "run",
    // The session grammar IS the run grammar: the print-mode flag set the
    // one-shot lane drives, plus the stream-input flags and the session
    // id flag. Probed live on 2.1.337 (2026-12-08; the descriptor anchor
    // was then 2.1.336) with the full run spawn configuration on one session
    // argv - the system-prompt pair, the extensions facet
    // (--setting-sources project) and the skills facet
    // (--disable-slash-commands, given twice: once as the facet render,
    // once in the tail) plus the native tail --restricted, --settings,
    // --strict-mcp-config, --mcp-config, --permission-prompts none and
    // --no-session-persistence: exit 0, a result record, the reply
    // following the appended prompt rule (WALRUS probe), skills and
    // slash_commands empty, and no MCP servers under --strict-mcp-config.
    // So the run turn-option renders and the passthrough tail ride the
    // session spawn through the same renderers a one-shot launch uses.
    turnOptions: "run",
    passthrough: "after-argv",
  },
  output: {
    // --output-format/--include-partial-messages only work with --print, so
    // -p is part of the pin, not an accident of the builders.
    pins: [
      {
        flags: ["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages"],
        granularity: "token",
      },
    ],
    floor: "none",
    flagAliases: { "--print": "-p" },
    // No echo records: every over-long line is judged on its own.
    echoRecords: null,
  },
  identity: {
    authority: "caller-assigned",
    announce: { match: { type: "system", subtype: "init" }, idField: "session_id" },
  },
  limitMatchers: [
    // Observed phrasings from the live CLI (ported from lucid v1's limits.ts):
    // "You've hit your session limit · resets 6:30pm"
    { pattern: "you'?ve hit your session limit", flags: "i", code: "session-limit" },
    // "You've hit your weekly limit · resets 2am (Asia/Bangkok)"
    { pattern: "you'?ve hit your weekly limit", flags: "i", code: "weekly-limit" },
    ...SHARED_LIMIT_MATCHERS,
  ],
  authMatchers: [
    // A detached process cannot read Keychain creds, and misreading that as
    // "not logged in" sends the human to redo a login that was never broken.
    { pattern: "oauth session expired|could not be refreshed", flags: "i", kind: "expired" },
    { pattern: "failed to authenticate", flags: "i", kind: "expired" },
    { pattern: "not logged in|please run \\/login", flags: "i", kind: "not-logged-in" },
    ...SHARED_AUTH_MATCHERS,
  ],
  autonomy: { flag: "--dangerously-skip-permissions" },
  vocabulary: {
    modelFlag: "--model",
    // https://platform.claude.com/docs/en/models/fable-5-2/overview
    // https://platform.claude.com/docs/en/models/opus-5-5/overview
    // claude-opus-5-6: accepted by Claude Code 2.1.357 on 2026-12-24.
    // claude-sonnet-5-6, claude-opus-4-8, claude-opus-4-7 and claude-opus-4-6:
    // listed by Claude Code 2.1.358's initialize reply and answered live turns
    // on 2026-12-25 (the native init and assistant records named each id).
    // claude-sonnet-5-5 (issue #333):
    // https://platform.claude.com/docs/en/models/sonnet-5-5/whats-new-sonnet-5-5
    // Haiku 5.5: https://code.claude.com/docs/en/model-config#model-aliases
    models: [
      "claude-fable-5-2",
      "claude-fable-5-1",
      "claude-fable-5",
      "claude-opus-5-6",
      "claude-opus-5-5",
      "claude-opus-5",
      "claude-opus-4-8",
      "claude-opus-4-7",
      "claude-opus-4-6",
      "claude-sonnet-5-6",
      "claude-sonnet-5-5",
      "claude-sonnet-5",
      "claude-haiku-5-5",
      "claude-haiku-4-5-20251001",
    ],
    aliases: {
      fable: "claude-fable-5-2",
      opus: "claude-opus-5-5",
      sonnet: "claude-sonnet-5-5",
      haiku: "claude-haiku-5-5",
    },
    efforts: ["low", "medium", "high", "xhigh", "max"],
    // Claude Code 2.1.358's initialize reply lists supportedEffortLevels per
    // model. Opus 4.6 lists no xhigh. Haiku 4.5 reports no effort support at
    // all; its entry predates this listing and is left as it was.
    effortsByModel: {
      "claude-opus-4-6": ["low", "medium", "high", "max"],
    },
    extensible: false,
  },
  store: {
    // Verified against the A-001 fixture's memory_paths slug and real
    // ~/.claude/projects entries: '/', '.' -> '-'; '_' preserved.
    template: "{root}/{cwdSlug}/{sessionId}.jsonl",
    cwdSlug: "dash-separators",
    rootEnv: [{ name: "CLAUDE_CONFIG_DIR", suffix: "projects" }],
    defaultRoot: "{home}/.claude/projects",
  },
  nativeContextManagement: {
    kind: "native-session-auto-compaction",
    modes: ["headless-turn"],
  },
  contextInspection: {
    kind: "claude-control-v1",
    flags: [...STREAM_INPUT_FLAGS, "--no-session-persistence", "--replay-user-messages"],
    forkFlag: "--fork-session",
  },
  // RFC-06: `-c, --continue` continues the most recent conversation
  // (observed on 2.1.274, 2026-09-17). Re-probed on 2.1.336 (2026-12-04):
  // plain --continue with no session, and after corrupting the probe's own
  // transcript, ran a fresh turn and exited 0. Subsequent fork and hcn
  // runs in those same directories passed too, but could resume the fresh
  // turn, so they do not independently test the missing-session case.
  // The fork half renders from contextInspection.forkFlag on this path.
  // Claude's system records carry both edges: a `compacting` status opens
  // the pause and the `compact_boundary` record closes it with the counts.
  // A failed compaction reports through the status record's
  // `compact_result`. Claude has been observed sending two `compacting`
  // records for one compaction, so a counting consumer counts ends.
  // Re-probed on 2.1.312, 2.1.329, 2.1.330, 2.1.333, 2.1.334, 2.1.336 and
  // 2.1.358 (test/fixtures/claude-2.1.358): the same sequence, status=compacting,
  // compact_result=success, compact_boundary, then the summary and the
  // answer.
  compactionReporting: {
    source: "stream",
    states: ["started", "compacted", "failed"],
    tokens: true,
  },
  resumeLast: {
    flag: "--continue",
    headless: true,
    warning:
      "hcn: --resume-last forks the most-recent claude session in {cwd} under a new fork id; the most recent session may be a killed, failed, or unrelated run's session; claude starts a fresh session with exit 0 when no session is resumable in {cwd}",
  },
  // Issue #457, verified 2.1.319: --setting-sources selects which settings
  // scopes the child loads. The session default stays `project` (D-025:
  // isolates the child from user-level hooks); a caller can widen it to
  // user,project,local - a user-level permissions.allow then applies. A
  // one-shot launch with no selection renders nothing, as it always has
  // (claude's own native default applies).
  settingSources: {
    kind: "argv-flag",
    flag: "--setting-sources",
    values: ["user", "project", "local"],
    defaults: ["project"],
  },
  stdin: "inherit",
  presence: {
    headlessMarkers: ["-p", "--print"],
  },
  capabilities: {
    vision: true,
    images: true,
    streamingByMode: {
      "headless-turn": "token",
      "headless-session": "token",
      interactive: "message",
    },
    session: true,
  },
  // Escalation provenance: the `model` below is the escalation probe's
  // own model (what asked when instructed), not the runtime model - the
  // harness self-attests that on its stream and the decoder fills the
  // re-emitted identity's observedOn from it.
  escalation: {
    supported: true,
    observedOn: { harness: "claude", model: "sonnet", version: "2.1.358", date: "2026-12-25" },
  },
  turnOptions: {
    // CLAUDE_CODE_AUTO_COMPACT_WINDOW takes precedence over this flag.
    contextWindow: {
      kind: "integer",
      min: 100000,
      max: 1000000,
      render: { kind: "flag-value", flag: "--autocompact" },
    },
    // Native CLI reference: bare removes discovery; the empty built-in list and
    // MCP deny remove tool access. Resume and native overrides are refused.
    isolation: {
      kind: "enum",
      values: ["tool-free"],
      resumeRender: null,
      render: {
        kind: "flag-list",
        flags: ["--bare", "--tools", "", "--disallowedTools", "mcp__*", "--strict-mcp-config"],
      },
    },
    effort: { kind: "effort", render: { kind: "flag-value", flag: "--effort" } },
    // issue #48, live-verified 2.1.235: --system-prompt replaces the built-in
    // prompt; --exclude-dynamic-system-prompt-sections strips the dynamic
    // sections (git state, directory listing) that ride even under a
    // replacement. hcn pairs them - a payload-stripping replacement without
    // the exclusion keeps injected sections. Verified live: the pair changes
    // model behavior (NAKED-HAIKU probe vs BASELINE-OK).
    systemPrompt: {
      kind: "prompt-text",
      render: {
        kind: "flag-value",
        flag: "--system-prompt",
        extraFlags: ["--exclude-dynamic-system-prompt-sections"],
      },
    },
    appendSystemPrompt: {
      kind: "prompt-text",
      render: { kind: "flag-value", flag: "--append-system-prompt" },
    },
    // Named-agent selection (map #288). Probed live on 2.1.283: --agent
    // composes with -p headless and with --resume (the same native session
    // id continues), so resume inherits the launch render. An unknown name
    // is claude's own native error (exit 1, before model work) whose text
    // lists the roster - the name passes through unvalidated beyond the
    // selector rule.
    agent: {
      kind: "selector",
      render: { kind: "flag-value", flag: "--agent" },
    },
    discovery: {
      kind: "discovery",
      facets: {
        extensions: {
          polarity: "disables",
          render: { kind: "flag-list", flags: ["--setting-sources", "project"] },
        },
        skills: {
          // Phase 0 (claude-tool-interplay.md probe 4): --disable-slash-commands
          // removes the Skill tool AND all skills listing - verified a full
          // skills-off switch, not just command dispatch. --setting-sources
          // project stays the extensions-facet spelling (settings scope).
          polarity: "disables",
          render: { kind: "flag-list", flags: ["--disable-slash-commands"] },
        },
      },
    },
    // --tools restricts built-ins, not MCP; explicit MCP denial overrides
    // existing approvals, which dontAsk alone would still honor. Web requests
    // retain native approval policy; this is not filesystem/network confinement.
    // Write pairs edit approval with native sandboxed Bash; startup must succeed.
    access: {
      kind: "access",
      renders: {
        read: {
          render: {
            kind: "flag-value",
            flag: "--tools",
            extraFlags: ["--permission-mode", "dontAsk", "--disallowedTools", "mcp__*"],
          },
          value: "Read,Grep,Glob,WebFetch,WebSearch",
          argvPlacement: "after-prompt",
        },
        write: {
          render: {
            kind: "json-settings",
            flag: "--settings",
            extraFlags: ["--permission-mode", "acceptEdits"],
            value: {
              sandbox: {
                enabled: true,
                autoAllowBashIfSandboxed: true,
                allowUnsandboxedCommands: false,
                failIfUnavailable: true,
                filesystem: { disabled: false },
              },
            },
          },
        },
      },
    },
    // Persistent auto-memory (loads ~/.claude/projects/<slug>/memory/ into
    // the system prompt each session) is disabled ONLY via env var - there
    // is no argv flag. Live-verified 2.1.241 (evidence:
    // test/fixtures/memory-dimension/): the stream-json init event carries
    // memory_paths.auto without the var, drops it entirely under
    // CLAUDE_CODE_DISABLE_AUTO_MEMORY=1, and keeps it under =false - the
    // var is parsed as a boolean, so "1" is the unambiguous disable.
    // --bare also skips auto-memory but at unacceptable cost (see the
    // header comment), and settings.json autoMemoryEnabled:false is a
    // config-file change, not a per-call surface.
    memory: {
      kind: "toggle",
      polarity: "disables",
      render: { kind: "env", name: "CLAUDE_CODE_DISABLE_AUTO_MEMORY", value: "1" },
    },
  },
  // Phase 0 fixtures: claude-tool-interplay.md. include is a permission
  // grant (Bash, Edit stay visible under --allowedTools Read); only the
  // disallow flag reshapes the model-visible set. Both flags together
  // compose, deny winning on overlap. Patterns (Bash(git *)) valid in both
  // lists; unknown PATTERN spellings warn on stderr, unknown exact names
  // are the silent-acceptance hazard the curated vocabulary guards.
  // --tools (not these flags) is the flag that limits which built-in tools
  // exist; the access read preset names its closed inventory there.
  skills: { loadFlag: null, overridesVia: "settings-skilloverrides" },
  tools: {
    includeFlag: "--allowedTools",
    excludeFlag: "--disallowedTools",
    includeIsStrictAllowlist: false,
    builtins: [
      // New in the 2.1.329 init capture; artifacts surface alongside Task.
      // Absent, with DesignSync, from the 2.1.353 and 2.1.358 init captures
      // (2026-12-25). The config directory that listed them on 2.1.336 no
      // longer lists them on 2.1.358 either, but its account can no longer
      // run a turn, so version and account gating are not separated.
      // defaultEnabled false matches the captured init list.
      { name: "Artifact", defaultEnabled: false, canonical: null },
      { name: "ArtifactComments", defaultEnabled: false, canonical: null },
      { name: "ArtifactData", defaultEnabled: false, canonical: null },
      { name: "Bash", defaultEnabled: true, canonical: "shell" },
      { name: "CronCreate", defaultEnabled: true, canonical: null },
      { name: "CronDelete", defaultEnabled: true, canonical: null },
      { name: "CronList", defaultEnabled: true, canonical: null },
      { name: "DesignSync", defaultEnabled: false, canonical: null },
      { name: "Edit", defaultEnabled: true, canonical: "edit" },
      { name: "EnterWorktree", defaultEnabled: true, canonical: null },
      { name: "ExitWorktree", defaultEnabled: true, canonical: null },
      // Absent by default on macOS/Linux/WSL (search rides Bash instead);
      // naming either in --tools or --allowedTools restores it.
      { name: "Glob", defaultEnabled: false, canonical: "glob" },
      { name: "Grep", defaultEnabled: false, canonical: "grep" },
      { name: "LSP", defaultEnabled: true, canonical: null },
      { name: "ListAgents", defaultEnabled: true, canonical: null },
      // Absent from the authenticated 2.1.333, 2.1.334, 2.1.336 and 2.1.358
      // init captures (remote claude.ai MCP servers connected) where the 2.1.330 anchor
      // listed all three alongside nine mostly local servers. They follow the
      // MCP server set, not the version: a controlled 2.1.336 pair
      // (2026-12-04, .evidence/claude-followups), identical flags and cwd,
      // lists none of them with an empty --mcp-config and all three with one
      // stdio server that declares the resources capability (and the skills
      // extension with directoryRead). defaultEnabled false matches a run
      // with no such server.
      { name: "ListMcpResourcesTool", defaultEnabled: false, canonical: null },
      // New in the 2.1.358 init capture (also listed by 2.1.353).
      { name: "McpTaskCheck", defaultEnabled: true, canonical: null },
      { name: "Monitor", defaultEnabled: true, canonical: null },
      { name: "NotebookEdit", defaultEnabled: true, canonical: null },
      { name: "PushNotification", defaultEnabled: true, canonical: null },
      { name: "Read", defaultEnabled: true, canonical: "read" },
      { name: "ReadMcpResourceDirTool", defaultEnabled: false, canonical: null },
      { name: "ReadMcpResourceTool", defaultEnabled: false, canonical: null },
      { name: "RemoteTrigger", defaultEnabled: true, canonical: null },
      { name: "ReportFindings", defaultEnabled: true, canonical: null },
      // New in the 2.1.358 init capture (also listed by 2.1.353). Absent
      // under the 2.1.336 capture's config directory on 2.1.358, whose
      // account can no longer run a turn, so it may follow the account.
      // defaultEnabled true matches the authenticated anchor capture.
      { name: "SavePlugin", defaultEnabled: true, canonical: null },
      { name: "ScheduleWakeup", defaultEnabled: true, canonical: null },
      { name: "SendMessage", defaultEnabled: true, canonical: null },
      { name: "Skill", defaultEnabled: true, canonical: "skill" },
      { name: "Task", defaultEnabled: true, canonical: "subagent" },
      // Removed in claude 2.1.277; classified for the fixtures that list it.
      { name: "TaskOutput", defaultEnabled: false, canonical: null },
      { name: "TaskStop", defaultEnabled: true, canonical: null },
      { name: "ToolSearch", defaultEnabled: true, canonical: null },
      // Absent from the init tool list on 2.1.329, 2.1.330, 2.1.333,
      // 2.1.334, 2.1.336 and 2.1.358 even with --setting-sources "" (so operator settings are not
      // the cause), and CLAUDE_CODE_DISABLE_WEB_FETCH is not set on the
      // capture machine.
      // `--tools WebFetch --allowedTools WebFetch` together restored a
      // working fetch (observed 2026-11-21 on 2.1.330); the read access
      // preset names it in --tools.
      // Claude's changelog from 2.1.312 to 2.1.336 records no default
      // removal, and 2.1.323 notes organization policy can disable WebFetch.
      // A matched 2.1.336 pair (2026-12-04), with identical flags, cwd and
      // empty --mcp-config, omits WebFetch when authenticated and lists it
      // with a fresh unauthenticated config. This supports account or
      // organization gating; changing config directories does not isolate
      // the exact policy responsible.
      // defaultEnabled false matches the captured init list.
      { name: "WebFetch", defaultEnabled: false, canonical: "web-fetch" },
      { name: "WebSearch", defaultEnabled: true, canonical: "web-search" },
      { name: "Workflow", defaultEnabled: true, canonical: null },
      { name: "Write", defaultEnabled: true, canonical: "write" },
    ],
    categories: [],
    denySemantics: "remove-from-set",
  },
});
