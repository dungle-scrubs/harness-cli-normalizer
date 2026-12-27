import { lstatSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, sep } from "node:path";

/**
 * planTurn: the one owner of the parse-refuse-resolve-build protocol
 * (RFC-02 change 10). Raw arguments and config tiers in; the argv a turn
 * spawns, the runner options, the provenance, and the resolved behaviour
 * out - or one structured refusal. The run command spawns from the plan
 * and the inspect command previews from it, so the spawn line and the
 * preview agree by construction, skill tokens and passthrough included.
 */

import { probeExtensionOption } from "../execution/extension-probe.js";
import { nativeApprovalPreflightEvidence } from "../execution/failure.js";
import { nativeApprovalPlan } from "../execution/native-approval-plan.js";
import type { NativeSettingsInspector } from "../execution/native-settings.js";
import { nodeNativeSettingsInspector, nodeRunnerDeps } from "../execution/node-deps.js";
import { redactArgv, type TurnRunOptions } from "../execution/stream-turn.js";
import { verifyNativeSettings } from "../execution/verified-native-settings.js";
import {
  assertResumeLastRenderable,
  buildSpawnArgv,
  buildTurnEnv,
  promptTextOf,
  stdinPromptOf,
} from "../interpretation/argv.js";
import { assertIsolationCombination } from "../interpretation/isolation.js";
import {
  assertNativeRulesKept,
  type NativeRulesFile,
  replacedNativeRules,
} from "../interpretation/native-rules.js";
import { composeEscalatedPrompt } from "../interpretation/question.js";
import { ArgvRefusalError } from "../interpretation/refusal.js";
import {
  type ConfigTier,
  type ConfigTiers,
  FloorExceededError,
  type ProvenanceEntry,
  type ResolvedBehavior,
  resolveBehavior,
  resolveEffectiveOptions,
  type UnrenderableEntry,
} from "../interpretation/resolve-options.js";
import { recognizeNativeSpelling, supportedBy } from "../interpretation/support.js";
import { renderToolSelection } from "../interpretation/tool-selection.js";
import { mergeToolMaps } from "../interpretation/tool-vocabulary.js";
import { resolveEffortSlug } from "../interpretation/vocabulary.js";
import type { HarnessDescriptor, HarnessName } from "../knowledge/descriptor.js";
import { NATIVE_SETTINGS_SOURCES } from "../knowledge/native-settings.js";
import { defaultDescriptors } from "../knowledge/overrides.js";
import {
  detectPositionalPromptInjection,
  hasHcnFlag,
  parseCommonFlags,
  parseRunExtra,
  parseTurnOptions,
  resolvePromptAsync,
  splitPassthrough,
} from "./args.js";
import { ConfigError, loadProjectConfig, loadUserConfig } from "./config.js";
import {
  type ExtensionProbeFn,
  gateExtensionOptions,
  writeExtensionProvenance,
} from "./extension-gate.js";
import { resolveLaunchEnvironment } from "./launch-environment.js";
import { writeProvenance } from "./provenance.js";
import { configRefusal, type Refusal, refusalOf } from "./refuse.js";
import { effectiveGuardEnv } from "./resume-guard.js";
import { listKnownSkills, resolveSkillNames } from "./skills-root.js";

/** The impure edges a plan reads through, injectable for tests. */
export interface PlanDeps {
  readonly inspectNativeSettings?: NativeSettingsInspector;
  /** Map #300: the extension-registered option probe. Optional only so
   * legacy test fixtures can omit it - the default always provides the
   * real spawn, and production paths never construct PlanDeps without
   * it; when absent the gate skips (nothing probes, nothing renders
   * differently - the spec itself still refuses on absent extensions
   * at spawn time through the harness's own error). */
  readonly probeExtensionOption?: ExtensionProbeFn;
  readonly loadUserConfig: () => { readonly config: ConfigTier } | null;
  readonly loadProjectConfig: () => { readonly config: ConfigTier } | null;
  readonly listKnownSkills: () => readonly string[];
  /** Read harness settings files, for an access preset that replaces their
   * rules, from the child's working directory, so every path resolves as
   * it will in the child (relative ones, symlinks, /proc/self/cwd). The
   * paths come from childHomeFilePaths; one result per path, in order. */
  readonly readNativeFiles: (
    cwd: string | undefined,
    paths: readonly string[],
  ) => readonly NativeRulesFile[];
  readonly resolveSkillNames: (names: readonly string[], harness: HarnessName) => string[];
  readonly readPrompt: (args: {
    positionalPrompt?: string;
    promptFlag?: string;
    promptFile?: string;
  }) => Promise<{ prompt: string; source: string }>;
}

/** Every spelling a child may open for a file under its HOME. The kernel
 * follows symlinks before `..`, while a lexical join (Go's filepath.Join,
 * Node's path.join) collapses `..` first; the two disagree when HOME
 * crosses a symlink. Relative spellings stay relative: readNativeFiles
 * opens them from the child's cwd, as the child does. */
export const childHomeFilePaths = (home: string, segments: readonly string[]): string[] => {
  const lexical = join(home, ...segments);
  // Trailing separators name the same directory; dropping them keeps one
  // spelling per place. Only the platform's separator: on POSIX a trailing
  // backslash is part of the name.
  const trailing = sep === "/" ? /\/+$/ : /[\\/]+$/;
  const trimmed = home.length > 1 ? home.replace(trailing, "") : home;
  const physical = [trimmed, ...segments].join(sep);
  return lexical === physical ? [lexical] : [lexical, physical];
};

const readNativeFile = (path: string): NativeRulesFile => {
  try {
    // Only a regular file is read: a FIFO or device would block or stream.
    if (!statSync(path).isFile()) return { kind: "unreadable" };
    return { kind: "text", text: readFileSync(path, "utf8") };
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "ENOENT"
      ? { kind: "absent" }
      : { kind: "unreadable" };
  }
};

/** Read from the child's cwd by entering it for the synchronous reads and
 * leaving at once: the kernel then resolves each path exactly as in the
 * child. An empty or absent cwd is hcn's own, where the child starts. A cwd
 * hcn cannot enter leaves every file unreadable, which refuses. */
export const readNativeFilesFrom = (
  cwd: string | undefined,
  paths: readonly string[],
): NativeRulesFile[] => {
  if (cwd === undefined || cwd === "") return paths.map(readNativeFile);
  const here = process.cwd();
  try {
    process.chdir(cwd);
  } catch {
    return paths.map((): NativeRulesFile => ({ kind: "unreadable" }));
  }
  try {
    return paths.map(readNativeFile);
  } finally {
    process.chdir(here);
  }
};

export const defaultPlanDeps: PlanDeps = {
  inspectNativeSettings: nodeNativeSettingsInspector,
  probeExtensionOption: (h, probe, opts) => probeExtensionOption(h, probe, opts, nodeRunnerDeps()),
  loadUserConfig,
  loadProjectConfig,
  listKnownSkills,
  readNativeFiles: readNativeFilesFrom,
  resolveSkillNames,
  readPrompt: resolvePromptAsync,
};

export interface TurnPlan {
  /** Decided before any refusal can fire: a refused --json run still owes
   * the stream its terminal pair. */
  readonly wantJson: boolean;
  /** Everything the runner takes: the composed prompt, the resolved turn
   * options (raw ones on resume), cwd, env, resume, question mode, and
   * the passthrough tail. */
  readonly options: TurnRunOptions;
  /** The argv the runner will spawn, built by the same owner it uses. */
  readonly argv: readonly string[];
  readonly redactedArgv: readonly string[];
  /** Launch-only; empty on resume, where omitted options follow native
   * behavior. The one exception is the claudeConfigDir launch-environment
   * entry (issue #446): it rides resume paths too, because the setting
   * selects a spawn environment rather than a turn option. */
  readonly provenance: readonly ProvenanceEntry[];
  readonly unrenderable: readonly UnrenderableEntry[];
  readonly behavior: ResolvedBehavior;
  /** Tool names the grant passes through ungated, for the provenance line. */
  readonly nativeTools: readonly string[];
}

export type PlanOutcome =
  | { readonly kind: "plan"; readonly plan: TurnPlan }
  | { readonly kind: "refusal"; readonly refusal: Refusal; readonly wantJson: boolean };

export interface PlanRequest {
  /** Names the command in usage trailers. */
  readonly command: "run" | "inspect";
}

/** The refusal for an unknown flag: a native spelling typed before the
 * separator is recognized and redirected to the normalized flag (ADR 0003,
 * D7 part B); anything else keeps the plain unknown-flag error. */
const unknownFlagRefusal = (
  message: string,
  rawArgs: readonly string[],
  command: PlanRequest["command"],
): Refusal => {
  // parseArgs reports unknown long flags as "Unknown option '--x'" but
  // splits bundled short flags ("-nt" -> "Unknown option 'n'"). Match the
  // reported token back against the ORIGINAL argv: a short-flag bundle
  // that some descriptor spells exactly (pi's -nt) is recognizable; a
  // lone unknown token keeps the plain error.
  const flagMatch = message.match(/Unknown option '([A-Za-z0-9_-]+)'/);
  let rawFlag: string | undefined;
  if (flagMatch?.[1] !== undefined) {
    const reported = flagMatch[1].startsWith("-") ? flagMatch[1] : `-${flagMatch[1]}`;
    const fromArgv =
      rawArgs.find((a) => a === reported) ??
      (reported.length === 2
        ? rawArgs.find((a) => a.length > 2 && a.startsWith(reported))
        : undefined);
    rawFlag = fromArgv ?? reported;
  }
  const trailer = [`Run 'hcn ${command} --help' for usage.`];
  const native =
    rawFlag !== undefined ? recognizeNativeSpelling(defaultDescriptors(), rawFlag) : null;
  if (native === null) {
    return { message: `unknown flag: ${message}`, issue: "invalid-option-value", trailer };
  }
  const by = native.option.startsWith("discovery.")
    ? native.entries
    : supportedBy(defaultDescriptors(), native.option);
  const facet = native.option.split(".")[1];
  const normalizedSpelling = native.option.startsWith("discovery.")
    ? `--no-${facet === "instructionFiles" ? "instruction-files" : facet}`
    : `--${native.option.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
  return {
    message: `unknown flag: ${rawFlag} is a native spelling (used by ${native.entries.map((e) => e.harness).join(", ")}) - use the normalized ${normalizedSpelling} flag instead`,
    issue: "invalid-option-value",
    supportedBy: by,
    trailer,
  };
};

export const planTurn = async (
  h: HarnessDescriptor,
  rawArgs: readonly string[],
  request: PlanRequest,
  deps: PlanDeps = defaultPlanDeps,
): Promise<PlanOutcome> => {
  const { passthrough } = splitPassthrough(rawArgs);
  // Once parsing succeeds, the parsed values decide. Before that, a refusal
  // reads the flags the way the parser will, so a prompt whose text is
  // "--json" or "--native-approvals" is not the flag.
  let parsedFlags: { readonly json: boolean; readonly nativeApprovals: boolean } | undefined;
  const refusal = (r: Refusal): PlanOutcome => {
    const flags = parsedFlags ?? {
      json: hasHcnFlag(rawArgs, "--json"),
      nativeApprovals: hasHcnFlag(rawArgs, "--native-approvals"),
    };
    return {
      kind: "refusal",
      refusal: flags.nativeApprovals
        ? { ...r, nativeApproval: nativeApprovalPreflightEvidence(r.issue) }
        : r,
      wantJson: flags.json,
    };
  };
  const refused = (err: ArgvRefusalError): PlanOutcome => refusal(refusalOf(err));

  const injection = detectPositionalPromptInjection([...rawArgs]);
  if (injection) {
    return refused(
      new ArgvRefusalError({
        issue: "prompt-flag-injection",
        harness: h.name,
        supported: ["prompt must not start with '-'"],
        detail: `it would be parsed as a flag by ${h.bin}`,
      }),
    );
  }

  let parsed: ReturnType<typeof parseCommonFlags>;
  try {
    parsed = parseCommonFlags([...rawArgs], {
      nativeSettingsFingerprint: true,
      nativeApprovals: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return refusal(unknownFlagRefusal(message, rawArgs, request.command));
  }
  const values = parsed.values as Record<string, unknown>;
  const wantJson = values.json === true;
  parsedFlags = { json: wantJson, nativeApprovals: values["native-approvals"] === true };
  if (
    values["native-settings-fingerprint"] !== undefined &&
    values.mode !== undefined &&
    values.mode !== "headless-turn"
  ) {
    return refusal({
      issue: "invalid-option-value",
      message: "--native-settings-fingerprint supports headless-turn only",
    });
  }
  if (
    values["native-approvals"] === true &&
    (!wantJson || values["prompt-file"] === "-" || !values["native-settings-fingerprint"])
  )
    return refusal({
      issue: "invalid-option-value",
      message: "native approvals require --json, saved settings and a prompt outside stdin",
    });
  const positionals = parsed.positionals as string[];
  if (positionals.length > 1) {
    return refusal({
      message: `too many positionals for ${request.command}; expected one prompt`,
      issue: "invalid-option-value",
    });
  }
  if (passthrough.length === 0 && rawArgs.includes("--")) {
    return refusal({
      message: "-- separator given but no passthrough tokens followed it",
      issue: "invalid-option-value",
    });
  }

  let prompt: string;
  let explicitPrompt: boolean;
  try {
    const resolved = await deps.readPrompt({
      positionalPrompt: positionals[0],
      promptFlag: values.prompt as string | undefined,
      promptFile: values["prompt-file"] as string | undefined,
    });
    prompt = resolved.prompt;
    explicitPrompt = resolved.source !== "positional";
  } catch (err) {
    if (err instanceof ArgvRefusalError) return refused(err);
    if (err instanceof Error && (err as NodeJS.ErrnoException).code === "ENOENT") {
      return refusal({
        message: `prompt file not found: ${err.message}`,
        issue: "invalid-option-value",
      });
    }
    throw err;
  }

  let turnOpts: ReturnType<typeof parseTurnOptions>;
  let extra: ReturnType<typeof parseRunExtra>;
  try {
    turnOpts = parseTurnOptions(values);
    extra = parseRunExtra(values);
    assertIsolationCombination(h, { ...turnOpts, passthrough });
    // RFC-06: the id-less most-recent path refuses here - before skill
    // resolution, config load, and argv build - with the same
    // unsupported-option/resumeLast shape the builder raises at spawn
    // time, so it fires first on harnesses with no headless grammar.
    if (extra.resumeLast === true) assertResumeLastRenderable(h);
  } catch (err) {
    if (err instanceof ArgvRefusalError) return refused(err);
    throw err;
  }

  // RFC-06: the native approval plan and the verified-settings render
  // both bind to one exact session id, which an id-less most-recent turn
  // never has. Refuse here, ahead of the nativeApprovalPlan dispatch
  // below and the streamTurn dispatch, with invalid-option-value.
  if (extra.resumeLast === true && values["native-approvals"] === true) {
    return refused(
      new ArgvRefusalError({
        issue: "invalid-option-value",
        harness: h.name,
        message:
          "--native-approvals with --resume-last is refused: the native approval plan binds to one exact session turn, and there is no id to bind",
        supported: ["--resume <id> with --native-approvals for a bound turn"],
      }),
    );
  }
  if (extra.resumeLast === true && values["native-settings-fingerprint"] !== undefined) {
    return refused(
      new ArgvRefusalError({
        issue: "invalid-option-value",
        harness: h.name,
        option: "nativeSettingsFingerprint",
        message:
          "--native-settings-fingerprint with --resume-last is refused: the saved settings must match one exact session id, and there is no id to match",
        supported: ["--resume <id> with --native-settings-fingerprint for a bound turn"],
      }),
    );
  }

  // issue #38: skill names resolve against the caller's registry root (an
  // fs read, the CLI's); the descriptor renders them (RFC-02 change 2).
  const { skillNames, ...turnOptsSansNames } = turnOpts;
  turnOpts = turnOptsSansNames;
  // An empty `--skills=` is still a skills selection; normalization drops
  // it, so refuse it here beside a Pi fingerprint, which admits none.
  if (
    skillNames !== undefined &&
    NATIVE_SETTINGS_SOURCES[h.name] === "pi-session-v1" &&
    values["native-settings-fingerprint"] !== undefined
  ) {
    return refused(
      new ArgvRefusalError({
        issue: "invalid-option-value",
        harness: h.name,
        detail:
          "Pi native settings require an exact resume with no settings options or passthrough",
        supported: ["freshly verified native settings for this exact saved session"],
      }),
    );
  }
  if (skillNames !== undefined && skillNames.length > 0) {
    try {
      turnOpts = {
        ...turnOpts,
        skills: {
          picks: deps.resolveSkillNames(skillNames, h.name),
          known: deps.listKnownSkills(),
        },
      };
    } catch (err) {
      if (err instanceof ArgvRefusalError) return refused(err);
      throw err;
    }
  }

  // RFC 35 (Lucid): an extension path names a regular file the harness
  // loads; a missing path or a link refuses before spawn. The descriptor
  // checks shape and support; the file itself is the CLI's fs read.
  for (const path of turnOpts.extensions ?? []) {
    let regular = false;
    try {
      regular = typeof path === "string" && path.startsWith("/") && lstatSync(path).isFile();
    } catch {
      regular = false;
    }
    if (!regular)
      return refused(
        new ArgvRefusalError({
          issue: "invalid-option-value",
          harness: h.name,
          option: "extensions",
          supported: ["absolute paths to regular files"],
          detail: String(path),
        }),
      );
  }

  // Config files load on EVERY run, launch or resume: the tiers feed the
  // defaults profile on launch, and hcn-owned behaviour (question mode,
  // timeout) resolves from them on resume too - otherwise a no-ask
  // session would flip its preamble on the answer turn.
  const tiers: { user?: ConfigTier; project?: ConfigTier } = {};
  try {
    const user = deps.loadUserConfig();
    if (user !== null) tiers.user = user.config;
    const project = deps.loadProjectConfig();
    if (project !== null) tiers.project = project.config;
  } catch (err) {
    if (err instanceof ConfigError) {
      return refusal(configRefusal(err));
    }
    throw err;
  }

  // Defaults stay launch-only. Resume uses the merged tool vocabulary to
  // render explicit grants while omitted settings follow native behavior.
  let effectiveTurnOpts = turnOpts;
  let provenance: readonly ProvenanceEntry[] = [];
  let unrenderable: readonly UnrenderableEntry[] = [];
  if (extra.resume === undefined && extra.resumeLast !== true) {
    try {
      const resolved = resolveEffectiveOptions(h, { ...turnOpts, prompt }, tiers as ConfigTiers);
      const { prompt: _prompt, ...rest } = resolved.options;
      effectiveTurnOpts = rest as typeof turnOpts;
      provenance = resolved.provenance;
      unrenderable = resolved.unrenderable;
    } catch (err) {
      if (err instanceof FloorExceededError) {
        return refusal({ message: err.message, issue: "invalid-tool-grant" });
      }
      if (err instanceof ArgvRefusalError) return refused(err);
      throw err;
    }
  } else if (
    turnOpts.tools !== undefined ||
    turnOpts.excludeTools !== undefined ||
    turnOpts.access !== undefined
  ) {
    const mergedToolMap = mergeToolMaps({
      user: tiers.user?.toolMap,
      project: tiers.project?.toolMap,
    });
    if (Object.keys(mergedToolMap).length > 0) {
      effectiveTurnOpts = { ...effectiveTurnOpts, toolMap: mergedToolMap };
    }
  }

  const behavior = resolveBehavior(
    { questions: turnOpts.questions, timeoutSeconds: extra.timeoutSeconds },
    tiers as ConfigTiers,
  );

  // Issue #446: the user-config claudeConfigDir setting resolves a
  // CLAUDE_CONFIG_DIR fallback for claude launches on every run path -
  // fresh, named resume and resume-last alike - because it is a launch
  // environment, not a turn option. Riding options.env hands it to the
  // spawn overrides (under any per-call --env entry) and to the run
  // resume guards, which read the child's effective environment; the
  // provenance entry makes the applied setting visible in diagnostics.
  const launchEnv = resolveLaunchEnvironment(h, tiers.user, process.env, extra.env);
  provenance = [...provenance, ...launchEnv.provenance];
  const envOverrides: Record<string, string> | undefined =
    extra.env !== undefined || Object.keys(launchEnv.env).length > 0
      ? { ...launchEnv.env, ...(extra.env ?? {}) }
      : undefined;

  // RFC-05: on an effort-in-model harness the resolved slug replaces
  // opts.model once, on launch and resume alike, before buildSpawnArgv -
  // so capabilities, provenance, and the decoder see the slug that runs.
  // Only arg-tier --effort enforces (turnOpts carries the parsed args);
  // the model rides from any tier (arg --model, else the resolved
  // config-tier model on launch) or none. The step also runs when a model
  // from any tier is present without effort, so a bare stem refuses with
  // its row instead of reaching turnTail's full-list unknown-model. A
  // resolver refusal surfaces like any other argv refusal. Provenance
  // keeps the supplying entry's tier and takes the slug as its value;
  // when no model entry exists an arg-tier one is appended - but only
  // when the slug differs, so a valid slug without effort leaves
  // provenance untouched. Never on resume, where provenance stays absent
  // as today.
  const effortModel = turnOpts.model ?? effectiveTurnOpts.model;
  if (
    (turnOpts.effort !== undefined || effortModel !== undefined) &&
    h.turnOptions.effort?.kind === "effort-in-model"
  ) {
    let slug: string | undefined;
    try {
      slug = resolveEffortSlug(h, effortModel, turnOpts.effort);
    } catch (err) {
      if (err instanceof ArgvRefusalError) return refused(err);
      throw err;
    }
    if (slug !== undefined && slug !== effortModel) {
      effectiveTurnOpts = { ...effectiveTurnOpts, model: slug };
      // RFC-06: a resume-last turn never carries launch-only provenance
      // (RFC-05 landed, so this guard's discriminant applies now).
      if (extra.resume === undefined && extra.resumeLast !== true) {
        provenance = provenance.some((p) => p.key === "model")
          ? provenance.map((p) => (p.key === "model" ? { ...p, value: slug } : p))
          : [...provenance, { key: "model", value: slug, tier: "arg" }];
      }
    }
  }

  // The prompt here is the COMPOSED one (escalation preamble included):
  // redactArgv masks by position, so an argv built from the raw prompt
  // would leak it into the spawn line. It carries its provenance: an
  // explicit prompt (flag or file) may start with a dash.
  const options: TurnRunOptions = {
    ...effectiveTurnOpts,
    ...(values["native-approvals"] === true ? { nativeApprovals: true } : {}),
    prompt: {
      text: composeEscalatedPrompt(prompt, behavior.questions.value),
      explicit: explicitPrompt,
    },
    ...(extra.cwd !== undefined ? { cwd: extra.cwd } : {}),
    ...(envOverrides !== undefined ? { env: envOverrides } : {}),
    ...(extra.resume !== undefined ? { resume: extra.resume } : {}),
    ...(extra.resumeLast === true ? { resumeLast: true as const } : {}),
    ...(values["native-settings-fingerprint"] !== undefined
      ? { nativeSettingsFingerprint: String(values["native-settings-fingerprint"]) }
      : {}),
    questions: behavior.questions.value,
    ...(passthrough.length > 0 ? { passthrough } : {}),
  };

  let argv: string[];
  try {
    const replaced = replacedNativeRules(h, options.access);
    if (replaced !== undefined) {
      // The harness reads the file under the home it runs with, so a
      // per-call --env HOME moves the check with the child, as the resume
      // guard does.
      const childEnv = effectiveGuardEnv(
        process.env,
        envOverrides ?? {},
        buildTurnEnv(
          h,
          options,
          options.resume === undefined && options.resumeLast !== true ? "launch" : "resume",
        ),
      );
      const home = childEnv.HOME || childEnv.USERPROFILE || homedir();
      const paths = childHomeFilePaths(home, replaced.file);
      for (const file of deps.readNativeFiles(options.cwd, paths)) {
        assertNativeRulesKept(h, options.access, file);
      }
    }
    if (options.nativeApprovals)
      argv = nativeApprovalPlan(h, options, deps.inspectNativeSettings).argv;
    else {
      const verifiedNativeSettings = verifyNativeSettings(h, options, deps.inspectNativeSettings);
      argv = buildSpawnArgv(h, { ...options, verifiedNativeSettings });
    }
  } catch (err) {
    if (err instanceof ArgvRefusalError) return refused(err);
    throw err;
  }

  // On a harness whose include flag is not a strict allowlist (claude), a
  // name outside the curated set passes through ungated; say which ones so
  // a wrong-case name is visible.
  let nativeTools: readonly string[] = [];
  const grant = effectiveTurnOpts.tools;
  if (grant !== undefined && grant.length > 0) {
    try {
      nativeTools = renderToolSelection(h, {
        include: [...grant],
        toolMap: options.toolMap,
      }).passthrough;
    } catch {
      // the builder above already refused
    }
  }

  // Map #300 (#302 decision 2): extension-registered options verify
  // against the installed harness here - AFTER every other refusal source
  // (parse, resume guards, fingerprint exclusivity, argv build) has had
  // its chance, so a call that refuses for another reason never pays for
  // or depends on a probe, and immediately BEFORE the plan is returned -
  // the last pre-spawn point. The gate is lazy: it spawns a probe only
  // for options that are set on the EFFECTIVE options (arg or config)
  // whose spec declares one; bare runs never probe.
  if (deps.probeExtensionOption !== undefined) {
    try {
      const verified = await gateExtensionOptions(
        h,
        effectiveTurnOpts as unknown as Record<string, unknown>,
        { cwd: extra.cwd, env: envOverrides },
        deps.probeExtensionOption,
      );
      writeExtensionProvenance(verified);
    } catch (err) {
      if (err instanceof ArgvRefusalError) return refused(err);
      throw err;
    }
  }

  return {
    kind: "plan",
    plan: {
      wantJson,
      options,
      argv,
      redactedArgv: redactArgv(argv, promptTextOf(options), stdinPromptOf(h, options) !== null),
      provenance,
      unrenderable,
      behavior,
      nativeTools,
    },
  };
};

/** The diagnostics a plan prints to stderr - never stdout, which carries
 * the NDJSON contract: provenance and divergence, the argv line under the
 * given label, the question-mode provenance, and the native tool names. */
export const writePlanDiagnostics = (
  h: HarnessDescriptor,
  plan: TurnPlan,
  label: "spawn" | "argv",
): void => {
  writeProvenance(h.name, plan.provenance, plan.unrenderable);
  const env = buildTurnEnv(
    h,
    plan.options,
    plan.options.resume === undefined && plan.options.resumeLast !== true ? "launch" : "resume",
  );
  if (Object.keys(env).length > 0) {
    process.stderr.write(
      `env: ${Object.entries(env)
        .map(([key, value]) => `${key}=${value}`)
        .join(" ")}\n`,
    );
  }
  process.stderr.write(
    `${label}: ${plan.redactedArgv.map((token) => (token === "" ? '""' : token)).join(" ")}\n`,
  );
  process.stderr.write(
    `provenance: questions = ${plan.behavior.questions.value} (${plan.behavior.questions.tier})\n`,
  );
  if (plan.nativeTools.length > 0) {
    process.stderr.write(`provenance: native tools = ${JSON.stringify(plan.nativeTools)}\n`);
  }
};
