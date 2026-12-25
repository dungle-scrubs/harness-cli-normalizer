/**
 * The muse descriptor: facts about the `muse` CLI as data, verified against
 * Muse Code 1.5.5 (test/fixtures/muse-1.5.5-R11585.1; prior anchors 1.4.25,
 * 1.4.24, 1.4.2, 1.4.1, 1.3.0 and 1.1.1 stay beside it). The v1 scars this encodes:
 * headless re-entry is `muse exec
 * --session-id <id>` (the positional `muse resume <id>` is the INTERACTIVE
 * picker - recognized when pasted, never built), and `muse exec` exits 0
 * on task failure but 1 on step exhaustion (verified 0.1.0 - see spike
 * report A-003 for `budget` vs `task` split).
 */
import { deepFreeze, type HarnessDescriptor, UUID_SHAPE } from "./descriptor.js";
import { SHARED_AUTH_MATCHERS, SHARED_LIMIT_MATCHERS } from "./matchers.js";
import { MUSE_TRANSCRIPT } from "./transcript/muse.js";

export const museCode: HarnessDescriptor = deepFreeze({
  name: "muse",
  transcript: MUSE_TRANSCRIPT,
  bin: "muse",
  verifiedAgainst: "1.5.5",
  // No npm package - `hcn check` falls back to `muse --version` locally and
  // is skipped in CI where the binary is absent, so this harness is exempt
  // from automated drift detection (see README Version-pinning and drift).
  // `versionSource: installed` pins only the 1.5.5 triple, and the build
  // behind it moves. The fixtures in test/fixtures/muse-1.5.5-R11585.1 were
  // captured on build 1.5.5-R11585.1. Earlier anchors recorded the same
  // drift hazard: the 1.4.25 fixtures were captured on build 1.4.25-R9361.1,
  // the 1.4.24 fixtures on build 1.4.24-R9131.1,
  // the 1.4.2 fixtures on build 1.4.2-R4684.1, the 1.3.0 fixtures on build
  // 1.3.0-R3233.1, and the binary probed on 2026-09-22 reported
  // 1.3.0-R3401.1
  // (docs/research/2026-09-22-compaction-signals/muse).
  versionSource: { kind: "installed" }, // Re-checked by native suite captures, 2026-12-25.
  launch: {
    // exec --json emits the payload_type/stream records the runner decodes
    // (verified 0.1.0); bare exec streams human text.
    baseFlags: ["exec", "--json"],
    subcommands: ["exec"],
    promptStyle: "positional",
    // Passthrough placement (ADR 0003, probed 2026-09-17 on Muse Code
    // 1.3.0): the earlier prompt-joins verdict was the `--` separator's
    // doing. With the separator gone, appended native flags parse: an
    // appended `--session-id <uuid>` is honored as the session id and a
    // bogus flag is rejected natively as an unknown option. The tail
    // renders past hcn's own argv with no separator.
    passthrough: "after-argv",
    streamFlags: [],
    idFlag: "--session-id",
  },
  resume: {
    // Headless re-entry: the same --session-id on exec (v1 registry). The
    // interactive `muse resume <id>` spelling is parse-only.
    style: "flag",
    flag: "--session-id",
    aliases: [],
    idShape: UUID_SHAPE,
    onMissing: "create",
    // Structured output on resume too (see launch baseFlags).
    extraFlags: ["--json"],
    positionalParseWord: "resume",
  },
  sessionMode: null,
  output: {
    // muse exec --json emits payload.kind run_output_delta text chunks
    // (verified 0.1.0), so this invocation is token-granular.
    pins: [{ flags: ["--json"], granularity: "token" }],
    floor: "none",
    flagAliases: {},
    // No echo records: every over-long line is judged on its own.
    echoRecords: null,
  },
  identity: {
    authority: "caller-assigned",
    // Verified on 0.1.0 (--provider echo --json): records carry
    // payload_type discriminators, no top-level type; the session id lives
    // nested at stream.id - so match any record and read the path.
    announce: { match: {}, idField: "stream.id" },
  },
  limitMatchers: [...SHARED_LIMIT_MATCHERS],
  authMatchers: [...SHARED_AUTH_MATCHERS],
  autonomy: { flag: "--yolo" },
  // Issue #179: exec omits pending approvals from stdout, so a headless
  // turn blocked on one hangs with no event. The runner observes them
  // through the read-only MSP approval/listPending operation (verified
  // against the 1.3.0 schema export: a log-fold read, no lease, works on
  // loaded and unloaded sessions, never subscribes).
  // ADR 0009 / #241: the same helper also folds the MSP view for
  // compaction, because `muse exec --json` emits NO compaction signal on
  // stdout - a run that compacted 68,376 tokens to 22,388 produced a
  // stream identical, record for record, to one that compacted nothing.
  //
  // Attach timing is the risk that had to close here, and it closes by
  // how the view works, not by luck. Muse compacts pre-turn and blocking
  // (`hard_threshold_blocking` / `pre_turn` in its durable log), while
  // this observer starts on the identity event - so the compaction is
  // already over before the helper is up. The view is a durable
  // cursor-paged log rather than a live subscription: the probe read the
  // compaction item from a `muse serve` started after its runs had
  // finished, by paging forward from the beginning. hcn therefore takes
  // its first page with NO anchor. `anchor: "latestCompaction"` would
  // lose it - that anchor resolves to the boundary and pages strictly
  // after it, excluding the compaction item itself, which is the wrong
  // conclusion the probe drew first and recorded.
  //
  // Not claimed: `soft_threshold_async`. Only the blocking pre-turn path
  // was produced, and an async compaction overlaps the turn rather than
  // preceding it, so whether the view reports it in time is unverified.
  approvalObserver: "msp-list-pending",
  vocabulary: {
    modelFlag: "--model",
    models: [
      "muse-wonder-1.0",
      "muse-ember-1.1",
      "muse-ember-1.0",
      "muse-spark-1.3",
      "muse-spark-1.3-contributor",
      "muse-spark-1.2-contributor",
      "muse-spark-1.2",
      "muse-spark-1.1",
    ],
    aliases: {},
    // max and ultra: listed by `muse exec --help` on 1.3.0 and accepted live.
    // `none` left the ladder on 1.4.1 evidence (2026-09-30): help still lists
    // it, but the meta provider hcn always runs rejects it at startup
    // ("--reasoning-effort none is not supported with --provider meta",
    // exit 2) - an unlisted effort is a native usage error, so hcn refuses
    // it client-side with the accurate ladder instead of forwarding it.
    efforts: ["minimal", "low", "medium", "high", "xhigh", "max", "ultra"],
    // Muse 1.5.5's model catalog lists reasoning_effort_variants per model:
    // the four models added on 1.5.5 offer minimal through max, no ultra.
    // Asked for ultra on this account, muse closes the gate and runs xhigh
    // instead (warning on stderr, exit 0) - on any model, muse-spark-1.2
    // included - so hcn refuses it for the new ids rather than forward a
    // silent downgrade. The older entries keep the harness-wide ladder
    // unchanged; their drift from the catalog (muse-spark-1.2 rejects max
    // natively, ultra downgrades everywhere) is issue #637.
    effortsByModel: {
      "muse-wonder-1.0": ["minimal", "low", "medium", "high", "xhigh", "max"],
      "muse-ember-1.1": ["minimal", "low", "medium", "high", "xhigh", "max"],
      "muse-ember-1.0": ["minimal", "low", "medium", "high", "xhigh", "max"],
      "muse-spark-1.3": ["minimal", "low", "medium", "high", "xhigh", "max"],
    },
    extensible: false,
  },
  store: {
    // ~/.local/share/muse/sessions/YYYY/MM/DD/{id}/session.jsonl (index at
    // session-index.db) - the template names the sessions root; the
    // execution layer resolves the dated session file.
    template: "{home}/.local/share/muse/sessions",
    cwdSlug: "verbatim",
  },
  contextInspection: null,
  // Automatic replacement installation and later process recall captured on
  // 1.1.1, again on 1.3.0, again on 1.4.2 (soft mid-turn and hard pre-turn
  // installs), again on 1.4.24 (issue #491), and again on 1.4.25
  // (2026-12-02: session 01a234b5-bc2a holds hard mid-turn installs plus a
  // later-process MARIGOLD-1425B recall; thresholds 0.02/0.04; the strategy id
  // moved to prefix-extension-freeform-checkpoint-with-suffix/v2, its config
  // fingerprint naming base=summary-preserved-suffix/v1), and again on 1.5.5
  // (2026-12-25: session 01a2ab34-63b3 holds two hard mid-turn installs plus
  // a later-process MARIGOLD-155 recall; thresholds 0.07/0.09; same strategy
  // id and fingerprint shape). Native growth handling is
  // not a pending-prompt count or a guarantee that arbitrary incoming
  // content fits; native compaction can fail.
  //
  // The 2026-11-15 (1.4.20) and 2026-11-20 (1.4.24) "no compaction"
  // records in issues #442/#491 were observation failures, not muse
  // behavior: muse exec stdout never carries the signal (ADR 0009), and
  // the sessions' own durable logs hold the candidates and installs
  // (re-derived from those logs through the repository's own store-root
  // resolution: the 1.4.20 ladder sessions hold 4/5/24/8/25 installs in
  // session order 01a1ddb1/b6/bb/c3/c8; the 1.4.24 re-run session holds
  // 24). What the captures establish:
  // - On 1.4.24 and 1.4.25 alike, threshold fractions multiply an "effective
  //   context limit" - the provider_context_limit_tokens setting or the
  //   model catalog's context_limit (1,007,997 for muse-spark-1.3-contributor
  //   at capture time): 0.02/0.04 resolved to 20,159/40,319 tokens in both
  //   cycles' captures. The rule is not new since 1.4.2: the 1.4.2
  //   threshold-failure fixture already names it verbatim against the
  //   same 1,007,997 limit. The 1.4.2 tool-history captures resolved
  //   the same fractions to 10,240/20,480 (a 512,000 base in those
  //   sessions); no capture shows what produced that base, so the cause
  //   of the difference is not established.
  // - On 1.5.5 the same fractions resolve against 512,000 for
  //   muse-spark-1.3 (0.07/0.09 -> 35,840/46,080; the 0.002 hard threshold
  //   of threshold-failure.ndjson -> 1,024), while the native error text
  //   still names the catalog's 1,007,997 limit. The operator settings hold
  //   no provider_context_limit_tokens, and no capture shows what produced
  //   the 512,000 base, so the cause is not established.
  // - A rejected replacement is a warning-severity fallback the run
  //   survives (can_continue) on 1.4.24, 1.4.25 and 1.5.5, where 1.4.2
  //   terminally failed the run (the muse-1.1.1 and 1.4.2 fallback
  //   records keep that behavior as prior-anchor evidence).
  // Lowered thresholds prove the mechanism; they do not prove
  // full-capacity behavior or lossless recall.
  nativeContextManagement: { kind: "auto-compaction", modes: ["headless-turn"] },
  // `muse resume --last` exists (muse resume --help) but needs a
  // terminal: parse data for `parse-resume.ts` only, never a render
  // target, since no headless grammar exists. No warning text lives here:
  // the parse-only arm of `resumeLast` carries no `warning` (a muse
  // warning would never be emitted, and its no-session claim was never
  // probed).
  // ADR 0009 / #241: muse stdout says NOTHING about compaction, so the
  // signal was designed to come off the MSP view of the approval helper.
  // On 1.4.24 that source was not live-readable, so this is null. On 1.4.25
  // the live read splits (fixtures hcn-helper.ndjson and
  // tool-history-recall.ndjson, 2026-12-02): during a turn with compaction
  // in flight, every `view/page` reply while the session is held is still a
  // -32603 "view range read failed" internal error, and held fresh-session
  // or never-installed resumes fail the same way; but a held resumed
  // session whose last compaction installed a replacement serves the view
  // read, and the observer folds the post-boundary terminal items - the
  // prior turn's FAILED compactions - into the live stream as late,
  // failure-biased events. Successful installs never report (an install
  // moves the boundary the no-cursor read starts from), and the read fails
  // exactly while a compaction runs, so the signal cannot observe an
  // actual compaction. On 1.5.5 even that partial signal is gone
  // (2026-12-25, fixtures hcn-helper.ndjson and tool-history-recall.ndjson):
  // every held `view/page` reply is the same -32603 error, including a
  // resumed session that has installed a replacement (fixture
  // recall-helper.ndjson), so the
  // later recall folds no compaction at all - the 1.4.24 behavior. A
  // `muse serve` started after the session ends still pages the view
  // (msp-view-posthoc.ndjson). Null stands as the curated claim;
  // muse still compacts natively (nativeContextManagement above), and the
  // durable-log records the fixtures pin prove the capability.
  compactionReporting: null,
  resumeLast: {
    flag: "--last",
    headless: false,
  },
  // No setting-source selection flag (issue #457 is claude-only).
  settingSources: null,
  stdin: "inherit",
  presence: {
    headlessMarkers: ["exec"],
  },
  capabilities: {
    // images: muse exec exposes --image <PATH>; kept false pending runtime
    // verification (curated claims stay conservative).
    vision: false,
    images: false,
    streamingByMode: {
      "headless-turn": "token",
      "headless-session": "none",
      interactive: "none",
    },
    session: false,
  },
  // Provenance from test/fixtures/muse-1.5.5-R11585.1/questions.snapshot.json.
  escalation: {
    supported: true,
    observedOn: {
      harness: "muse",
      model: "muse-spark-1.3",
      version: "1.5.5",
      date: "2026-12-25",
    },
  },
  turnOptions: {
    effort: { kind: "effort", render: { kind: "flag-value", flag: "--reasoning-effort" } },
    // MEMORY GAP (watched, verified absent on 0.2.1 - evidence:
    // test/fixtures/memory-dimension/muse-absence-probes.txt): muse ships
    // add_memory/edit_memory tools persisting to ~/.local/share/muse/
    // memory/projects, with no CLI disable flag (category flags cover only
    // write/shell/web) and no documented settings key - memory cannot be
    // turned off per-call. No spec here means an explicit memory:false
    // REFUSES (unsupported-option) and the profile default reports
    // divergence. Re-probe `muse --help` for a memory category flag on
    // every version bump; if one lands, add a toggle spec here and the
    // divergence disappears. Enterprise config planes (muse config
    // validate --plane policy) are unverified for memory gating.
    write: {
      kind: "toggle",
      polarity: "disables",
      render: { kind: "flag-list", flags: ["--disable-write"] },
    },
    shell: {
      kind: "toggle",
      polarity: "disables",
      render: { kind: "flag-list", flags: ["--disable-shell"] },
    },
    maxSteps: {
      kind: "integer",
      min: 1,
      max: 10000,
      render: { kind: "flag-value", flag: "--max-model-steps" },
    },
    // read gates the write and shell categories; write is the harness
    // default and emits nothing.
    access: {
      kind: "access",
      renders: {
        read: { render: { kind: "flag-list", flags: ["--disable-write", "--disable-shell"] } },
        write: null,
      },
    },
  },
  // Phase 0 fixtures: muse-category-flags.md. No name lists; category
  // switches are enforcement gates - tools stay listed in the catalog but
  // calls are denied per session policy (unlike claude's set removal).
  // Tool names follow muse.<name> (write_file, edit_file, bash, bash_input,
  // add_memory, edit_memory, web_search). --disable-web-tools has no
  // normalized turnOption yet - candidate for a web toggle or passthrough.
  skills: null,
  tools: {
    includeFlag: null,
    excludeFlag: null,
    includeIsStrictAllowlist: false,
    builtins: [],
    categories: [
      {
        key: "write",
        disableFlag: "--disable-write",
        configKey: null,
        canonical: ["write", "edit"],
      },
      { key: "shell", disableFlag: "--disable-shell", configKey: null, canonical: ["shell"] },
      {
        key: "web",
        disableFlag: "--disable-web-tools",
        configKey: null,
        canonical: ["web-fetch", "web-search"],
      },
    ],
    denySemantics: "policy-gate",
  },
});
