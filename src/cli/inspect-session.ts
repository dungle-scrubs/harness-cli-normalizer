import { redactArgv } from "../execution/stream-turn.js";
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
  closedCatalogOverrides,
  closedSessionEnv,
} from "../interpretation/closed-session.js";
import {
  ArgvRefusalError,
  type RefusalIssue,
  type RefusalOption,
} from "../interpretation/refusal.js";
import { resolveSessionMemory } from "../interpretation/resolve-options.js";
import { mergeToolMaps } from "../interpretation/tool-vocabulary.js";
import type { DiscoveryFacet, HarnessDescriptor } from "../knowledge/descriptor.js";
import {
  finiteMaxSteps,
  memoryFlagOf,
  parseCommonFlags,
  parseSessionControls,
  parseSessionSpawnOptions,
  parseSettingSourcesValue,
  parseTimeoutSeconds,
  resumeIdOf,
  splitPassthrough,
} from "./args.js";
import { closedSessionPaths } from "./closed-session.js";
import { ConfigError, loadProjectConfig, loadUserConfig } from "./config.js";
import { resolveLaunchEnvironment } from "./launch-environment.js";
import { writeProvenance } from "./provenance.js";
import { configRefusal, refusalOf, refuse } from "./refuse.js";
import { runtimeCompatibility } from "./runtime-compatibility.js";

/** The id a session preview names when the caller names none: a stable,
 * well-formed UUID, so the previewed argv is the same on every run
 * instead of a fresh random id each time. */
const PREVIEW_SESSION_ID = "00000000-0000-4000-8000-000000000000";

const SESSION_PREVIEW_OPTIONS = new Set([
  "argv",
  "context-window",
  "cwd",
  "effort",
  "json",
  "memory",
  "no-memory",
  "mode",
  "model",
  "prompt",
  "provider",
  "resume",
  "runtime",
  // issue #443: --session-id names a FRESH session, --resume a resumed
  // one; both are previewable, and neither is required.
  "session-id",
  // issue #443: the permission dimensions a session spawn accepts, parsed
  // and rendered by the same owners a one-shot turn uses.
  "tools",
  "exclude-tools",
  "no-tools",
  "autonomy",
  "no-autonomy",
  "access",
  // issue #457: the setting-source selection a claude session accepts.
  "setting-sources",
  // A session spawn accepts --questions, but the mode only shapes hcn's
  // supervision and prompt wording, never the native argv; accepting it
  // lets a caller preview exactly the command line it launches.
  "questions",
  // A closed text-only session (codex): the preview renders the same
  // closed launch, catalog path and env the launch spawns with.
  "closed",
]);

// Options only the argv preview takes, each with the name a runtime
// inspection's refusal gives it, in the launch's vocabulary (issue #602).
// The whole-session wall clock belongs to hcn: every session launch arms it
// and adds no native flag, so every argv preview accepts it (issue #582); the
// runtime inspection reports a resume, which has no deadline. The ADR 0016
// launch options go to the launch's own argv builder, so a session that
// cannot express one refuses in the preview exactly as its launch does.
const ARGV_ONLY_OPTIONS: Readonly<
  Record<string, { readonly option: RefusalOption; readonly facet?: DiscoveryFacet }>
> = {
  timeout: { option: "timeout" },
  "system-prompt": { option: "systemPrompt" },
  "append-system-prompt": { option: "appendSystemPrompt" },
  "no-skills": { option: "discovery", facet: "skills" },
  "no-extensions": { option: "discovery", facet: "extensions" },
  "no-instruction-files": { option: "discovery", facet: "instructionFiles" },
};

// Issue #607: every other option the session preview refuses names itself.
// Nine refuse at every session launch with invalid-option-value and the
// option's name (src/cli/session.ts), and the preview gives the same fields;
// the rest are options some launch takes but no preview renders, refused as
// unsupported-option with the name. A launch takes a registered or an empty
// --skills selection, so --skills is one of the rest (PR #611 review).
const PREVIEW_REFUSED_OPTIONS: Readonly<
  Record<string, { readonly issue: RefusalIssue; readonly option: RefusalOption }>
> = {
  sandbox: { issue: "invalid-option-value", option: "sandbox" },
  write: { issue: "invalid-option-value", option: "write" },
  "no-write": { issue: "invalid-option-value", option: "write" },
  shell: { issue: "invalid-option-value", option: "shell" },
  "no-shell": { issue: "invalid-option-value", option: "shell" },
  isolation: { issue: "invalid-option-value", option: "isolation" },
  "resume-last": { issue: "invalid-option-value", option: "resumeLast" },
  env: { issue: "invalid-option-value", option: "env" },
  "native-settings-fingerprint": {
    issue: "invalid-option-value",
    option: "nativeSettingsFingerprint",
  },
  skills: { issue: "unsupported-option", option: "skills" },
  agent: { issue: "unsupported-option", option: "agent" },
  "native-approvals": { issue: "unsupported-option", option: "nativeApprovals" },
  "max-steps": { issue: "unsupported-option", option: "maxSteps" },
  extension: { issue: "unsupported-option", option: "extensions" },
  stall: { issue: "unsupported-option", option: "stall" },
  "prompt-file": { issue: "unsupported-option", option: "promptFile" },
};

/** The order a session launch checks the options it refuses on every harness
 * (src/cli/session.ts), so that with several refused options the preview names
 * the one the launch names. --native-approvals leads where the launch refuses
 * it: on a harness whose session declares no permission channel. An unsupported
 * named agent follows the shared checks in the session builder. Other refused
 * options follow in command-line order. */
const launchRefusalOrder = (harness: HarnessDescriptor): readonly string[] => [
  ...(harness.sessionMode?.controls.approvals == null ? ["native-approvals"] : []),
  "resume-last",
  "write",
  "no-write",
  "shell",
  "no-shell",
  "sandbox",
  "env",
  "native-settings-fingerprint",
  "isolation",
];

/** A session preview's stderr diagnostics are one line each. A line break
 * inside a value (a system prompt, a path) prints as `\n` or `\r`, so no
 * value starts a line a caller reads as another diagnostic, such as a second
 * `catalog:` line. The argv on stdout keeps every value verbatim. */
const oneLine = (text: string): string => text.replaceAll("\n", "\\n").replaceAll("\r", "\\r");

/** Session startup has no prompt and uses no launch-only defaults. */
export async function inspectSessionRuntime(
  harness: HarnessDescriptor,
  args: string[],
  /** The caller's parsed --json flag: a prompt whose text is "--json" is
   * not a request for JSON output. */
  wantJson: boolean,
): Promise<boolean> {
  let parsed: ReturnType<typeof parseCommonFlags>;
  try {
    // --native-approvals parses here only so a closed preview can name
    // --closed when refusing it; every preview refuses it below.
    parsed = parseCommonFlags(args, {
      nativeSettingsFingerprint: true,
      closed: true,
      nativeApprovals: true,
    });
  } catch (error) {
    refuse(
      {
        issue: "invalid-option-value",
        message: error instanceof Error ? error.message : String(error),
      },
      wantJson,
    );
    return true;
  }
  const values = parsed.values as Record<string, unknown>;
  if (values.mode !== "headless-session") return false;
  // The runtime inspection reports what the INSTALLED harness accepts;
  // the argv preview reports the argv hcn would spawn. Both build the
  // session argv, so the preview and the spawn agree by construction.
  const wantRuntime = values.runtime === true;
  const wantArgv = values.argv === true;
  if (!wantRuntime && !wantArgv) return false;
  const { passthrough } = splitPassthrough(args);
  // The closed launch's own refusals come first, so each names --closed: it
  // decides the working directory and skills itself. inspect has already
  // refused --closed beside --runtime (issue #585).
  if (values.closed === true) {
    try {
      assertClosedFlagsAlone(harness, {
        cwd: values.cwd !== undefined,
        skills: values.skills !== undefined,
      });
      assertClosedFresh(harness, {
        resume: values.resume !== undefined,
        resumeLast: values["resume-last"] === true,
      });
      assertNothingBesideClosed(harness, {
        passthrough,
        ...(values["native-approvals"] === true ? { nativeApprovals: true } : {}),
      });
    } catch (error) {
      if (!(error instanceof ArgvRefusalError)) throw error;
      refuse(refusalOf(error), wantJson);
      return true;
    }
  }
  const unsupported = Object.keys(values).filter(
    (key) =>
      !SESSION_PREVIEW_OPTIONS.has(key) && !(!wantRuntime && Object.hasOwn(ARGV_ONLY_OPTIONS, key)),
  );
  // The argv preview hands a native tail to the launch's argv builder too;
  // the runtime inspection takes none.
  const tail = wantRuntime && passthrough.length > 0;
  const shared = launchRefusalOrder(harness).find((key) => unsupported.includes(key));
  // Plain Codex and Cursor sessions reject named agents in buildSessionArgv.
  // Let the launch builder check everything that precedes that refusal, even
  // for a runtime inspection without a resume id. No runtime probe is needed.
  const rejectedAgent =
    !values.closed &&
    !shared &&
    harness.sessionMode != null &&
    harness.turnOptions.agent === undefined &&
    typeof values.agent === "string"
      ? values.agent
      : undefined;
  if (rejectedAgent === undefined && (unsupported.length || parsed.positionals.length || tail)) {
    const first = shared ?? unsupported[0];
    let named =
      first === undefined
        ? undefined
        : Object.hasOwn(ARGV_ONLY_OPTIONS, first)
          ? { issue: "unsupported-option" as const, ...ARGV_ONLY_OPTIONS[first] }
          : Object.hasOwn(PREVIEW_REFUSED_OPTIONS, first)
            ? PREVIEW_REFUSED_OPTIONS[first]
            : undefined;
    // Value validation must not displace an earlier refusal or change closed previews.
    if (first === "max-steps" && !values.closed && finiteMaxSteps(values[first]) === undefined) {
      named = { issue: "invalid-option-value", option: "maxSteps" };
    }
    refuse(
      {
        issue:
          named?.issue ??
          (tail && first === undefined && parsed.positionals.length === 0
            ? "unsupported-passthrough"
            : "invalid-option-value"),
        ...named,
        message: `Unsupported persistent session preview options: ${unsupported.join(", ") || "positional or passthrough arguments"}`,
      },
      wantJson,
    );
    return true;
  }
  // Which session the preview names: --resume previews a resumed one,
  // --session-id a fresh one, neither the stable placeholder id. The
  // runtime inspection keeps its narrower rule - it reports a RESUME, so
  // it needs the id that names one.
  let sessionId = PREVIEW_SESSION_ID;
  let isResume = false;
  let resumeId: string | undefined;
  try {
    resumeId = resumeIdOf(values);
  } catch (error) {
    if (!(error instanceof ArgvRefusalError)) throw error;
    refuse(refusalOf(error), wantJson);
    return true;
  }
  if (wantRuntime && rejectedAgent === undefined) {
    const resume = values.resume;
    if (typeof resume !== "string" || !harness.resume.idShape.test(resume)) {
      refuse(
        {
          issue: "invalid-option-value",
          message: "Persistent session runtime inspection requires a valid --resume ID",
        },
        wantJson,
      );
      return true;
    }
    sessionId = resume;
    isResume = true;
  } else {
    if (resumeId !== undefined) {
      const flag = values.resume !== undefined ? "--resume" : "--session-id";
      if (!harness.resume.idShape.test(resumeId)) {
        refuse(
          {
            issue: "invalid-option-value",
            message: `${flag} ${JSON.stringify(resumeId.slice(0, 64))} is not a ${harness.name} session id`,
            supported: [`a session id matching ${String(harness.resume.idShape)}`],
          },
          wantJson,
        );
        return true;
      }
      sessionId = resumeId;
      isResume = values.resume !== undefined;
    }
  }
  const cwd = typeof values.cwd === "string" ? values.cwd : undefined;
  try {
    if (rejectedAgent !== undefined) parseSessionControls(values, harness.name);
    const spawn = parseSessionSpawnOptions(values, passthrough);
    // hcn enforces the deadline. Validate it without adding a native flag.
    if (rejectedAgent === undefined && values.timeout !== undefined)
      parseTimeoutSeconds(values.timeout);
    const settingSources = parseSettingSourcesValue(values["setting-sources"]);
    if (
      rejectedAgent !== undefined &&
      resumeId !== undefined &&
      harness.sdk != null &&
      !harness.sdk.resumeIdShape.test(resumeId)
    ) {
      throw sdkResumeIdRefusal(harness, resumeId);
    }
    // An unsupported agent cannot reach launch. Its static checks need
    // neither project discovery nor a configured tool map.
    const userConfig = rejectedAgent === undefined ? loadUserConfig()?.config : undefined;
    const projectConfig = rejectedAgent === undefined ? loadProjectConfig()?.config : undefined;
    const mergedToolMap = mergeToolMaps({
      user: userConfig?.toolMap,
      project: projectConfig?.toolMap,
    });
    const toolMap = Object.keys(mergedToolMap).length > 0 ? mergedToolMap : undefined;
    const resolved = resolveSessionMemory(
      memoryFlagOf(values),
      { project: projectConfig, user: userConfig },
      { closed: values.closed === true },
    );
    // The closed preview renders the launch's paths without producing the
    // catalog copy, after the same dedicated-home check the launch runs.
    const closed = values.closed === true ? closedSessionPaths(harness) : undefined;
    // Issue #577: the preview renders the memory decision onto the argv
    // exactly as the launch does (codex: --disable memories).
    const argv = buildSessionArgv(harness, {
      memory: resolved.memory,
      ...(closed !== undefined ? { closed: { catalog: closed.catalog } } : {}),
      sessionId,
      isResume,
      agent: rejectedAgent,
      previewSkillNames:
        rejectedAgent !== undefined && typeof values.skills === "string"
          ? values.skills
          : undefined,
      model: typeof values.model === "string" ? values.model : undefined,
      effort: typeof values.effort === "string" ? values.effort : undefined,
      provider: typeof values.provider === "string" ? values.provider : undefined,
      contextWindow:
        typeof values["context-window"] === "string" ? Number(values["context-window"]) : undefined,
      ...(settingSources === undefined ? {} : { settingSources }),
      ...spawn,
      ...(toolMap === undefined ? {} : { toolMap }),
    });
    // Only the profile default may fall back to native memory settings.
    const useNativeMemory = resolved.tier === "profile" && harness.turnOptions.memory === undefined;
    const turnEnv = {
      ...(useNativeMemory ? {} : buildTurnEnv(harness, { memory: resolved.memory }, "launch")),
      ...(closed !== undefined ? closedSessionEnv(harness, closed) : {}),
    };
    const launchEnv = resolveLaunchEnvironment(harness, userConfig, process.env);
    writeProvenance(harness.name, launchEnv.provenance, []);
    if (!useNativeMemory) {
      process.stderr.write(`provenance: memory = ${resolved.memory} (${resolved.tier})\n`);
    } else {
      process.stderr.write(
        `divergence: profile "memory" not expressible on ${harness.name}; harness default applies\n`,
      );
    }
    const resumeMemory = useNativeMemory
      ? undefined
      : sessionResumeMemoryNote(harness, resolved.memory, isResume);
    if (resumeMemory !== undefined) process.stderr.write(`divergence: ${resumeMemory}\n`);
    if (closed !== undefined) {
      process.stderr.write(`cwd: ${oneLine(closed.work)}\n`);
      process.stderr.write(`catalog: ${closedCatalogOverrides(harness)}\n`);
    }
    if (Object.keys(turnEnv).length > 0) {
      process.stderr.write(
        `env: ${oneLine(
          Object.entries(turnEnv)
            .map(([key, value]) => `${key}=${value}`)
            .join(" "),
        )}\n`,
      );
    }
    const redacted = redactArgv(argv);
    process.stderr.write(`argv: ${oneLine(redacted.join(" "))}\n`);
    if (wantRuntime) {
      process.stdout.write(
        `${JSON.stringify({ v: 1, argvKind: "redacted-preview", argv: redacted, ...(await runtimeCompatibility(harness, { cwd, env: { ...launchEnv.env, ...turnEnv } })) })}\n`,
      );
      return true;
    }
    // The plain preview is the argv array, like the turn preview: the
    // diagnostics go to stderr, stdout carries the argv alone.
    process.stdout.write(`${JSON.stringify(redacted)}\n`);
  } catch (error) {
    if (error instanceof ConfigError) {
      refuse(configRefusal(error), wantJson);
      return true;
    }
    if (!(error instanceof ArgvRefusalError)) throw error;
    refuse(refusalOf(error), wantJson);
  }
  return true;
}
