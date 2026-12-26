/**
 * Argv construction: pure functions turning a descriptor + launch options
 * into the exact argv a spawner would exec. Ordering rules (positional
 * prompt before tool grants) and the spawn-boundary refusals live here so
 * no caller re-derives them.
 */
import type {
  AccessValue,
  DiscoveryFacet,
  HarnessDescriptor,
  JsonSettingsFragment,
  StreamingGranularity,
} from "../knowledge/descriptor.js";
import { DISCOVERY_FACETS } from "../knowledge/descriptor.js";
import type { NativeSettingsSnapshot } from "../knowledge/native-settings.js";
import { defaultDescriptors } from "../knowledge/overrides.js";
import { type ClosedSessionPaths, renderClosedSession } from "./closed-session.js";
import { hintFor } from "./hints.js";
import { renderArgvParts, renderInlineSettings } from "./inline-settings.js";
import { assertIsolationCombination } from "./isolation.js";
import { promptAfterSeparator, renderVerifiedNativeSettings } from "./native-settings-argv.js";
import { ArgvRefusalError } from "./refusal.js";
import { assertAccessExclusivity } from "./resolve-options.js";
import { assertUsableSessionId, SESSION_ID_MAX, SessionIdRefusalError } from "./session-id.js";
import {
  renderSkillsSelection,
  requireSkillsSupport,
  type SkillsSelection,
} from "./skills-selection.js";
import { supportedBy } from "./support.js";
import { renderToolSelection } from "./tool-selection.js";
import type { ToolMap } from "./tool-vocabulary.js";
import { renderTurnOptions } from "./turn-options.js";
import { validateModel } from "./vocabulary.js";

export type { RefusalIssue } from "./refusal.js";
export { ArgvRefusalError, buildRefusalMessage, REFUSAL_ISSUES } from "./refusal.js";

/** A prompt carries its own provenance (RFC-02 change 13): a plain string
 * is an implicit, positional prompt; the object form came from an explicit
 * flag or file, so a leading dash is the caller's intent, not a flag. */
export type Prompt = string | { readonly text: string; readonly explicit: boolean };

/** The one accessor for the prompt's text, for builders, the runner, and
 * redaction alike. */
export const promptTextOf = (opts: { readonly prompt: Prompt }): string =>
  typeof opts.prompt === "string" ? opts.prompt : opts.prompt.text;

/** The same prompt with new text: the composed form keeps its provenance. */
export const withPromptText = (prompt: Prompt, text: string): Prompt =>
  typeof prompt === "string" ? text : { ...prompt, text };

/** One guard for every builder that places a positional prompt: an
 * implicit prompt may not start with '-' (it would be parsed as a flag),
 * while an explicit one - `hcn run --prompt "-bad"` - passes. Selector
 * hygiene (session ids) lives in session-id.ts; model selectors go through
 * validateModel - both refuse, never sanitize. */
const assertCleanPrompt = (h: HarnessDescriptor, prompt: Prompt): void => {
  if (typeof prompt !== "string" && prompt.explicit) return;
  if (promptTextOf({ prompt }).startsWith("-")) {
    throw new ArgvRefusalError({
      issue: "prompt-flag-injection",
      harness: h.name,
      supported: ["prompt must not start with '-'"],
      detail: `it would be parsed as a flag by ${h.bin}`,
    });
  }
};

export interface DiscoveryOptions {
  readonly tools?: boolean;
  readonly instructionFiles?: boolean;
  readonly extensions?: boolean;
  readonly skills?: boolean;
}

export interface TurnOptions {
  readonly isolation?: "tool-free";
  readonly prompt: Prompt;
  readonly tools?: readonly string[];
  readonly excludeTools?: readonly string[];
  /** Caller-directed skills allowlist: the resolved picks and the
   * registry's known names. Rendered per descriptor by
   * renderSkillsSelection (pi loads each pick with discovery off; claude
   * and codex turn the complement off); muse refuses. */
  readonly skills?: SkillsSelection;
  readonly model?: string;
  readonly autonomy?: boolean;
  readonly effort?: string;
  readonly sandbox?: string;
  readonly contextWindow?: number;
  readonly provider?: string;
  /** Named-agent selection (map #288): the caller picks among agents the
   * harness defines natively. claude and antigravity render the native
   * `--agent <name>`; harnesses without a spec refuse. The name passes
   * through - an unknown name is the harness's own native error, never an
   * hcn refusal (no stable machine roster exists to validate against). */
  readonly agent?: string;
  readonly discovery?: DiscoveryOptions;
  readonly write?: boolean;
  readonly shell?: boolean;
  /** Persistent cross-session memory (ratified 2026-08-26). false = the
   * harness loads no cross-session memory into context (profile default);
   * true = opt back in. claude renders a spawn env var, codex a feature
   * flag, pi is vacuously off, muse refuses explicit values (no off
   * switch exists - memory stays on, reported as divergence). */
  readonly memory?: boolean;
  readonly maxSteps?: number;
  /** issue #48: replaces the harness's built-in system prompt (opt-in-only,
   * no profile entry). claude/pi: flag-value (claude pairs the dynamic-section
   * exclusion); codex: config-kv `instructions` (literal or path); muse:
   * refuses with hint. */
  readonly systemPrompt?: string;
  /** issue #48: appends to the built-in prompt (claude/pi only). */
  readonly appendSystemPrompt?: string;
  /** RFC 35 (Lucid): extension files the harness loads for this turn. */
  readonly extensions?: readonly string[];
  /** question mode: which preamble hcn injects (ask/assume/none).
   * A BEHAVIOR INSTRUCTION, not a turn option. It never renders into any
   * harness argv; the CLI layer turns it into the prompt preamble and
   * arms question-block detection. Undefined means the default: "ask". */
  readonly questions?: import("./question.js").QuestionMode;
  /** The merged toolMap (every harness, native plus tier), the one shape
   * past option resolution (RFC-02 change 8). */
  readonly toolMap?: ToolMap;
  readonly access?: AccessValue;
  /** Issue #457 / #521: which settings scopes the child loads (claude's
   * --setting-sources argv; cursor's SDK open line), as a validated
   * selection of the descriptor's values. Rendered by the descriptor's
   * `settingSources` fact. */
  readonly settingSources?: readonly string[];
}

export interface ResumeOptions extends TurnOptions {
  readonly sessionId: string;
}

export type LaunchOptions = TurnOptions;

/** Returns the exact text to pipe, or null when it travels in argv. */
export function stdinPromptOf(h: HarnessDescriptor, opts: TurnOptions): string | null {
  const transport = h.launch.stdinPrompt;
  if (!transport) return null;
  const text = promptTextOf(opts);
  if (text.length <= transport.aboveBytes / 3) return null;
  return text.length > transport.aboveBytes ||
    new TextEncoder().encode(text).byteLength > transport.aboveBytes
    ? text
    : null;
}

/** Shared autonomy spelling and refusal for turn and session spawns. */
const autonomyFlagOf = (h: HarnessDescriptor): string => {
  if (h.autonomy === null) {
    const by = supportedBy(defaultDescriptors(), "autonomy");
    throw new ArgvRefusalError({
      issue: "no-autonomy-mode",
      harness: h.name,
      supported: by.map((e) => `${e.harness} ${e.spelling}`),
      supportedBy: by,
      hint: "pi has no unattended-run flag; approximate with a per-tool allowlist (--tools read,bash) if you need unattended behavior on pi",
    });
  }
  return h.autonomy.flag;
};

/** The shared tail of a headless turn: inline prompt, stream flags and
 * validated selections. Tool names travel in one joined argument; inline
 * prompt text precedes variadic tool grants. */
/** Issue #457 / #521: validate a caller's setting-source selection against
 * the descriptor's fact - non-empty, known values, no repeats - and refuse
 * on a harness with no such fact. One owner, so the run and session paths
 * cannot drift. The fact's arm decides only how a valid selection
 * renders (argv flag vs SDK open line); the validation is the same. */
export const validateSettingSources = (
  h: HarnessDescriptor,
  raw: readonly string[],
): readonly string[] => {
  const fact = h.settingSources;
  if (fact === null || fact === undefined) {
    const supported = Object.values(defaultDescriptors())
      .filter((d): d is HarnessDescriptor => d.settingSources != null)
      .map((d) => d.name);
    throw new ArgvRefusalError({
      issue: "unsupported-option",
      harness: h.name,
      option: "settingSources",
      supported,
      detail: "this harness has no setting-sources flag",
    });
  }
  if (raw.length === 0) {
    throw new ArgvRefusalError({
      issue: "invalid-option-value",
      harness: h.name,
      option: "settingSources",
      supported: [...fact.values],
      detail: "a non-empty comma list",
    });
  }
  const seen = new Set<string>();
  for (const value of raw) {
    if (!fact.values.includes(value)) {
      throw new ArgvRefusalError({
        issue: "invalid-option-value",
        harness: h.name,
        option: "settingSources",
        supported: [...fact.values],
        detail: value,
      });
    }
    if (seen.has(value)) {
      throw new ArgvRefusalError({
        issue: "invalid-option-value",
        harness: h.name,
        option: "settingSources",
        supported: [...fact.values],
        detail: `repeated value ${JSON.stringify(value)}`,
      });
    }
    seen.add(value);
  }
  return raw;
};

/** The argv tokens a setting-source selection renders: the descriptor's
 * flag plus the joined selection, or nothing on a harness without the
 * argv arm (the SDK arm renders on the worker's private open line, never
 * argv; a null fact renders nothing because validation already refused
 * it). An omitted explicit selection renders the descriptor's defaults
 * (claude's curated session default, `project`). */
const settingSourcesTokens = (
  h: HarnessDescriptor,
  explicit?: readonly string[],
): readonly string[] => {
  const fact = h.settingSources;
  if (fact === null || fact === undefined || fact.kind !== "argv-flag") return [];
  return [fact.flag, (explicit ?? fact.defaults).join(",")];
};

/** Issue #457: an explicit selection and the extensions-off facet select
 * the same native flag's value differently on claude (the facet's only
 * spelling is --setting-sources project), so the pair refuses rather
 * than emitting the flag twice with two meanings. */
const assertSettingSourcesCombination = (
  h: HarnessDescriptor,
  opts: { readonly settingSources?: readonly string[]; readonly discovery?: DiscoveryOptions },
): void => {
  if (opts.settingSources === undefined) return;
  validateSettingSources(h, opts.settingSources);
  if (opts.discovery?.extensions !== false) return;
  const discoverySpec = h.turnOptions.discovery;
  const facetRender =
    discoverySpec?.kind === "discovery" ? discoverySpec.facets.extensions?.render : undefined;
  const facetFlags = facetRender?.kind === "flag-list" ? facetRender.flags : [];
  const settingFlag = h.settingSources?.kind === "argv-flag" ? h.settingSources.flag : undefined;
  if (settingFlag !== undefined && facetFlags.includes(settingFlag)) {
    throw new ArgvRefusalError({
      issue: "mutually-exclusive-options",
      harness: h.name,
      option: "settingSources",
      supported: [
        "--setting-sources selects the scopes; --no-extensions pins them to project - pick one",
      ],
      detail: "--setting-sources with --no-extensions",
    });
  }
};

const turnTail = (
  h: HarnessDescriptor,
  opts: TurnOptions,
  settings: readonly JsonSettingsFragment[],
  prompt: "inline" | "after-separator" = "inline",
): string[] => {
  const stdinPrompt = stdinPromptOf(h, opts);
  if (stdinPrompt === null) assertCleanPrompt(h, opts.prompt);
  const promptToken =
    stdinPrompt === null ? promptTextOf(opts) : (h.launch.stdinPrompt?.argument ?? "");
  const tail = prompt === "inline" ? [promptToken] : [];
  tail.push(...h.launch.streamFlags);
  if (opts.model !== undefined) {
    const validated = validateModel(h, opts.model);
    if (!validated.ok) {
      const supported = [...h.vocabulary.models, ...Object.keys(h.vocabulary.aliases)];
      throw new ArgvRefusalError({
        issue: "unknown-model",
        harness: h.name,
        supported: supported.length ? supported : ["no curated models"],
        detail: opts.model,
      });
    }
    tail.push(h.vocabulary.modelFlag, validated.id);
  }
  if (opts.autonomy === true) {
    tail.push(autonomyFlagOf(h));
  }
  if (opts.tools !== undefined || opts.excludeTools !== undefined) {
    const rendered = renderToolSelection(h, {
      include: opts.tools,
      exclude: opts.excludeTools,
      toolMap: opts.toolMap,
    });
    tail.push(...rendered.tokens);
  }
  const skillParts = opts.skills === undefined ? undefined : renderSkillsSelection(h, opts.skills);
  tail.push(...(skillParts?.tokens ?? []));
  // Issue #457: an explicit selection renders on launch and resume alike;
  // no selection renders nothing, exactly as before the flag existed.
  if (opts.settingSources !== undefined) tail.push(...settingSourcesTokens(h, opts.settingSources));
  tail.push(...renderInlineSettings([...settings, ...(skillParts?.settings ?? [])]));
  return tail;
};

/** The prompt that follows every flag, behind the harness's own `--`. */
const separatedPrompt = (h: HarnessDescriptor, opts: TurnOptions): string[] => {
  const stdinPrompt = stdinPromptOf(h, opts);
  return ["--", stdinPrompt === null ? promptTextOf(opts) : (h.launch.stdinPrompt?.argument ?? "")];
};

const renderTurnArgv = (
  h: HarnessDescriptor,
  opts: TurnOptions,
  phase: "launch" | "resume",
  nativeSettingsArgs: readonly string[] = [],
  prompt: "inline" | "after-separator" = "inline",
): string[] => {
  const before = renderTurnOptions(h, opts, phase, "before-prompt");
  const after = renderTurnOptions(h, opts, phase, "after-prompt");
  return [
    ...before.tokens,
    ...nativeSettingsArgs,
    ...turnTail(h, opts, [...before.settings, ...after.settings], prompt),
    ...after.tokens,
  ];
};

/** The argv an SDK-backed harness spawns (issue #440): the private worker
 * marker, and nothing else - model, resume and the access restriction
 * ride the worker's private open line, never argv. Every refusal the CLI
 * grammar raises still fires first (unknown model, an option with no
 * descriptor spec, a tool grant, a skills allowlist): the worker expresses
 * only what the descriptor declares, so an option the backend cannot
 * express must refuse exactly as it did before, never pass silently. The
 * OS spawn adapter is the only code that rewrites the marker into the
 * real node + worker entrypoint. */
const sdkWorkerArgv = (
  h: Exclude<HarnessDescriptor["sdk"], null | undefined>,
  descriptor: HarnessDescriptor,
  opts: TurnOptions,
  phase: "launch" | "resume",
): string[] => {
  if (opts.model !== undefined) {
    const validated = validateModel(descriptor, opts.model);
    if (!validated.ok) {
      throw new ArgvRefusalError({
        issue: "unknown-model",
        harness: descriptor.name,
        supported: [
          ...descriptor.vocabulary.models,
          ...Object.keys(descriptor.vocabulary.aliases),
          ...(descriptor.vocabulary.effortSlugs !== undefined
            ? Object.keys(descriptor.vocabulary.effortSlugs)
            : []),
        ],
        detail: opts.model,
      });
    }
  }
  renderTurnOptions(descriptor, opts, phase);
  if (opts.tools !== undefined || opts.excludeTools !== undefined) {
    renderToolSelection(descriptor, {
      include: opts.tools,
      exclude: opts.excludeTools,
      toolMap: opts.toolMap,
    });
  }
  if (opts.skills !== undefined) renderSkillsSelection(descriptor, opts.skills);
  return [h.workerMarker];
};

export const buildLaunchArgv = (h: HarnessDescriptor, opts: LaunchOptions): string[] => {
  if (h.sdk != null) return sdkWorkerArgv(h.sdk, h, opts, "launch");
  return [h.bin, ...h.launch.baseFlags, ...renderTurnArgv(h, opts, "launch")];
};

/** Descriptor-derived spawn-env assignments for a turn (claude's memory
 * disable is an env var, not a flag). Pure data: merge OVER the caller's
 * env at spawn - an explicit normalized option beats a contradicting raw
 * variable. Phase matches how the argv was built; env-kind renders
 * contribute no tokens, so the argv builders ignore them by construction.
 * The input is Pick<TurnOptions, "memory"> because memory is the only
 * dimension that can render env today - widen deliberately if a second
 * env-kind option lands. */
export const buildTurnEnv = (
  h: HarnessDescriptor,
  opts: Pick<TurnOptions, "memory">,
  phase: "launch" | "resume",
): Record<string, string> => {
  const { env } = renderTurnOptions(h, { prompt: "", memory: opts.memory }, phase);
  return env;
};

/** A session id that fails the shape rule is a spawn-boundary refusal like
 * any other: typed, so streamTurn turns it into failure + done and the CLI
 * exits 2, instead of a bare SessionIdRefusalError escaping the runner. */
const refuseUnusableSessionId = (h: HarnessDescriptor, sessionId: string): void => {
  try {
    assertUsableSessionId(sessionId);
  } catch (e) {
    if (!(e instanceof SessionIdRefusalError)) throw e;
    throw new ArgvRefusalError({
      issue: "invalid-option-value",
      harness: h.name,
      message: `${h.name} cannot resume ${e.message}`,
      supported: [
        `a session id of letters, digits, '.', '_', ':', '@', '-' only, starting with a letter or digit, at most ${SESSION_ID_MAX} chars`,
      ],
      detail: e.message,
    });
  }
};

const resumeArgv = (
  h: HarnessDescriptor,
  opts: ResumeOptions & Pick<SpawnArgvOptions, "verifiedNativeSettings">,
  nativeSettingsArgs: readonly string[],
): string[] => {
  refuseUnusableSessionId(h, opts.sessionId);
  assertAccessExclusivity(h, opts);
  if (h.sdk != null) {
    // Issue #440: the SDK store's conversations are agent-<uuid>. A bare
    // UUID is a CLI-chat session id - a different, incompatible store -
    // and must be refused explicitly rather than handed to Agent.resume,
    // which would answer a foreign (missing) id. The CLI transcript
    // reader still accepts bare UUIDs against the historical chats store.
    if (!h.sdk.resumeIdShape.test(opts.sessionId)) throw sdkResumeIdRefusal(h, opts.sessionId);
    return sdkWorkerArgv(h.sdk, h, opts, "resume");
  }
  // A Pi settings fingerprint refuses passthrough, so Pi's own `--` is free:
  // a prompt such as `--no-extensions` stays the message and cannot become
  // a flag the fingerprint guard never saw (RFC 35).
  const prompt = promptAfterSeparator(opts) ? "after-separator" : "inline";
  // Subcommands lead, then the resume token and id, then the flags the
  // RESUME grammar accepts (never inherited launch flags - codex exec
  // resume rejects --sandbox). One shape serves both styles:
  // `claude --resume <id> -p <prompt>`, `codex exec resume <id> --json
  // <prompt>`, `muse exec --session-id <id> <prompt>`.
  return [
    h.bin,
    ...h.launch.subcommands,
    h.resume.flag,
    opts.sessionId,
    ...h.resume.extraFlags,
    ...renderTurnArgv(h, opts, "resume", nativeSettingsArgs, prompt),
    ...(prompt === "after-separator" ? separatedPrompt(h, opts) : []),
  ];
};

export const buildResumeArgv = (h: HarnessDescriptor, opts: ResumeOptions): string[] =>
  resumeArgv(h, opts, []);

/** What a spawn needs beyond the turn options: the session to resume, if
 * any, and the raw passthrough tail (ADR 0003). */
export interface SpawnArgvOptions extends TurnOptions {
  readonly resume?: string;
  /** Resume the harness's most recent session without naming an id (RFC-06).
   * Mutually exclusive with `resume`; renderable only when the descriptor's
   * `resumeLast.headless` is true, else an unsupported-option refusal. */
  readonly resumeLast?: true;
  readonly passthrough?: readonly string[];
  /** Internal read result. Execution independently checks the source before using it. */
  readonly verifiedNativeSettings?: NativeSettingsSnapshot;
}

/** Refuse an id-less most-recent turn on a harness with no renderable
 * most-recent grammar (RFC-06). One owner for the refusal shape: the
 * resume-last builder and planTurn both raise it from here, so the plan
 * fires first with the same unsupported-option/resumeLast shape the
 * builder would raise at spawn time. */
export const assertResumeLastRenderable = (
  h: HarnessDescriptor,
): Extract<NonNullable<HarnessDescriptor["resumeLast"]>, { readonly headless: true }> => {
  const resumeLast = h.resumeLast;
  if (resumeLast?.headless === true) return resumeLast;
  const by = supportedBy(defaultDescriptors(), "resumeLast");
  throw new ArgvRefusalError({
    issue: "unsupported-option",
    harness: h.name,
    option: "resumeLast",
    supported: by.map((e) => `${e.harness} ${e.spelling}`),
    supportedBy: by,
    hint: hintFor(h.name, "resumeLast"),
  });
};

/** The resume-last argv: most-recent resolution stays inside the harness,
 * hcn only renders the native grammar (RFC-06). A `--continue` harness
 * (flag-style resume) gets the launch grammar plus the flag, with the fork
 * flag when the descriptor holds one (claude only, read from the single
 * `contextInspection.forkFlag` - no harness-name branch). The positional
 * resume harness (codex) gets the `exec resume` grammar with `--last` in
 * the id slot. Phase is always resume: no defaults profile runs and
 * `resumeRender` refusals apply. */
const resumeLastArgv = (
  h: HarnessDescriptor,
  opts: SpawnArgvOptions,
  nativeSettingsArgs: readonly string[],
): string[] => {
  const resumeLast = assertResumeLastRenderable(h);
  assertAccessExclusivity(h, opts);
  if (h.sdk != null) {
    // assertResumeLastRenderable above already refuses for a parse-only
    // descriptor; this arm exists so an SDK backend that ever re-enables
    // headless resume-last still never falls through to the CLI grammar.
    return sdkWorkerArgv(h.sdk, h, opts, "resume");
  }
  const tail = renderTurnArgv(h, opts, "resume", nativeSettingsArgs);
  if (h.resume.style === "positional") {
    return [
      h.bin,
      ...h.launch.subcommands,
      h.resume.flag,
      resumeLast.flag,
      ...h.resume.extraFlags,
      ...tail,
    ];
  }
  const resumePrefix =
    resumeLast.flagPlacement === "before-extra-flags"
      ? [resumeLast.flag, ...h.resume.extraFlags]
      : [...h.resume.extraFlags, resumeLast.flag];
  return [
    h.bin,
    ...h.launch.subcommands,
    ...resumePrefix,
    ...(h.contextInspection?.forkFlag !== undefined ? [h.contextInspection.forkFlag] : []),
    ...tail,
  ];
};

/** The argv a turn spawns: launch or resume per `resume`, then the
 * passthrough tail at the descriptor's placement (ADR 0003). The bare
 * `--` is hcn's own command-line split, never a harness token: every
 * probed harness parses trailing native flags once the separator is gone,
 * so it is not rendered. One owner, so the CLI's preview and the runner's
 * spawn agree by construction (RFC-02 change 10). */
export const buildSpawnArgv = (h: HarnessDescriptor, opts: SpawnArgvOptions): string[] => {
  assertIsolationCombination(h, opts);
  assertSettingSourcesCombination(h, opts);
  const placement = h.launch.passthrough ?? "after-argv";
  const tail = opts.passthrough ?? [];
  // A harness that declares prompt-joins passthrough takes a variadic
  // positional prompt no placement parses into, so every post-`--` token
  // would join the prompt as text and succeed with exit 0. Refuse before
  // spawn, on launch and resume alike; the offending tokens ride detail.
  if (placement === "prompt-joins" && tail.length > 0) {
    throw new ArgvRefusalError({
      issue: "unsupported-passthrough",
      harness: h.name,
      supported: [],
      hint: `remove the tokens after \`--\` and re-run on ${h.name}`,
      detail: tail.join(" "),
      bin: h.bin,
    });
  }
  // Issue #440: an SDK-backed harness spawns the worker, which takes no
  // native CLI flags - a passthrough tail would be silently dropped, so
  // it refuses instead. Options the SDK cannot express refuse the same
  // way (sdkWorkerArgv re-runs every descriptor refusal).
  if (h.sdk != null && tail.length > 0) {
    throw new ArgvRefusalError({
      issue: "unsupported-passthrough",
      harness: h.name,
      supported: ["no passthrough tail: the cursor SDK worker takes no native CLI flags"],
      hint: `remove the tokens after \`--\` and re-run on ${h.name}`,
      detail: tail.join(" "),
      bin: h.bin,
    });
  }
  // Most-recent and a named id are two answers to one question: both at
  // once refuses here as well as in the widened `resumeIdOf` check.
  if (opts.resume !== undefined && opts.resumeLast === true) {
    throw new ArgvRefusalError({
      issue: "mutually-exclusive-options",
      harness: h.name,
      supported: [
        "--resume or --resume-last, not both (most-recent and a named id are two answers to one question)",
      ],
      detail: "both --resume and --resume-last given",
    });
  }
  const nativeSettingsArgs = renderVerifiedNativeSettings(h, opts);
  const base =
    opts.resumeLast === true
      ? resumeLastArgv(h, opts, nativeSettingsArgs)
      : opts.resume === undefined
        ? buildLaunchArgv(h, opts)
        : resumeArgv(h, { ...opts, sessionId: opts.resume }, nativeSettingsArgs);
  return placement === "after-argv" && tail.length > 0 ? [...base, ...tail] : base;
};

/** Explicit permissions for one native session process. Callers repeat
 * them on resume; the tools discovery facet is supported here. */
export interface SessionPermissionOptions {
  readonly tools?: readonly string[];
  readonly excludeTools?: readonly string[];
  readonly autonomy?: boolean;
  readonly access?: AccessValue;
  /** The merged toolMap (native plus tier), the one shape past option
   * resolution - the same shape a turn carries. */
  readonly toolMap?: ToolMap;
  /** Discovery facets at session spawn. `tools` is a permission dimension
   * (gated by sessionMode.permissions); the others ride the spawn
   * configuration (gated by sessionMode.turnOptions). */
  readonly discovery?: DiscoveryOptions;
}

export interface SessionOptions extends SessionPermissionOptions {
  readonly sessionId: string;
  readonly model?: string;
  /** Effort level, validated against the ladder that applies to the pick
   * (the model's own ladder where the harness constrains per model, else
   * the harness-wide one) - the same validation a one-shot turn applies.
   * No profile entry: a session without --effort runs at the harness's
   * own default effort, never a pinned one. */
  readonly effort?: string;
  /** Provider selector (pi). A harness with no provider selector refuses,
   * the same way a one-shot turn does. */
  readonly provider?: string;
  /** Named-agent selection (map #288): rendered at session spawn exactly
   * as a one-shot launch renders it. A harness with no spec refuses. */
  readonly agent?: string;
  readonly contextWindow?: number;
  /** True when this argv should resume an existing conversation, false for a
   * fresh session. Controls which descriptor flag is rendered: resumeFlag
   * vs idFlag. Only consumers that alias --resume/--session-id set this. */
  readonly isResume?: boolean;
  /** Caller-directed skills allowlist (issue #332), resolved by the CLI
   * against the registry root before it gets here. Rendered by the same
   * renderSkillsSelection a one-shot launch uses, so the spelling and the
   * refusal (a null-skills harness refuses) stay identical across run and
   * session. A spawn property, not a turn option: the flags ride the one
   * session spawn, so the allowlist holds for the whole session across
   * every turn - and on resume too, where the resumed process is re-spawned
   * with the same narrowing. */
  readonly skills?: SkillsSelection;
  /** Issue #454: arm the harness's native permission channel so the
   * session host answers its requests. Refused on a harness whose
   * descriptor declares no channel. */
  readonly nativeApprovals?: boolean;
  /** Issue #457 / #521: which settings scopes the session child loads
   * (claude's --setting-sources argv; cursor's SDK open line), validated
   * against the descriptor's fact. The descriptor's defaults apply when
   * omitted. */
  readonly settingSources?: readonly string[];
  /** The run spawn configuration rides the session spawn: replaces
   * (systemPrompt) or appends to (appendSystemPrompt) the built-in
   * prompt, rendered and validated by the one owner a one-shot launch
   * uses. Only a harness whose sessionMode.turnOptions is "run" accepts
   * them; a harness without the fact refuses before spawn. A spawn
   * property: it holds for the whole session. */
  readonly systemPrompt?: string;
  readonly appendSystemPrompt?: string;
  /** Native passthrough tail (ADR 0003): verbatim tokens after hcn's bare
   * `--`, appended to the session argv. Only a harness whose
   * sessionMode.passthrough declares the placement accepts them; a
   * harness without the fact refuses before spawn, never drops the tail. */
  readonly passthrough?: readonly string[];
  /** Issue #577: the persistent-memory decision, rendered onto the session
   * spawn argv through the one owner a one-shot launch uses. Only argv
   * tokens render here; an env rendering rides the spawn env overlay
   * (buildTurnEnv). Undefined, or a harness with no memory spec, renders
   * nothing: the CLI reports that divergence. A harness whose memory
   * renders argv tokens but whose session grammar does not declare
   * sessionMode.memory refuses before spawn. */
  readonly memory?: boolean;
  /** A closed text-only session: the descriptor's verified closed launch
   * with the catalog copy the CLI prepared. Refuses on a harness with no
   * closed launch, with memory on, with a native tail, and with any
   * permission, skills or approvals option, which the closed launch
   * already decides. */
  readonly closed?: Pick<ClosedSessionPaths, "catalog">;
}

/** The options a closed launch decides itself; naming one beside it refuses. */
const CLOSED_EXCLUSIVE: ReadonlyArray<{
  readonly present: (opts: Partial<SessionOptions>) => boolean;
  readonly flag: string;
}> = [
  { present: (o) => o.memory === true, flag: "--memory" },
  { present: (o) => (o.passthrough ?? []).length > 0, flag: "a native tail after --" },
  { present: (o) => o.tools !== undefined, flag: "--tools" },
  { present: (o) => o.excludeTools !== undefined, flag: "--exclude-tools" },
  { present: (o) => o.access !== undefined, flag: "--access" },
  { present: (o) => o.autonomy !== undefined, flag: "--autonomy" },
  { present: (o) => o.discovery !== undefined, flag: "a discovery facet" },
  { present: (o) => o.skills !== undefined, flag: "--skills" },
  { present: (o) => o.nativeApprovals === true, flag: "--native-approvals" },
];

/** Refuses an option a closed launch decides itself. The launch and the
 * preview run it first for a native tail and --native-approvals, so each
 * names --closed before that option is validated, and the launch runs it
 * again while building the argv. */
export const assertNothingBesideClosed = (
  h: HarnessDescriptor,
  opts: Partial<SessionOptions>,
): void => {
  const conflict = CLOSED_EXCLUSIVE.find((c) => c.present(opts));
  if (conflict === undefined) return;
  throw new ArgvRefusalError({
    issue: "mutually-exclusive-options",
    harness: h.name,
    option: "closed",
    supported: ["--closed alone, or the option without --closed"],
    detail: `--closed decides ${conflict.flag} itself`,
  });
};

const renderSessionClosed = (h: HarnessDescriptor, opts: SessionOptions): string[] => {
  if (opts.closed === undefined) return [];
  assertNothingBesideClosed(h, opts);
  return renderClosedSession(h, opts.closed);
};

/** Issue #577: the memory decision's argv share on a session spawn. */
/** Issue #577: the memory switch governs threads a session starts. On a
 * harness whose resumed thread replays the context it started with, a
 * resume reports that instead of claiming the switch; else undefined. */
export const sessionResumeMemoryNote = (
  h: HarnessDescriptor,
  memory: boolean,
  isResume: boolean,
): string | undefined =>
  isResume && h.sessionMode?.memoryOnResume === "thread-start"
    ? `memory = ${memory} applies to threads ${h.name} starts; a resumed ${h.name} thread keeps the memory context it recorded when it started`
    : undefined;

const renderSessionMemory = (
  h: HarnessDescriptor,
  memory: boolean | undefined,
): { readonly tokens: readonly string[]; readonly settings: readonly JsonSettingsFragment[] } => {
  if (memory === undefined || h.turnOptions.memory === undefined) {
    return { tokens: [], settings: [] };
  }
  const rendered = renderTurnOptions(h, { prompt: "", memory }, "resume");
  if (rendered.tokens.length === 0 && rendered.settings.length === 0) {
    return { tokens: [], settings: [] };
  }
  if (h.sessionMode?.memory !== "run") {
    throw new ArgvRefusalError({
      issue: "unsupported-option",
      harness: h.name,
      option: "memory",
      supported: Object.values(defaultDescriptors())
        .filter((d) => d.sessionMode?.memory === "run")
        .map((d) => d.name),
      detail: "the session grammar declares no memory rendering",
    });
  }
  return { tokens: rendered.tokens, settings: rendered.settings };
};

/** Select the first explicit dimension for an unsupported-session refusal. */
const SESSION_PERMISSION_DIMENSIONS: ReadonlyArray<{
  readonly present: (opts: SessionPermissionOptions) => boolean;
  readonly option: PermissionOption;
}> = [
  { present: (o) => o.tools !== undefined, option: "tools" },
  { present: (o) => o.excludeTools !== undefined, option: "excludeTools" },
  { present: (o) => o.discovery?.tools !== undefined, option: "discovery.tools" },
  { present: (o) => o.autonomy !== undefined, option: "autonomy" },
  { present: (o) => o.access !== undefined, option: "access" },
];

/** One permission option a session names: a tool list, the tools discovery
 * facet, autonomy or access. */
type PermissionOption = "tools" | "excludeTools" | "discovery.tools" | "autonomy" | "access";

/** Whether a harness's session grammar takes one permission option: the
 * session carries the permission dimension, and the descriptor renders
 * that specific option - the same per-option rule the spawn-configuration
 * refusal applies (issue #580), so a refusal never routes the caller to a
 * harness that would refuse the same option on arrival. */
const sessionTakesPermissionOption = (h: HarnessDescriptor, option: PermissionOption): boolean => {
  if (h.sessionMode?.permissions !== "run") return false;
  switch (option) {
    case "tools":
    case "excludeTools":
      return h.tools.denySemantics !== "no-lists";
    case "discovery.tools": {
      const spec = h.turnOptions.discovery;
      return spec?.kind === "discovery" && spec.facets.tools !== undefined;
    }
    case "autonomy":
      return h.autonomy !== null;
    case "access":
      return h.turnOptions.access !== undefined;
  }
};

/** The same, for one permission option a session grammar accepts. */
const sessionPermissionOptionHarnesses = (option: PermissionOption): readonly string[] =>
  Object.values(defaultDescriptors())
    .filter(
      (d): d is HarnessDescriptor => d !== undefined && sessionTakesPermissionOption(d, option),
    )
    .map((d) => d.name);

/** One spawn configuration option a session names: a prompt, or one
 * discovery facet. */
type SpawnSelection =
  | { readonly option: "systemPrompt" | "appendSystemPrompt" }
  | { readonly option: "discovery"; readonly facet: DiscoveryFacet };

/** Whether a harness's session grammar takes one spawn configuration
 * option: the run grammar rides the session, and the harness declares that
 * option (or that discovery facet) at all. */
const sessionTakesSpawnOption = (h: HarnessDescriptor, selection: SpawnSelection): boolean => {
  if (h.sessionMode?.turnOptions !== "run") return false;
  if (selection.option !== "discovery") return h.turnOptions[selection.option] !== undefined;
  const spec = h.turnOptions.discovery;
  return spec?.kind === "discovery" && spec.facets[selection.facet] !== undefined;
};

/** The same, for one spawn configuration option a session grammar accepts. */
const sessionSpawnConfigHarnesses = (selection: SpawnSelection): readonly string[] =>
  Object.values(defaultDescriptors())
    .filter((d): d is HarnessDescriptor => d !== undefined && sessionTakesSpawnOption(d, selection))
    .map((d) => d.name);

/** The same, for a native passthrough tail on a session spawn. */
const sessionPassthroughHarnesses = (): readonly string[] =>
  Object.values(defaultDescriptors())
    .filter(
      (d): d is HarnessDescriptor => d !== undefined && d.sessionMode?.passthrough === "after-argv",
    )
    .map((d) => d.name);

/** The passthrough tail a session spawn accepts: verbatim tokens after
 * hcn's bare `--`, appended after the session flags exactly as the run
 * grammar appends them (ADR 0003). A harness whose session grammar does
 * not declare the placement - the SDK worker takes no native CLI flags at
 * all - refuses the whole tail before spawn, never drops it silently. */
const sessionPassthroughTail = (
  h: HarnessDescriptor,
  tail: readonly string[],
): readonly string[] => {
  if (tail.length === 0) return tail;
  if (h.sdk != null) {
    throw new ArgvRefusalError({
      issue: "unsupported-passthrough",
      harness: h.name,
      supported: ["no passthrough tail: the cursor SDK worker takes no native CLI flags"],
      hint: `remove the tokens after \`--\` and re-run on ${h.name}`,
      detail: tail.join(" "),
      bin: h.bin,
    });
  }
  if (h.sessionMode?.passthrough !== "after-argv") {
    const supported = sessionPassthroughHarnesses();
    throw new ArgvRefusalError({
      issue: "unsupported-passthrough",
      harness: h.name,
      supported: supported.map((name) => `hcn session ${name} -- <native args>`),
      hint:
        supported.length > 0
          ? `route the native flags to ${supported.join(" or ")} sessions, or remove the tokens after \`--\``
          : "remove the tokens after `--`",
      detail: tail.join(" "),
      bin: h.bin,
    });
  }
  const allowed = h.sessionMode.passthroughFlags;
  if (allowed) {
    const rejected = tail.find((token) => !allowed.includes(token));
    if (rejected !== undefined) {
      const flag = rejected.startsWith("-") ? rejected.split("=")[0] : "positional argument";
      throw new ArgvRefusalError({
        issue: "unsupported-passthrough",
        harness: h.name,
        supported: allowed,
        message: `${h.name} session refuses ${flag} after --. hcn sets the mode and session ID. Supported switches: ${allowed.join(", ")}`,
      });
    }
  }
  return tail;
};

/** Reuse run renderers in resume phase, which adds no launch defaults. */
const renderSessionPermissions = (
  h: HarnessDescriptor,
  opts: SessionPermissionOptions,
): { readonly tokens: readonly string[]; readonly settings: readonly JsonSettingsFragment[] } => {
  const dimension = SESSION_PERMISSION_DIMENSIONS.find((d) => d.present(opts));
  if (dimension === undefined) return { tokens: [], settings: [] };
  if (h.sessionMode?.permissions !== "run") {
    // Issue #580: the supported list follows the refused option, not the
    // permission dimension alone - a harness that takes permissions but
    // renders no such option would refuse the caller again on arrival.
    const supported = sessionPermissionOptionHarnesses(dimension.option);
    throw new ArgvRefusalError({
      issue: "unsupported-option",
      harness: h.name,
      option: dimension.option,
      supported,
      detail: "the session spawn carries no permission dimension",
      hint:
        supported.length > 0
          ? `route this permission work to ${supported.join(" or ")}, or drop the option`
          : "drop the option",
    });
  }
  assertAccessExclusivity(h, opts);
  const tokens: string[] = [];
  if (opts.autonomy === true) tokens.push(autonomyFlagOf(h));
  if (opts.tools !== undefined || opts.excludeTools !== undefined) {
    const rendered = renderToolSelection(h, {
      include: opts.tools,
      exclude: opts.excludeTools,
      toolMap: opts.toolMap,
    });
    tokens.push(...rendered.tokens);
  }
  const rendered = renderTurnOptions(
    h,
    {
      prompt: "",
      access: opts.access,
      autonomy: opts.autonomy,
      discovery: opts.discovery === undefined ? undefined : { tools: opts.discovery.tools },
      toolMap: opts.toolMap,
    },
    "resume",
  );
  return { tokens: [...tokens, ...rendered.tokens], settings: rendered.settings };
};

/** Reuse verified run renderings for the prompt pair and discovery facets.
 * Tool discovery has its own permission gate. */
const renderSessionSpawnConfig = (
  h: HarnessDescriptor,
  opts: Pick<SessionOptions, "systemPrompt" | "appendSystemPrompt" | "discovery">,
): { readonly tokens: readonly string[]; readonly settings: readonly JsonSettingsFragment[] } => {
  const facets = opts.discovery;
  const present = (facet: string): boolean =>
    facet !== "tools" &&
    facets !== undefined &&
    (facets as Record<string, boolean | undefined>)[facet] !== undefined;
  const spawnFacets =
    facets === undefined
      ? undefined
      : ({
          ...(facets.instructionFiles !== undefined
            ? { instructionFiles: facets.instructionFiles }
            : {}),
          ...(facets.extensions !== undefined ? { extensions: facets.extensions } : {}),
          ...(facets.skills !== undefined ? { skills: facets.skills } : {}),
        } as DiscoveryOptions);
  const selected: readonly SpawnSelection[] = [
    ...(opts.systemPrompt !== undefined ? [{ option: "systemPrompt" as const }] : []),
    ...(opts.appendSystemPrompt !== undefined ? [{ option: "appendSystemPrompt" as const }] : []),
    ...DISCOVERY_FACETS.filter(present).map((facet) => ({ option: "discovery" as const, facet })),
  ];
  if (selected.length === 0) return { tokens: [], settings: [] };
  const refused = selected.find((selection) => !sessionTakesSpawnOption(h, selection));
  if (refused !== undefined) {
    const supported = sessionSpawnConfigHarnesses(refused);
    throw new ArgvRefusalError({
      issue: "unsupported-option",
      harness: h.name,
      option: refused.option,
      ...(refused.option === "discovery" ? { facet: refused.facet } : {}),
      supported,
      detail:
        h.sessionMode?.turnOptions === "run"
          ? "the session takes the run spawn configuration, but this harness declares no rendering for this option"
          : "the session grammar is not the run grammar; the spawn configuration a one-shot turn takes refuses here",
      hint:
        supported.length > 0
          ? `route the spawn configuration to ${supported.join(" or ")} sessions, or drop the option`
          : "drop the option",
    });
  }
  const rendered = renderTurnOptions(
    h,
    {
      prompt: "",
      ...(opts.systemPrompt !== undefined ? { systemPrompt: opts.systemPrompt } : {}),
      ...(opts.appendSystemPrompt !== undefined
        ? { appendSystemPrompt: opts.appendSystemPrompt }
        : {}),
      ...(spawnFacets === undefined || Object.keys(spawnFacets).length === 0
        ? {}
        : { discovery: spawnFacets }),
    },
    "resume",
  );
  return { tokens: rendered.tokens, settings: rendered.settings };
};

/** Issue #440: an SDK-backed harness resumes only its own conversation ids
 * (agent-<uuid>). A bare UUID names a CLI-chat session in another store, so
 * it refuses rather than reaching Agent.resume. One constructor serves the
 * run argv, the session argv and the session launch, so every surface gives
 * the same refusal (issue #609). */
export const sdkResumeIdRefusal = (h: HarnessDescriptor, sessionId: string): ArgvRefusalError =>
  new ArgvRefusalError({
    issue: "invalid-option-value",
    harness: h.name,
    supported: [`an SDK conversation id matching ${String(h.sdk?.resumeIdShape)}`],
    detail: `${h.name} session ${sessionId} is not an SDK conversation id; bare UUIDs name CLI-chat sessions, and the SDK store cannot resume them`,
  });

export const buildSessionArgv = (
  h: HarnessDescriptor,
  opts: SessionOptions & {
    /** Check support at launch priority without resolving or rendering names. */
    readonly previewSkillNames?: string;
  },
): string[] => {
  if (!h.sessionMode) {
    const supported = Object.values(defaultDescriptors())
      .filter((d): d is HarnessDescriptor => d !== undefined && d.sessionMode !== null)
      .map((d) => d.name);
    throw new ArgvRefusalError({
      issue: "no-session-mode",
      harness: h.name,
      supported,
    });
  }
  refuseUnusableSessionId(h, opts.sessionId);
  // The closed launch refuses first: a harness without one, or an option
  // it decides itself, never reaches a partial render.
  const closedTokens = renderSessionClosed(h, opts);
  // Issue #457 / #521: the setting-source selection validates here too, so
  // a refused value never reaches the session grammar. On the SDK session
  // grammar below the valid selection does not render argv - the worker's
  // open line carries it (encodeCursorSdkIdentityProbe -> open-session).
  if (opts.settingSources !== undefined) validateSettingSources(h, opts.settingSources);
  // The same combination guard the run lane applies (issue #457): an
  // explicit selection and the extensions-off facet select the same native
  // flag's value on claude, so the pair refuses rather than emitting the
  // flag twice with two meanings - on a session exactly as on a turn.
  assertSettingSourcesCombination(h, opts);
  // The passthrough tail refuses here, before any render, on every
  // harness whose session grammar does not declare the placement (the
  // SDK worker included) - the same pre-spawn boundary the run lane's
  // buildSpawnArgv holds for a prompt-joins or an SDK harness.
  const tail = sessionPassthroughTail(h, opts.passthrough ?? []);
  // Review of #440: the SHARED session refusals run before the SDK
  // dispatch, exactly like the setting-source validation above. An
  // SDK-backed session cannot express these dimensions either - the
  // worker's open line carries model, effort, resume, the run-lane
  // access mapping and the setting-source selection only - so a
  // permission option (access, tools,
  // excludeTools, autonomy, discovery.tools), a skills selection on a
  // null-skills harness, or a native-approvals request with no declared
  // channel refuses here, before any spawn, with the same error shape a
  // harness with no such dimension refuses with. The renders still feed
  // the native assembly below; the SDK branch discards the tokens. The
  // run spawn configuration (system prompt, discovery facets) refuses
  // here too: only a session grammar that IS the run grammar accepts it.
  const permissions = renderSessionPermissions(h, opts);
  const spawnConfig = renderSessionSpawnConfig(h, opts);
  const memoryParts = renderSessionMemory(h, opts.memory);
  if (opts.previewSkillNames?.split(",").some((name) => name.trim())) requireSkillsSupport(h);
  const skillParts = opts.skills === undefined ? undefined : renderSkillsSelection(h, opts.skills);
  // Read lazily: a malformed descriptor whose sessionMode lacks controls
  // must still reach the session-input contract refusal, not crash here
  // (the boundary-review pin in session-hardening).
  const approvalsChannel =
    opts.nativeApprovals === true ? h.sessionMode.controls.approvals : undefined;
  if (
    opts.nativeApprovals === true &&
    (approvalsChannel === null || approvalsChannel === undefined)
  ) {
    const supported = Object.values(defaultDescriptors())
      .filter((d): d is HarnessDescriptor => d.sessionMode?.controls.approvals != null)
      .map((d) => d.name);
    throw new ArgvRefusalError({
      issue: "unsupported-option",
      harness: h.name,
      option: "nativeApprovals",
      supported,
      detail: "this harness declares no session permission channel",
    });
  }
  // Issue #440: an SDK-backed session spawns the worker too - the same
  // backend drives hcn run and hcn session. No id or resume flag renders:
  // the caller-side handle stays local, resume rides the open line, and
  // the SDK mints the real agent id.
  if (h.sdk != null) {
    if (opts.isResume === true && !h.sdk.resumeIdShape.test(opts.sessionId)) {
      throw sdkResumeIdRefusal(h, opts.sessionId);
    }
    if (opts.model !== undefined) {
      const validated = validateModel(h, opts.model);
      if (!validated.ok) {
        throw new ArgvRefusalError({
          issue: "unknown-model",
          harness: h.name,
          supported: [
            ...h.vocabulary.models,
            ...Object.keys(h.vocabulary.aliases),
            ...(h.vocabulary.effortSlugs !== undefined
              ? Object.keys(h.vocabulary.effortSlugs)
              : []),
          ],
          detail: opts.model,
        });
      }
    }
    // Every other dimension a session can name still validates through
    // the shared render (its refusals fire); the tokens are discarded.
    renderTurnOptions(
      h,
      {
        ...(opts.effort !== undefined ? { effort: opts.effort } : {}),
        ...(opts.provider !== undefined ? { provider: opts.provider } : {}),
        ...(opts.agent !== undefined ? { agent: opts.agent } : {}),
        ...(opts.contextWindow !== undefined ? { contextWindow: opts.contextWindow } : {}),
        ...(opts.model !== undefined ? { model: opts.model } : {}),
      } as TurnOptions,
      "resume",
    );
    return [h.sdk.workerMarker];
  }
  // The permission render above already refused what this harness cannot
  // express; here its tokens ride the native invocation.
  const flag = opts.isResume ? h.sessionMode.resumeFlag : h.sessionMode.idFlag;
  const argv = [
    h.bin,
    ...h.sessionMode.flags,
    // Issue #457: the setting-source selection rides the session spawn in
    // place of the descriptor's default (claude: project), so the default
    // argv is unchanged and an explicit selection replaces it wholesale.
    ...settingSourcesTokens(h, opts.settingSources),
    ...(flag !== null ? [flag, opts.sessionId] : []),
  ];
  const settings: JsonSettingsFragment[] = [];
  if (opts.model !== undefined) {
    const validated = validateModel(h, opts.model);
    if (!validated.ok) {
      const supported = [...h.vocabulary.models, ...Object.keys(h.vocabulary.aliases)];
      throw new ArgvRefusalError({
        issue: "unknown-model",
        harness: h.name,
        supported: supported.length ? supported : ["no curated models"],
        detail: opts.model,
      });
    }
    // A session whose harness has no --model session flag renders the
    // model through the descriptor's session modelRender instead (codex
    // app-server: -c model=...). Same tokensFor rule the turn options
    // use, so the config-kv quoting stays identical.
    const modelRender = h.sessionMode.modelRender;
    if (modelRender !== undefined) {
      const parts = renderArgvParts(modelRender, validated.id);
      argv.push(...parts.tokens);
      settings.push(...parts.settings);
    } else argv.push(h.vocabulary.modelFlag, validated.id);
  }
  if (
    opts.agent !== undefined ||
    opts.provider !== undefined ||
    opts.effort !== undefined ||
    opts.contextWindow !== undefined
  ) {
    // All dimensions render through the same code path a launch argv uses,
    // so the flag spelling and the refusal (with supportedBy) stay
    // identical. The phase is RESUME, not launch, for two reasons. First,
    // a session argv must be accepted by the harness's session grammar,
    // which is the constrained one: codex app-server rejects --sandbox
    // outright (verified 0.159.2: "unexpected argument"). Second, the
    // enum profile defaults (codex sandbox workspace-write) are pinned to
    // the launch phase, and sessions pin no profile defaults - a codex
    // session emits no sandbox flag and codex's own default applies, the
    // same way no profile effort is pinned onto sessions. For every other
    // session-eligible spec the resume phase resolves to the same tokens.
    // The model rides along INERT for rendering - it is not a turnOptions
    // key - but effort validation reads it, so a per-model effort ladder
    // (effortsByModel) constrains the session spawn exactly as it
    // constrains a one-shot turn.
    const rendered = renderTurnOptions(
      h,
      {
        ...(opts.effort !== undefined ? { effort: opts.effort } : {}),
        ...(opts.provider !== undefined ? { provider: opts.provider } : {}),
        ...(opts.agent !== undefined ? { agent: opts.agent } : {}),
        ...(opts.contextWindow !== undefined ? { contextWindow: opts.contextWindow } : {}),
        ...(opts.model !== undefined ? { model: opts.model } : {}),
      } as TurnOptions,
      "resume",
    );
    argv.push(...rendered.tokens);
    settings.push(...rendered.settings);
  }
  // issue #443: the rendered permission dimensions ride the session
  // spawn, beside the other spawn properties.
  argv.push(...permissions.tokens);
  settings.push(...permissions.settings);
  // Issue #577: memory off rides the session spawn on preview, launch and
  // resume alike, through the same render a one-shot launch uses.
  argv.push(...memoryParts.tokens);
  settings.push(...memoryParts.settings);
  argv.push(...closedTokens);
  // issue #332: the skills allowlist renders through the one owner a
  // launch argv uses (renderSkillsSelection, run above so an SDK session
  // refuses through it too) - a null-skills harness refuses before spawn
  // with the same unsupported-option shape hcn run refuses with. pi
  // renders its discovery facet off plus one --skill per pick; claude and
  // codex render the complement-off overrides.
  if (skillParts !== undefined) {
    argv.push(...skillParts.tokens);
    settings.push(...skillParts.settings);
  }
  // The run spawn configuration (system prompt, discovery facets) rides
  // the session spawn beside the other spawn properties, through the one
  // render owner a one-shot launch uses; renderSessionSpawnConfig already
  // refused every harness whose session grammar cannot carry it.
  argv.push(...spawnConfig.tokens);
  settings.push(...spawnConfig.settings);
  // Issue #454: the native permission channel rides the session spawn; a
  // harness with no declared channel cannot open one, so the flag refused
  // above - the same pre-spawn boundary every other session dimension
  // refuses at.
  if (opts.nativeApprovals === true && approvalsChannel != null) {
    argv.push(...approvalsChannel.spawnFlags);
  }
  argv.push(...renderInlineSettings(settings));
  // The native tail the run grammar accepts, appended after every session
  // flag (ADR 0003): wrong-harness flags there fail in the harness itself
  // and surface as native errors, never as hcn refusals.
  const assembled = dropRepeatedSettingPair(h, argv);
  return tail.length > 0 ? [...assembled, ...tail] : assembled;
};

/** The one argv-level redundancy a session can assemble: claude's
 * extensions facet pins `--setting-sources project`, the exact pair the
 * session's curated default already rendered early in the argv (the
 * combination guard above already refused an explicit selection against
 * the facet, so the only repeat carries the same value). Emit the pair
 * once; the passthrough tail is appended after this and never touched,
 * because it rides verbatim (ADR 0003). */
const dropRepeatedSettingPair = (h: HarnessDescriptor, argv: readonly string[]): string[] => {
  const flag = h.settingSources?.kind === "argv-flag" ? h.settingSources.flag : undefined;
  if (flag === undefined) return [...argv];
  const first = argv.indexOf(flag);
  if (first === -1) return [...argv];
  const value = argv[first + 1];
  if (value === undefined) return [...argv];
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (i !== first && token === flag && argv[i + 1] === value) {
      i++;
      continue;
    }
    if (token !== undefined) out.push(token);
  }
  return out;
};

/** Canonicalize an argv into a last-wins flag map: `--flag=value` splits,
 * `--flag value` consumes the following non-flag token as its value, a flag
 * followed by another flag is boolean. Positional tokens are skipped, so a
 * value can never satisfy a boolean pin member. Aliases map onto canonical
 * spellings. Known limitation: a crafted argv giving a pin member as the
 * value of an unknown variadic flag can still false-positive - full CLI
 * grammar is unknowable from outside. */
const flagMapOf = (h: HarnessDescriptor, argv: readonly string[]): Map<string, string | true> => {
  const map = new Map<string, string | true>();
  // Stryker disable next-line UpdateOperator: decrementing cannot terminate this bounded scan.
  for (let i = 1; i < argv.length; i++) {
    const token = argv[i];
    if (token === undefined || !token.startsWith("-")) continue;
    const eq = token.indexOf("=");
    if (eq !== -1) {
      const name = token.slice(0, eq);
      map.set(h.output.flagAliases[name] ?? name, token.slice(eq + 1));
      continue;
    }
    const name = h.output.flagAliases[token] ?? token;
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("-")) {
      map.set(name, next);
      // Stryker disable next-line UpdateOperator: decrementing cancels the loop increment.
      i++;
    } else {
      map.set(name, true);
    }
  }
  return map;
};

const pinSatisfied = (
  pin: readonly string[],
  flags: ReadonlyMap<string, string | true>,
): boolean => {
  // Stryker disable next-line UpdateOperator: decrementing cannot terminate this bounded scan.
  for (let i = 0; i < pin.length; i++) {
    const member = pin[i];
    if (member === undefined || !member.startsWith("-")) continue;
    const expected = pin[i + 1];
    const actual = flags.get(member);
    if (actual === undefined) return false;
    if (expected !== undefined && !expected.startsWith("-") && actual !== expected) {
      return false;
    }
  }
  return true;
};

/** The granularity an invocation will actually emit: pins are checked in
 * order, first fully-satisfied pin wins (every member present with its
 * pinned value, last occurrence winning like the CLIs themselves); an argv
 * satisfying no pin gets the floor. */
export const streamingGranularityOf = (
  h: HarnessDescriptor,
  argv: readonly string[],
): StreamingGranularity => {
  if (h.output.pins.length === 0) return h.output.floor;
  const flags = flagMapOf(h, argv);
  for (const pin of h.output.pins) {
    if (pinSatisfied(pin.flags, flags)) return pin.granularity;
  }
  return h.output.floor;
};
