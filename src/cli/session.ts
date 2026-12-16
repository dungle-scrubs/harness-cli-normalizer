import { randomUUID } from "node:crypto";
import type { SpawnOptions } from "../execution/deps.js";
import { probeExtensionOption } from "../execution/extension-probe.js";
import type { FailureSummary } from "../execution/failure.js";
import { nodeRunnerDeps } from "../execution/node-deps.js";
import type { OpenSessionOptions } from "../execution/open-session.js";
import { openSession } from "../execution/open-session.js";
import {
  assertNothingBesideClosed,
  buildSessionArgv,
  buildTurnEnv,
  sdkResumeIdRefusal,
  sessionResumeMemoryNote,
} from "../interpretation/argv.js";
import {
  assertClosedFlagsAlone,
  assertClosedFresh,
  type ClosedSessionPaths,
  closedModeOf,
  closedSessionEnv,
  refuseClosedExistingThread,
} from "../interpretation/closed-session.js";
import { isQuestionMode, QUESTION_MODES, type QuestionMode } from "../interpretation/question.js";
import { ArgvRefusalError, type RefusalOption } from "../interpretation/refusal.js";
import type { BehaviorTier } from "../interpretation/resolve-options.js";
import type { SkillsSelection } from "../interpretation/skills-selection.js";
import { mergeToolMaps } from "../interpretation/tool-vocabulary.js";
import type { HarnessDescriptor } from "../knowledge/descriptor.js";
import { defaultDescriptors } from "../knowledge/overrides.js";
import {
  hasHcnFlag,
  parseSessionSpawnOptions,
  parseSettingSourcesValue,
  parseTimeoutSeconds,
  type SessionSpawnOptions,
  splitPassthrough,
} from "./args.js";
import { markJsonCrashStream } from "./crash.js";
import { gateExtensionOptions, writeExtensionProvenance } from "./extension-gate.js";
import { runInteractiveSession } from "./interactive-session.js";
import { resolveLaunchEnvironment } from "./launch-environment.js";
import type { SessionCloseCause } from "./protocol.js";
import { writeProvenance } from "./provenance.js";
import { resolveHarness } from "./resolve-harness.js";
import { listKnownSkills, resolveSkillNames } from "./skills-root.js";

/** Permission dimensions that no session renderer consumes. Refuse both
 * polarities rather than silently dropping the caller's selection. */
const RUN_ONLY_PERMISSION_OPTIONS: ReadonlyArray<{
  readonly valueKey: string;
  readonly flag: string;
  readonly option: RefusalOption;
}> = [
  { valueKey: "write", flag: "--write", option: "write" },
  { valueKey: "no-write", flag: "--no-write", option: "write" },
  { valueKey: "shell", flag: "--shell", option: "shell" },
  { valueKey: "no-shell", flag: "--no-shell", option: "shell" },
  { valueKey: "sandbox", flag: "--sandbox", option: "sandbox" },
];

/** The permission dimensions a session spawn carries. The toolMap rides
 * the spawn only when the caller selected one of them. */
const PERMISSION_KEYS = ["tools", "excludeTools", "autonomy", "access", "discovery"] as const;

export const session = async (harnessName: string, rawArgs: string[]): Promise<void> => {
  // Decided before any refusal can fire: a refused --json session still owes
  // the stream a failure and a terminal `closed` (RFC-01 rule 3).
  // Read with the parser's rules (a prompt whose text is --json, or a token
  // after --, is not the flag), so it agrees with the parsed value.
  const jsonMode = hasHcnFlag(rawArgs, "--json");
  markJsonCrashStream(jsonMode);
  // issue #44: the gate is the descriptor's sessionMode (claude stream-json,
  // pi --mode rpc), not a hardcoded name list - a harness that grows a
  // session mode is available the moment its descriptor declares one.
  const h = resolveHarness(harnessName);
  // A session takes a passthrough tail only where the descriptor's
  // sessionMode declares the placement. parseCommonFlags strips
  // the tail silently, so capture it from the raw argv here; the one
  // owner (buildSessionArgv) refuses a harness whose session grammar
  // cannot carry it, before any spawn - never a silent drop.
  const { normalized, passthrough } = splitPassthrough(rawArgs);
  if (h.sessionMode === null) {
    const supported = Object.values(defaultDescriptors())
      .filter((d): d is HarnessDescriptor => d !== undefined && d.sessionMode !== null)
      .map((d) => d.name);
    const err = new ArgvRefusalError({
      issue: "no-session-mode",
      harness: h.name,
      supported,
      detail: `session mode is available on ${supported.join(", ")}; ${harnessName} declares no persistent headless session`,
    });
    const { refusalOf, refuse } = await import("./refuse.js");
    refuse(refusalOf(err), jsonMode, "closed");
    return;
  }

  if (normalized.includes("--help") || normalized.includes("-h")) {
    const { SESSION_HELP } = await import("./help.js");
    process.stdout.write(SESSION_HELP);
    return;
  }

  const { memoryFlagOf, parseCommonFlags, resumeIdOf } = await import("./args.js");
  let parsed: ReturnType<typeof parseCommonFlags>;
  try {
    parsed = parseCommonFlags(rawArgs, {
      nativeApprovals: true,
      closed: true,
      nativeSettingsFingerprint: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`unknown flag: ${message}\n`);
    if (jsonMode) {
      const { writeFailurePair } = await import("./refuse.js");
      const { failureFromRejected } = await import("../execution/failure.js");
      writeFailurePair(
        failureFromRejected({ issue: "invalid-option-value", detail: `unknown flag: ${message}` }),
        "closed",
      );
    }
    process.exitCode = 2;
    return;
  }

  const values = parsed.values as Record<string, unknown>;
  // A closed launch's conflicts come first, so each refusal names --closed
  // rather than the option beside it: a harness without a closed launch, a
  // resume of any kind, the working directory and skills it decides itself,
  // native approvals and a native tail. The rest of its refusals (memory,
  // tools, the dedicated home) follow where those values are resolved.
  if (values.closed === true) {
    try {
      closedModeOf(h);
      assertClosedFresh(h, {
        resume: values.resume !== undefined,
        resumeLast: values["resume-last"] === true,
      });
      assertClosedFlagsAlone(h, {
        cwd: values.cwd !== undefined,
        skills: values.skills !== undefined,
      });
      assertNothingBesideClosed(h, {
        passthrough,
        ...(values["native-approvals"] === true ? { nativeApprovals: true } : {}),
      });
    } catch (err) {
      if (!(err instanceof ArgvRefusalError)) throw err;
      const { refusalOf, refuse } = await import("./refuse.js");
      refuse(refusalOf(err), jsonMode, "closed");
      return;
    }
  }
  // Issues #454/#455: --native-approvals arms the session's native
  // permission channel. It is a --json-machine control (the decisions ride
  // stdin NDJSON) and exists only on a harness whose descriptor declares
  // the channel, so both misspells of the intent refuse before spawn.
  if (values["native-approvals"] === true) {
    const { refusalOf, refuse } = await import("./refuse.js");
    if (!jsonMode) {
      refuse(
        {
          issue: "invalid-option-value",
          message: "--native-approvals needs --json: decisions arrive as stdin NDJSON",
          supported: ["hcn session <harness> --json --native-approvals"],
        },
        jsonMode,
        "closed",
      );
      return;
    }
    if (h.sessionMode.controls.approvals == null) {
      const supported = Object.values(defaultDescriptors())
        .filter((d): d is HarnessDescriptor => d.sessionMode?.controls.approvals != null)
        .map((d) => d.name);
      refuse(
        refusalOf(
          new ArgvRefusalError({
            issue: "unsupported-option",
            harness: h.name,
            option: "nativeApprovals",
            supported,
            detail: "this harness declares no session permission channel",
          }),
        ),
        jsonMode,
        "closed",
      );
      return;
    }
  }
  // RFC-06: a session holds one stable identity across turns;
  // most-recent resolution per turn defeats it.
  if (values["resume-last"] === true) {
    const { refusalOf, refuse } = await import("./refuse.js");
    refuse(
      refusalOf(
        new ArgvRefusalError({
          issue: "invalid-option-value",
          harness: h.name,
          option: "resumeLast",
          message:
            "hcn session cannot re-resolve the most recent session per turn: a session holds one stable identity across turns",
          supported: ["--resume <id> (or --session-id) to continue one stable session"],
        }),
      ),
      jsonMode,
      "closed",
    );
    return;
  }
  for (const dimension of RUN_ONLY_PERMISSION_OPTIONS) {
    if (values[dimension.valueKey] !== undefined) {
      const { refuse, refusalOf } = await import("./refuse.js");
      refuse(
        refusalOf(
          new ArgvRefusalError({
            harness: h.name,
            message: `${dimension.flag} is available only on hcn run, not hcn session`,
            issue: "invalid-option-value",
            option: dimension.option,
            supported: [`hcn run ${dimension.flag}`],
          }),
        ),
        jsonMode,
        "closed",
      );
      return;
    }
  }
  if (values.env !== undefined) {
    const { refuse } = await import("./refuse.js");
    refuse(
      {
        issue: "invalid-option-value",
        option: "env",
        message:
          "--env is available only on hcn run; choose a session context through the inherited environment",
      },
      jsonMode,
      "closed",
    );
    return;
  }
  // Issue #607: the fingerprint guards a one-shot run's native settings; a
  // session takes none, so it refuses by name rather than as an unknown flag.
  if (values["native-settings-fingerprint"] !== undefined) {
    const { refuse } = await import("./refuse.js");
    refuse(
      {
        issue: "invalid-option-value",
        option: "nativeSettingsFingerprint",
        message:
          "--native-settings-fingerprint is available only on hcn run and hcn inspect; a session spawn takes no native settings fingerprint",
      },
      jsonMode,
      "closed",
    );
    return;
  }
  if (values.isolation !== undefined) {
    const { refuse, refusalOf } = await import("./refuse.js");
    refuse(
      refusalOf(
        new ArgvRefusalError({
          harness: h.name,
          message: "isolation is available only for a fresh hcn run",
          issue: "invalid-option-value",
          option: "isolation",
          supported: ["hcn run --isolation tool-free"],
        }),
      ),
      jsonMode,
      "closed",
    );
    return;
  }
  // issue #332: --skills resolves through the same code path hcn run uses
  // (names against the registry root, an fs read this CLI layer owns), then
  // rides the session spawn, where buildSessionArgv renders it through the
  // one owner a launch argv uses. A harness that cannot enforce an
  // allowlist refuses at the render, before any spawn - never a session
  // with the full skill set. An empty --skills= is a selection of nothing
  // and renders nothing, the same as run.
  let skills: SkillsSelection | undefined;
  const rawSkillNames = values.skills;
  if (rawSkillNames !== undefined) {
    const names = String(rawSkillNames)
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (names.length > 0) {
      try {
        skills = {
          picks: resolveSkillNames(names, h.name),
          known: listKnownSkills(),
        };
      } catch (err) {
        if (!(err instanceof ArgvRefusalError)) throw err;
        const { refusalOf, refuse } = await import("./refuse.js");
        refuse(refusalOf(err), jsonMode, "closed");
        return;
      }
      process.stderr.write(`provenance: skills = ${names.join(", ")} (allowlist; session spawn)\n`);
    }
  }
  // --resume and --session-id are aliases for one concept; the one check
  // every command calls decides whether both were given.
  let resumeId: string | undefined;
  try {
    resumeId = resumeIdOf(values);
  } catch (err) {
    if (!(err instanceof ArgvRefusalError)) throw err;
    const { refusalOf, refuse } = await import("./refuse.js");
    refuse(refusalOf(err), jsonMode, "closed");
    return;
  }
  // The two flags are aliases for "use this session". Whether that means
  // RESUME is decided by the store, not by which spelling was typed: an id
  // that exists is resumed (resumeFlag rendered), an id that does not exist
  // names a fresh session (idFlag rendered). --resume on an id that does not
  // exist is the one combination refused, below - a caller who said "resume"
  // and would silently get a fresh conversation is issue #86 exactly.
  const explicitResume = values.resume !== undefined;
  // A caller-supplied id must be the shape this harness's store files
  // sessions under (issue #95). hcn run already holds this line through
  // parse-resume; session only checked the safe-filename rule, so "bogus"
  // reached the harness, rode the session and identity events, and on a
  // create-on-unknown harness became a real file nobody can find again.
  if (resumeId !== undefined && !h.resume.idShape.test(resumeId)) {
    const flag = explicitResume ? "--resume" : "--session-id";
    const { refuse: shapeRefuse } = await import("./refuse.js");
    shapeRefuse(
      {
        message: `${flag} ${JSON.stringify(resumeId.slice(0, 64))} is not a ${h.name} session id`,
        issue: "invalid-option-value",
        supported: [`a session id matching ${String(h.resume.idShape)}`],
      },
      jsonMode,
      "closed",
    );
    return;
  }
  const sessionId = resumeId ?? randomUUID();
  let isResume = false;
  const model = values.model as string | undefined;
  // A closed session's paths and dedicated-home check come before the
  // spawn, so a refusal spawns nothing; the catalog copy is produced just
  // before the spawn, once every other refusal has had its turn (--cwd and
  // --skills refused with the closed conflicts above).
  let closed: ClosedSessionPaths | undefined;
  if (values.closed === true) {
    try {
      const { closedSessionPaths } = await import("./closed-session.js");
      closed = closedSessionPaths(h);
    } catch (err) {
      if (!(err instanceof ArgvRefusalError)) throw err;
      const { refusalOf, refuse } = await import("./refuse.js");
      refuse(refusalOf(err), jsonMode, "closed");
      return;
    }
    // Issue #581: run() deferred this invocation's ledger start line
    // because the state directory may lie inside the dedicated home the
    // checks above just ruled out; they passed, so the launch's own state
    // writes may begin, ledger included. A closed launch that refuses
    // before this point writes no ledger line at all. Programmatic
    // dispatch deferred nothing, so this writes nothing there.
    const { beginDeferredCommandRecord } = await import("./ledger.js");
    beginDeferredCommandRecord();
  }
  const cwd = closed?.work ?? (values.cwd as string | undefined);
  const provider = values.provider as string | undefined;
  const agent = values.agent as string | undefined;
  const effort = values.effort as string | undefined;
  // Issue #457: claude's setting-source selection, validated by the one
  // owner (buildSessionArgv) so the refusal shape matches the run lane;
  // split through the one shared parser.
  const settingSources = parseSettingSourcesValue(values["setting-sources"]);
  const contextWindow =
    values["context-window"] !== undefined ? Number(values["context-window"]) : undefined;

  // question mode: the arg is validated through the one predicate, then
  // precedence resolves through the one owner (RFC-02 change 6).
  const rawArgMode = values.questions !== undefined ? String(values.questions) : undefined;
  if (rawArgMode !== undefined && !isQuestionMode(rawArgMode)) {
    const { refuse, refusalOf } = await import("./refuse.js");
    refuse(
      refusalOf(
        new ArgvRefusalError({
          issue: "invalid-option-value",
          harness: h.name,
          option: "questions",
          supported: [...QUESTION_MODES],
          detail: rawArgMode,
        }),
      ),
      jsonMode,
      "closed",
    );
    return;
  }
  let questionMode: QuestionMode;
  let questionTier: BehaviorTier;
  let timeoutSeconds: number | undefined;
  let userCfg: import("../interpretation/resolve-options.js").ConfigTier | undefined;
  let projectCfg: import("../interpretation/resolve-options.js").ConfigTier | undefined;
  // The wall-clock budget parses through the one owner a run parses it
  // through (whole seconds, 0 disables), then resolves through the one
  // behaviour owner (arg > project > user; no default) so the config
  // tiers reach a session exactly as they reach a run.
  if (values.timeout !== undefined) {
    try {
      timeoutSeconds = parseTimeoutSeconds(values.timeout);
    } catch (err) {
      if (!(err instanceof ArgvRefusalError)) throw err;
      const { refusalOf, refuse } = await import("./refuse.js");
      refuse(refusalOf(err), jsonMode, "closed");
      return;
    }
  }
  try {
    const { loadUserConfig, loadProjectConfig } = await import("./config.js");
    const { resolveBehavior } = await import("../interpretation/resolve-options.js");
    userCfg = loadUserConfig()?.config;
    projectCfg = loadProjectConfig()?.config;
    const behavior = resolveBehavior(
      {
        questions: rawArgMode !== undefined && isQuestionMode(rawArgMode) ? rawArgMode : undefined,
        timeoutSeconds,
      },
      { user: userCfg, project: projectCfg },
    );
    questionMode = behavior.questions.value;
    questionTier = behavior.questions.tier;
    timeoutSeconds = behavior.timeoutSeconds.value;
  } catch (configErr) {
    const { ConfigError } = await import("./config.js");
    if (configErr instanceof ConfigError) {
      const { configRefusal, refuse } = await import("./refuse.js");
      refuse(configRefusal(configErr), jsonMode, "closed");
      return;
    }
    // Anything else is an hcn bug: the crash tier reports it (exit 4).
    throw configErr;
  }
  process.stderr.write(`provenance: questions = ${questionMode} (${questionTier})\n`);

  // Issue #446: the user-config claudeConfigDir setting resolves a
  // CLAUDE_CONFIG_DIR fallback for a claude session spawn, once, after
  // config load (a config error still refuses first). Sessions take no
  // --env, so the only higher-precedence source is the inherited variable,
  // which the helper honors - including a set-but-empty one.
  const launchEnv = resolveLaunchEnvironment(h, userCfg, process.env);
  writeProvenance(h.name, launchEnv.provenance, []);

  // Resolve names as on an explicit resumed run. Permission defaults and
  // floors stay out of sessions; only toolMap comes from the config tiers.
  let spawnOptions: SessionSpawnOptions;
  try {
    const parsedSpawn = parseSessionSpawnOptions(values, passthrough);
    const mergedToolMap = mergeToolMaps({
      user: userCfg?.toolMap,
      project: projectCfg?.toolMap,
    });
    const hasPermission = PERMISSION_KEYS.some((key) => parsedSpawn[key] !== undefined);
    spawnOptions =
      hasPermission && Object.keys(mergedToolMap).length > 0
        ? { ...parsedSpawn, toolMap: mergedToolMap }
        : parsedSpawn;
  } catch (err) {
    if (!(err instanceof ArgvRefusalError)) throw err;
    const { refusalOf, refuse } = await import("./refuse.js");
    refuse(refusalOf(err), jsonMode, "closed");
    return;
  }

  // memory resolution (ratified 2026-08-26): arg > project > user > profile
  // default (false - sessions spawn memory-off like bare runs). On a harness
  // without a memory switch (Cursor, Antigravity) only the profile default
  // falls back to native memory, reported as divergence; an explicit value
  // from the flag or either config tier refuses as the session previews
  // refuse it (issue #604): after the argv check, as the preview orders
  // them, and before anything spawns.
  const memoryArg = memoryFlagOf(values);
  const { resolveSessionMemory } = await import("../interpretation/resolve-options.js");
  const { memory, tier: memoryTier } = resolveSessionMemory(
    memoryArg,
    { user: userCfg, project: projectCfg },
    { closed: closed !== undefined },
  );
  const memorySwitch = h.turnOptions.memory !== undefined;
  const memoryApplies = memoryTier !== "profile" || memorySwitch;
  const launchOptions = (resuming: boolean): OpenSessionOptions => ({
    sessionId,
    model,
    cwd,
    questions: questionMode,
    provider,
    agent,
    effort,
    ...(contextWindow !== undefined ? { contextWindow } : {}),
    isResume: resuming,
    ...(memoryApplies ? { memory } : {}),
    ...(closed !== undefined ? { closed } : {}),
    ...(skills !== undefined ? { skills } : {}),
    ...(values["native-approvals"] === true ? { nativeApprovals: true } : {}),
    ...(settingSources === undefined ? {} : { settingSources }),
    ...spawnOptions,
  });
  if (memoryApplies) {
    process.stderr.write(`provenance: memory = ${memory} (${memoryTier})\n`);
  } else {
    process.stderr.write(
      `divergence: profile "memory" not expressible on ${h.name}; harness default applies\n`,
    );
  }

  // Validate sessionId shape? let openSession handle via assertUsableSessionId
  // Unknown-id refusal reuses the run resume guard (src/cli/resume-guard.ts):
  // harnesses that create on unknown ids (onMissing === "create") are
  // refused before spawn with the same message shape hcn run uses.
  // Claude also checks the store here to distinguish naming a new session
  // from resuming an existing id.
  // Sessions take no --env, but the descriptor turn env still overlays the
  // child, so the guard checks through that same effective environment.
  //
  // Issue #440: an SDK-backed harness skips the CLI-store guard - its
  // conversations live in the SDK's native store and Agent.resume answers
  // a missing id natively. An id the caller names resumes when it is an
  // SDK conversation id (agent-<uuid>); a bare UUID names a CLI-chat
  // session and refuses with the incompatibility, never a silent fresh
  // conversation.
  if (resumeId !== undefined && h.sdk != null) {
    if (!h.sdk.resumeIdShape.test(resumeId)) {
      const { refusalOf, refuse } = await import("./refuse.js");
      refuse(refusalOf(sdkResumeIdRefusal(h, resumeId)), jsonMode, "closed");
      return;
    }
    isResume = true;
  }

  // The options' static checks run before the store lookup, in the session
  // preview's order (argv, then memory), so a launch refuses what its preview
  // refuses whatever the store holds (issue #604). Only the SDK id shape
  // depends on resuming, and the branch above already checked it; the
  // preview's rule (--resume resumes) stands in for the store's answer.
  try {
    buildSessionArgv(h, launchOptions(explicitResume));
    if (memoryApplies) buildTurnEnv(h, { memory }, "launch");
  } catch (err) {
    if (!(err instanceof ArgvRefusalError)) throw err;
    const { refusalOf, refuse } = await import("./refuse.js");
    refuse(refusalOf(err), jsonMode, "closed");
    return;
  }

  if (resumeId !== undefined && h.sdk == null) {
    const { effectiveGuardEnv, resumeStore: checkResumeStore } = await import("./resume-guard.js");
    // The guard reads the child's effective environment once (sessions take
    // no --env, but the descriptor turn env still overlays the child), and
    // home comes from that same env.
    const guardEnv = effectiveGuardEnv(process.env, launchEnv.env, {
      ...(memorySwitch ? buildTurnEnv(h, { memory }, "launch") : {}),
      ...(closed === undefined ? {} : closedSessionEnv(h, closed)),
    });
    const { path: storePath, exists } = checkResumeStore(h, {
      home: guardEnv.HOME ?? guardEnv.USERPROFILE ?? "",
      cwd: cwd ?? process.cwd(),
      sessionId,
      env: guardEnv,
    });
    // Exists in the store: resume it, whichever alias was typed. Absent and the
    // caller only named an id: a fresh session under that id, as before.
    isResume = storePath !== null && exists;
    if (explicitResume && storePath !== null && !exists) {
      const { refuse: guardRefuse } = await import("./refuse.js");
      guardRefuse(
        {
          message: `no ${h.name} session ${sessionId} found at ${storePath}`,
          issue: "invalid-option-value",
          supported: [`a session id that exists in ${h.name}'s store`],
        },
        jsonMode,
        "closed",
      );
      return;
    }
  }
  // A --session-id the dedicated store already holds would resume that
  // thread, which a closed session never does.
  if (closed !== undefined && isResume) {
    const { refusalOf, refuse } = await import("./refuse.js");
    try {
      refuseClosedExistingThread(h, sessionId);
    } catch (err) {
      if (!(err instanceof ArgvRefusalError)) throw err;
      refuse(refusalOf(err), jsonMode, "closed");
      return;
    }
  }

  // Issue #577: the memory switch governs threads this session starts; a
  // resumed thread on a harness that replays its start context keeps the
  // memory context it recorded then.
  const resumeMemory = memoryApplies ? sessionResumeMemoryNote(h, memory, isResume) : undefined;
  if (resumeMemory !== undefined) process.stderr.write(`divergence: ${resumeMemory}\n`);

  delete (process.env as Record<string, string | undefined>).HERDR_ENV;

  const wantJson = values.json === true;
  // Opt-in per-turn inactivity budget. 0 disables; no default. A session turn
  // can hang with the process alive, which no exit code reports.
  const rawStall = values.stall as string | undefined;
  let stallMs: number | undefined;
  if (rawStall !== undefined) {
    const seconds = Number(rawStall);
    if (!Number.isFinite(seconds) || seconds < 0) {
      process.stderr.write(`invalid --stall ${JSON.stringify(rawStall)}; expected seconds >= 0\n`);
      if (jsonMode) {
        const { writeFailurePair } = await import("./refuse.js");
        const { failureFromRejected } = await import("../execution/failure.js");
        writeFailurePair(
          failureFromRejected({
            issue: "invalid-option-value",
            detail: `invalid --stall ${JSON.stringify(rawStall)}`,
          }),
          "closed",
        );
      }
      process.exitCode = 2;
      return;
    }
    if (seconds > 0) stallMs = seconds * 1000;
  }
  // The whole-session wall-clock budget (--timeout), resolved above
  // through the one behaviour owner: 0 or unset means no deadline. When
  // it passes, the runner ends the session the way a stall ends it and
  // reports the timeout as the failure.
  const sessionTimeoutMs =
    timeoutSeconds !== undefined && timeoutSeconds > 0 ? timeoutSeconds * 1000 : undefined;
  const baseDeps =
    stallMs === undefined && sessionTimeoutMs === undefined
      ? nodeRunnerDeps()
      : nodeRunnerDeps({
          ...(stallMs !== undefined ? { stallMs } : {}),
          ...(sessionTimeoutMs !== undefined ? { sessionTimeoutMs } : {}),
        });
  // The fallback rides the session spawn (and every probe spawned through
  // the same deps) UNDER any env the spawn already carries - the descriptor
  // turn env and later additions keep winning - so the generic session API
  // stays untouched for this CLI-only setting.
  const sessionDeps =
    Object.keys(launchEnv.env).length > 0
      ? {
          ...baseDeps,
          spawn: (argv: readonly string[], opts: SpawnOptions) =>
            baseDeps.spawn(argv, { ...opts, env: { ...launchEnv.env, ...opts.env } }),
        }
      : baseDeps;
  // Capture the runner's final exitCode/cause for the --json `closed` event.
  // A refused session open (#345) or a crash with no open turn (#347)
  // leaves a session failure for `closed` to carry.
  const closeInfo: {
    exitCode: number | null;
    cause: SessionCloseCause;
    failure?: FailureSummary;
  } = { exitCode: null, cause: "clean" };
  const droppedIds: string[] = [];
  const deps = wantJson
    ? {
        ...sessionDeps,
        log: (e: Record<string, unknown>) => {
          if (e.event === "session_close") {
            closeInfo.exitCode = (e.exitCode as number | null) ?? null;
            closeInfo.cause = (e.cause as SessionCloseCause | undefined) ?? "clean";
            if (e.failure !== undefined && typeof e.failure === "object") {
              closeInfo.failure = e.failure as FailureSummary;
            }
          }
          if (e.event === "sends_dropped" && Array.isArray(e.ids)) {
            for (const id of e.ids as unknown[]) if (typeof id === "string") droppedIds.push(id);
          }
          sessionDeps.log?.(e);
        },
      }
    : sessionDeps;

  // The options were validated before the store lookup.
  const sessionOptions = launchOptions(isResume);

  let handle: ReturnType<typeof openSession>;
  // Map #300 (#302 decision 5): the session surface gates
  // extension-registered options at open, exactly as the run path does -
  // a missing extension refuses before the stream opens (failure +
  // closed pair on stdout in --json mode), a verified pass prints the
  // provenance line. Sessions take no --env, so the probe inherits the
  // process environment through the spawn adapter.
  if (agent !== undefined && h.turnOptions.agent?.probe !== undefined) {
    try {
      const verified = await gateExtensionOptions(h, { agent }, { cwd }, (h2, probe, opts) =>
        probeExtensionOption(h2, probe, opts, deps),
      );
      writeExtensionProvenance(verified);
    } catch (err) {
      if (err instanceof ArgvRefusalError) {
        const { refuse, refusalOf } = await import("./refuse.js");
        refuse(refusalOf(err), jsonMode, "closed");
        return;
      }
      throw err;
    }
  }
  if (closed !== undefined) {
    try {
      const { prepareClosedSession } = await import("./closed-session.js");
      await prepareClosedSession(h, closed, deps);
    } catch (err) {
      if (!(err instanceof ArgvRefusalError)) throw err;
      const { refusalOf, refuse } = await import("./refuse.js");
      refuse(refusalOf(err), jsonMode, "closed");
      return;
    }
    process.stderr.write(
      `provenance: closed = ${h.name} closed session (catalog ${closed.catalog}, home ${closed.home}, dedicated ${closed.dedicatedHome})\n`,
    );
  }
  try {
    const { getVersion } = await import("./version.js");
    handle = openSession(h, { ...sessionOptions, clientVersion: getVersion() }, deps);
  } catch (err) {
    if (err instanceof ArgvRefusalError) {
      const { refusalOf, refuse } = await import("./refuse.js");
      refuse(refusalOf(err), jsonMode, "closed");
      return;
    }
    // S002: the harness binary is missing or would not start. A transport
    // failure, not a refusal - exit 1, and the stream is still owed its pair.
    process.stderr.write(
      `could not open session: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    if (jsonMode) {
      const { writeFailurePair } = await import("./refuse.js");
      const { failureFromTransport } = await import("../execution/failure.js");
      writeFailurePair(
        failureFromTransport(err instanceof Error ? err.message : String(err)),
        "closed",
      );
    }
    process.exitCode = 1;
    return;
  }

  if (wantJson) {
    const { runJsonSession } = await import("./session-json.js");
    const { getVersion } = await import("./version.js");
    const version = getVersion();
    process.exitCode = await runJsonSession({
      handle,
      sessionId,
      harness: h.name,
      hcnVersion: version,
      questions: questionMode,
      origin: isResume ? "resumed" : "fresh",
      getCloseInfo: () => closeInfo,
      getDroppedIds: () => droppedIds,
    });
    markJsonCrashStream(false);
    return;
  }

  // The interactive REPL (shared with scripts/demo.ts --chat): one
  // consumer renders every turn and bare event, and after a send the
  // prompt returns with the next turn that ends, whichever turn that is.
  try {
    await runInteractiveSession(h, sessionId, handle);
  } finally {
    markJsonCrashStream(false);
  }
};
