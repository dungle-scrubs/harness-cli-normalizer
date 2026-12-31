/**
 * Antigravity CLI descriptor. Current Google documentation and authenticated
 * probes establish the argv, stream, permission, session, resume, model, and
 * escalation contracts. Current tripwires, questions, checkpoint, later-process
 * marker recall and model inventory are captured in test/fixtures/antigravity-1.6.7
 * (antigravity-1.6.5, 1.6.4, 1.5.24, 1.5.21, 1.5.13, 1.3.3, 1.3.2, 1.2.16 and 1.2.7 kept as the
 * prior anchors). The
 * historical 1.2.16 tripwires, automatic checkpoint,
 * replacement-store entry and later-process marker recall are captured in
 * test/fixtures/antigravity-1.2.16. The permission, sandbox, store and
 * validation corpus behind the remaining claims was captured on 1.2.7
 * (test/fixtures/antigravity-1.2.7) and still stands.
 */
import { deepFreeze, type HarnessDescriptor, UUID_SHAPE } from "./descriptor.js";
import { SHARED_AUTH_MATCHERS, SHARED_LIMIT_MATCHERS } from "./matchers.js";
import { ANTIGRAVITY_TRANSCRIPT } from "./transcript/antigravity.js";

/** The model roster `agy models` lists on the signed-in account (1.6.7
 * capture, 2026-12-31, unchanged from 1.6.4 and 1.6.5); see the vocabulary comment below. */
const AGY_MODELS: readonly string[] = [
  "gemini-4-neon-high",
  "gemini-4-neon-xhigh",
  "gemini-4-neon-medium",
  "gemini-4-neon-low",
  "gemini-4-carbon-medium",
  "gemini-4-carbon-high",
  "gemini-4-carbon-low",
  "gemini-helium-high",
  "gemini-helium-xhigh",
  "gemini-helium-medium",
  "gemini-helium-low",
  "gemini-4-hydrogen-high",
  "gemini-4-hydrogen-xhigh",
  "gemini-4-hydrogen-medium",
  "gemini-4-hydrogen-low",
  "gemini-pro-orchestrator-neon",
  "gemini-pro-orchestrator",
  "claude-opus-5-5-low",
  "claude-opus-5-5-medium",
  "claude-opus-5-5-high",
  "claude-sonnet-5-5-low",
  "claude-sonnet-5-5-medium",
  "claude-sonnet-5-5-high",
];

/** The words agy's `--effort` accepts (`agy --help`, 1.6.4, 1.6.5 and 1.6.7). */
const AGY_EFFORT_WORDS: readonly string[] = ["none", "low", "medium", "high", "xhigh", "max"];

/** A slug whose last dash-separated word is an effort word names its own
 * effort, and agy refuses any other `--effort` beside it: 1.6.4 ends
 * `--model gemini-4-neon-high --effort medium` with status ERROR
 * ("--model gemini-4-neon-high conflicts with --effort=medium"), while
 * `--model gemini-4-neon-xhigh --effort xhigh` and the bare xhigh slug both
 * answer (probed 2026-12-27). Each such slug's ladder is that one word. */
const AGY_SLUG_EFFORTS: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  AGY_MODELS.flatMap((model) => {
    const word = model.slice(model.lastIndexOf("-") + 1);
    return AGY_EFFORT_WORDS.includes(word) ? [[model, [word]]] : [];
  }),
);

export const antigravityCli: HarnessDescriptor = deepFreeze({
  name: "antigravity",
  transcript: ANTIGRAVITY_TRANSCRIPT,
  bin: "agy",
  verifiedAgainst: "1.6.7",
  versionSource: { kind: "installed" },
  launch: {
    // --print consumes the immediately following positional prompt. Keep
    // stream flags after the prompt through the shared builder.
    baseFlags: ["--print"],
    subcommands: [],
    promptStyle: "positional",
    passthrough: "after-argv",
    streamFlags: ["--output-format", "stream-json"],
    idFlag: null,
  },
  resume: {
    style: "flag",
    flag: "--conversation",
    // 1.5.16 added `-r` and `--resume` as aliases for `--conversation`
    // (changelog: "agy -r <id>" / "agy --resume <id>"). Verified quota-free
    // on the installed 1.5.23 (2026-12-04): both spellings reach the same
    // unknown-id error as `--conversation`, so they resume, not create.
    aliases: ["-r", "--resume"],
    idShape: UUID_SHAPE,
    // Since 1.5.20 a headless run with an unknown conversation id exits
    // non-zero with `conversation "<id>" not found` BEFORE creating a
    // session, instead of silently starting a fresh one (verified on the
    // installed 1.5.23, 2026-12-04: exit 1, a result record with status
    // ERROR, num_turns 0, zero usage). "error" is qualified within the
    // 1.6.7 anchor (re-observed 2026-12-31 for all three spellings: exit 1,
    // the same result record, and the same message on stderr as an `error:`
    // line); the stream-reported failure classifies native via
    // resumeRefusalMatchers below, matching codex and opencode, whose
    // unknown-id errors arrive through the process exit instead.
    onMissing: "error",
    extraFlags: ["--print"],
  },
  sessionMode: {
    flags: ["--input-format", "stream-json", "--output-format", "stream-json"],
    idFlag: null,
    resumeFlag: "--conversation",
    input: { kind: "antigravity-stream-user" },
    // Issue #426: no explicit delivery mode or interruption is verified.
    controls: { delivery: [], interrupt: null },
    turnEnd: { event: "result" },
    identityProbe: null,
  },
  output: {
    pins: [{ flags: ["--output-format", "stream-json"], granularity: "token" }],
    floor: "none",
    flagAliases: {},
    // No echo records: every over-long line is judged on its own.
    echoRecords: null,
  },
  identity: {
    authority: "harness-minted",
    announce: { match: { event: "init" }, idField: "conversation_id" },
  },
  limitMatchers: [...SHARED_LIMIT_MATCHERS],
  authMatchers: [
    { pattern: "authentication required", flags: "i", kind: "not-logged-in" },
    { pattern: "sign in", flags: "i", kind: "not-logged-in" },
    ...SHARED_AUTH_MATCHERS,
  ],
  // The unknown-conversation-id refusal (onMissing: "error" above) is
  // classified from the stream's terminal error (1.6.4 through 1.6.7 also print it on
  // stderr, but the stream decides), so without
  // this it would classify as a work verdict (task) although num_turns is 0
  // and no model ran. Codex ("no rollout found for thread id") and opencode
  // ("Session not found") reach the same native class through their process
  // exit. Observed message: `antigravity turn ended with status ERROR:
  // conversation "<uuid>" not found` (1.5.23, 2026-12-04).
  resumeRefusalMatchers: [{ pattern: 'conversation "[0-9a-fA-F-]{1,64}" not found' }],
  autonomy: { flag: "--dangerously-skip-permissions" },
  vocabulary: {
    modelFlag: "--model",
    // Captured from `agy models` on the signed-in account (1.6.4 capture,
    // 2026-12-25; the 1.6.5 and 1.6.7 captures of 2026-12-29 and 2026-12-31
    // are byte-identical): the
    // roster is plan-dependent. The account (`agy usage`
    // reports a second "Claude and GPT models" quota group, and `agy acp`
    // reported the tier "Google AI Pro" at the 1.5.24 capture) offers the
    // gemini-4-neon, gemini-4-carbon, gemini-helium and gemini-4-hydrogen
    // generations, two orchestrator slugs and the two Claude model families
    // (Opus 5.5 and Sonnet 5.5, three efforts each). Against the 1.5.24
    // twenty-slug roster, 1.6.4 adds the four gemini-helium slugs and drops
    // gemini-pro-orchestrator-argon; the release notes name neither change.
    // The 1.5.24 roster stays in its fixture, as do the 1.5.21 free-plan
    // capture (only the four gemini-4-hydrogen slugs) and the 1.5.13 six-slug
    // roster with the gemini-3.8 generation, claude-sonnet-4-6,
    // claude-opus-4-6-thinking and gpt-oss-120b-medium. Runtime configuration
    // and plan eligibility keep the selector open.
    models: AGY_MODELS,
    aliases: {},
    efforts: ["low", "medium", "high"],
    effortsByModel: AGY_SLUG_EFFORTS,
    extensible: true,
  },
  store: {
    template:
      "{home}/.gemini/antigravity-cli/brain/{sessionId}/.system_generated/logs/transcript.jsonl",
    cwdSlug: "verbatim",
  },
  // No headless occupancy readout exists. `/context` opens the interactive
  // context panel and is refused in print mode with a purpose-built error
  // (observed 2026-09-22 on 1.2.8), and no other command or stream field
  // reports a window size, a percentage or a remaining budget.
  contextInspection: null,
  // Native auto-compaction, observed live on 1.2.8, 2026-09-22
  // (docs/research/2026-09-22-compaction-signals/antigravity): four
  // compactions inside one 8-turn `--input-format stream-json` session, so
  // headless-session is evidenced. headless-turn is not claimed - a one-shot
  // turn has no second request to shrink, and none was probed. Not
  // re-observed on 1.2.10 or 1.2.14 (their VERIFICATION.md files retain
  // those misses). Reproduced on 1.2.16 with seven 20,000-word synthetic
  // blocks in sequential turns: gemini-3.8-flash-medium installed a
  // checkpoint, then recalled LANTERN-903 in a later process. GPT-OSS also
  // checkpointed before a native capacity failure, which remains a failure.
  // Reproduced on 1.3.2: checkpoint and later-process LANTERN-1010 recall
  // are captured in test/fixtures/antigravity-1.3.2. Reproduced again on 1.3.3
  // with LANTERN-133-1010 (test/fixtures/antigravity-1.3.3), on 1.5.9 with
  // LANTERN-442 (fourteen blocks; roughly double the 1.3.3 context crosses)
  // and on 1.5.13 with LANTERN-1121 at the same fourteen-block shape
  // (test/fixtures/antigravity-1.5.13). On 1.5.21 with LANTERN-1521-DEC02-7731
  // (test/fixtures/antigravity-1.5.21) the gemini-4-hydrogen generation needs
  // twenty-four blocks - the fourteen-block shape now completes cleanly with
  // no checkpoint (the pro's miss is kept with the run evidence) - and the
  // passing capture is the mini's post-sign-in run; the shared account's
  // quota wall blocked the pro's own thirty-block re-run. Since 1.5.9 the checkpoint record
  // carries a `usage` object (the checkpoint's own model call); the decoder
  // still deliberately reads no token counts from it.
  // Reproduced on 1.5.24 with LANTERN-1205 at the same twenty-four-block
  // shape and at native defaults (test/fixtures/antigravity-1.5.24): one
  // `step_update` checkpoint reached state DONE (11.28 s) and a separate
  // resumed process answered exactly LANTERN-1205, so the headless-session
  // contract still holds at the 1.5.24 anchor.
  // Reproduced on 1.6.4 with LANTERN-1225 at the same twenty-four-block shape
  // and at native defaults (test/fixtures/antigravity-1.6.4): one
  // `step_update` checkpoint reached state DONE (6.41 s) after the
  // twenty-third block, and a separate resumed process answered exactly
  // LANTERN-1225, so the headless-session contract holds at the 1.6.4 anchor.
  // Reproduced on 1.6.5 with LANTERN-1230 at the same twenty-four-block shape
  // and at native defaults (test/fixtures/antigravity-1.6.5): one
  // `step_update` checkpoint reached state DONE (6.54 s) after the
  // twenty-third block, and a separate resumed process answered exactly
  // LANTERN-1230, so the headless-session contract holds at the 1.6.5 anchor.
  // Reproduced on 1.6.7 with LANTERN-1230 on claude-sonnet-5-5-medium and a
  // lowered native threshold, AGY_CLI_AUTO_COMPACT_OVERRIDE=300K
  // (test/fixtures/antigravity-1.6.7): the Gemini quota was spent, and a
  // native-default attempt on that model under 1.6.6 (2026-12-30) reached the
  // Claude five-hour limit after eleven blocks with no checkpoint. The sixth
  // block's request was the first past 300K (301,495 prompt tokens); one
  // `step_update` checkpoint reached state DONE (5.93 s) at the start of the
  // next turn, whose request carried 55,391, and a separate resumed process
  // answered exactly LANTERN-1230, so the headless-session contract holds at
  // the 1.6.7 anchor with that override. The native default threshold is not
  // re-established on 1.6.7.
  //
  // Threshold control: since 1.5.15 the environment variable
  // `AGY_CLI_AUTO_COMPACT_OVERRIDE` sets the auto-compaction threshold.
  // Accepted values (1.5.15 changelog, still printed by `agy changelog` on
  // 1.5.23): a bare token count such as `700000`, shorthands with a `K` or
  // `M` suffix (`800K`, `0.5M`), and a percentage such as `80%`, each
  // measured against the model's context window. It is the harness's
  // own native control and hcn adds NO option for it: the operator (or a
  // compaction probe) sets it in the shell, and hcn's spawn inherits the
  // parent environment unchanged (environment.ts mergeEnvironment), so it
  // reaches the child without any hcn surface. The 1.5.21, 1.5.24, 1.6.4 and
  // 1.6.5 anchors exercised compaction at native defaults and deliberately did
  // not use it; the 1.6.7 anchor used it (300K), as recorded above.
  // A separate 1.5.24 probe with `AGY_CLI_AUTO_COMPACT_OVERRIDE=800K` (the
  // value recorded with the run evidence) shows the native control works:
  // the checkpoint then arrived later, at a larger fill, and its summary did
  // not carry the planted marker, so that run proves the override only, not
  // the recall contract. A capture made with the override does not establish
  // the native default threshold.
  //
  // The stream says nothing while it runs and one bare record afterwards: a
  // `step_update` with `step_type: "checkpoint"`, `state: "DONE"` and a
  // `duration_seconds` that measures the pause (4.5 to 18 s observed). There
  // is no ACTIVE phase, no summary, no reason and no token count on it - the
  // summary is written to the brain store instead. 1.2.8 also resized the
  // compaction budgets from the model's full window, so these facts are anchored to
  // 1.2.8 and must not be read back onto 1.2.7.
  nativeContextManagement: { kind: "auto-compaction", modes: ["headless-session"] },
  // One `checkpoint` step in state DONE, carrying a duration and nothing
  // else: no start phase, no reason, and no token counts at all.
  compactionReporting: { source: "stream", states: ["compacted"], tokens: false },
  resumeLast: {
    flag: "--continue",
    headless: true,
    flagPlacement: "before-extra-flags",
    warning:
      "hcn: --resume-last resumes Antigravity CLI's most-recent conversation for {cwd}; the cached conversation may be failed or unrelated, and Antigravity starts a fresh conversation when its workspace cache is missing or stale",
  },
  // One-shot prompts travel in argv. Closing stdin keeps a missing-login
  // OAuth flow from waiting for an authorization code in an unattended run.
  // No setting-source selection flag (issue #457 is claude-only).
  settingSources: null,
  stdin: "close-required",
  presence: { headlessMarkers: ["--print", "-p"] },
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
  escalation: {
    supported: true,
    observedOn: {
      harness: "antigravity",
      model: "claude-sonnet-5-5-medium",
      version: "1.6.7",
      date: "2026-12-31",
    },
  },
  turnOptions: {
    // Named-agent selection (map #288). Probed live on 1.2.12: --agent
    // composes with -p headless and with --conversation resume, and an
    // unknown name is TOLERATED (the turn runs; no roster error exists),
    // so resume inherits the launch render and the name passes through
    // unvalidated beyond the selector rule.
    agent: {
      kind: "selector",
      argvPlacement: "after-prompt",
      render: { kind: "flag-value", flag: "--agent" },
    },
    effort: {
      kind: "effort",
      argvPlacement: "after-prompt",
      render: { kind: "flag-value", flag: "--effort" },
    },
    // Antigravity exposes one boolean sandbox switch. workspace-write is
    // the only normalized HCN value that maps to the documented workspace
    // and temporary-directory boundary without inventing extra modes.
    sandbox: {
      kind: "enum",
      argvPlacement: "after-prompt",
      values: ["workspace-write"],
      render: { kind: "flag-list", flags: ["--sandbox"] },
    },
    // Read is the native permission engine's deny list for the session:
    // writes, shell commands, MCP tools and browser navigation deny, while
    // file reads and URL reads stay at their native defaults. Deny outranks
    // ask and allow, and it held under --dangerously-skip-permissions
    // (1.6.4, 2026-12-27: write_file and run_command refused with "Matches
    // user-configured deny rule", reads answered; re-observed through
    // `hcn run antigravity --access read` on 1.6.5, 2026-12-29: the native
    // step log records both denials and neither file exists; re-observed on
    // 1.6.7, 2026-12-31, for a create, a shell write and an `edit_file` edit
    // of an existing file, each refused as write_file or command with the file
    // unchanged). --sandbox stays the
    // separate terminal boundary, so the preset claims nothing.
    // --settings replaces settings.json's permission lists for the run and a
    // second --settings replaces the first (both probed 2026-12-27), hence
    // replacesNativeRules. Write renders nothing: agy's own mode applies.
    access: {
      kind: "access",
      renders: {
        read: {
          render: {
            kind: "json-settings",
            flag: "--settings",
            value: {
              permissions: {
                deny: ["write_file(*)", "command(*)", "mcp(*)", "execute_url(*)"],
              },
            },
          },
        },
        write: null,
      },
      replacesNativeRules: {
        file: [".gemini", "antigravity-cli", "settings.json"],
        key: "permissions",
        flag: "--settings",
      },
    },
  },
  skills: null,
  tools: {
    includeFlag: null,
    excludeFlag: null,
    includeIsStrictAllowlist: false,
    builtins: [],
    categories: [],
    denySemantics: "policy-gate",
  },
});
