/**
 * The closed text-only session (`hcn session --closed`): pure renders over
 * the descriptor's `sessionMode.closed` fact. The CLI and the execution
 * layer own the impure part (running the catalog source, writing the
 * closed copy, creating the empty directories, reading the dedicated
 * home's entries) and hand the results here.
 */
import type { ClosedSessionMode, HarnessDescriptor, JsonObject } from "../knowledge/descriptor.js";
import { defaultDescriptors } from "../knowledge/overrides.js";
import { renderArgvParts } from "./inline-settings.js";
import { ArgvRefusalError } from "./refusal.js";
import { encodeJson, object, parseNativeJson, string } from "./transcript/json.js";

/** The absolute paths a closed launch uses, resolved by the CLI. */
export interface ClosedSessionPaths {
  /** The closed copy of the native model catalog. */
  readonly catalog: string;
  /** An empty directory hcn owns, the child's home. */
  readonly home: string;
  /** An empty directory hcn owns, the child's working directory. */
  readonly work: string;
  /** The caller's dedicated harness state directory, resolved. */
  readonly dedicatedHome: string;
  /** Where the dedicated home keeps its sessions, through the descriptor's
   * own store resolution (`store.rootEnv`). */
  readonly store: string;
}

const closedHarnesses = (): string[] =>
  Object.values(defaultDescriptors())
    .filter((d) => d.sessionMode?.closed !== undefined)
    .map((d) => d.name);

/** The descriptor's closed launch, or the refusal a harness without one gets. */
export const closedModeOf = (h: HarnessDescriptor): ClosedSessionMode => {
  const closed = h.sessionMode?.closed;
  if (closed === undefined) {
    throw new ArgvRefusalError({
      issue: "unsupported-option",
      harness: h.name,
      option: "closed",
      supported: closedHarnesses(),
      detail: "this harness declares no verified closed session launch",
    });
  }
  return closed;
};

const refuseCatalog = (h: HarnessDescriptor, detail: string): never => {
  throw new ArgvRefusalError({
    issue: "invalid-option-value",
    harness: h.name,
    option: "closed",
    supported: ["a native model catalog with a non-empty models list"],
    detail,
  });
};

/** The closed copy of the catalog the binary printed: every entry with the
 * descriptor's overrides applied, every other value the native one (numbers
 * keep their native text). A catalog hcn cannot read refuses; it never
 * launches with the native one. */
export const closeModelCatalog = (h: HarnessDescriptor, printed: string): string => {
  const { overrides } = closedModeOf(h).catalog;
  let parsed: ReturnType<typeof parseNativeJson>;
  try {
    parsed = parseNativeJson(printed);
  } catch {
    return refuseCatalog(h, "the catalog source printed no JSON");
  }
  const catalog = object(parsed);
  if (catalog === null) return refuseCatalog(h, "the catalog is not an object");
  const models = catalog.models;
  if (!Array.isArray(models) || models.length === 0) {
    return refuseCatalog(h, "the catalog has no models list");
  }
  const closed = models.map((model) => {
    const entry = object(model);
    if (entry === null) return refuseCatalog(h, "a catalog entry is not an object");
    return { ...entry, ...overrides };
  });
  return encodeJson({ ...catalog, models: closed });
};

/** The closed launch's argv share: the fixed switches, then the catalog. */
export const renderClosedSession = (
  h: HarnessDescriptor,
  paths: Pick<ClosedSessionPaths, "catalog">,
): string[] => {
  const closed = closedModeOf(h);
  return [...closed.flags, ...renderArgvParts(closed.catalog.render, paths.catalog).tokens];
};

/** The closed launch's spawn env: the empty home, and the dedicated state
 * directory named explicitly (the child would otherwise derive it from the
 * replaced home). */
export const closedSessionEnv = (
  h: HarnessDescriptor,
  paths: Pick<ClosedSessionPaths, "home" | "dedicatedHome">,
): Record<string, string> => {
  const closed = closedModeOf(h);
  return { [closed.homeEnv]: paths.home, [closed.dedicatedHome.env]: paths.dedicatedHome };
};

const trimSlashes = (path: string): string => path.replace(/\/+$/, "");

/** Whether `inner` is `outer` or lies under it (both resolved). */
const within = (inner: string, outer: string): boolean => {
  const a = trimSlashes(inner);
  const b = trimSlashes(outer);
  return a === b || a.startsWith(`${b}/`);
};

/** The dedicated-home rule, over facts the CLI read: the variable's value
 * and its resolved path, the default directory's resolved path, and which
 * forbidden entries exist. Refuses unless the harness will run in a
 * dedicated state directory that holds nothing it loads unconditionally. */
export const assertDedicatedHome = (
  h: HarnessDescriptor,
  facts: {
    readonly value: string | undefined;
    readonly resolved: string | undefined;
    readonly defaultResolved: string;
    readonly present: readonly string[];
    /** The resolved directory holding hcn's closed-session files. */
    readonly closedRoot: string;
    /** The dedicated home's resume store, resolved through links, when
     * it exists. */
    readonly storeResolved?: string;
  },
): void => {
  const { env, defaultDir, forbidden } = closedModeOf(h).dedicatedHome;
  const refuse = (detail: string): never => {
    throw new ArgvRefusalError({
      issue: "invalid-option-value",
      harness: h.name,
      option: "closed",
      supported: [
        `${env} naming a dedicated directory other than ~/${defaultDir}, holding none of ${forbidden.join(", ")}`,
      ],
      detail,
    });
  };
  if (facts.value === undefined || facts.value === "") {
    refuse(`${env} is not set; a closed session runs only in a dedicated ${env}`);
  }
  if (facts.resolved === undefined) refuse(`${env} does not name an existing directory`);
  if (trimSlashes(facts.resolved ?? "") === trimSlashes(facts.defaultResolved)) {
    refuse(`${env} is the default ~/${defaultDir}, which carries the operator's own configuration`);
  }
  const found = forbidden.filter((name) => facts.present.includes(name));
  if (found.length > 0) {
    refuse(`${env} holds ${found.join(", ")}, which load with no switch to exclude them`);
  }
  const resolved = facts.resolved ?? "";
  if (within(facts.closedRoot, resolved) || within(resolved, facts.closedRoot)) {
    refuse(
      `${env} and hcn's closed-session directory ${facts.closedRoot} overlap; hcn writes nothing into the dedicated home`,
    );
  }
  const store = facts.storeResolved;
  if (store !== undefined && within(store, facts.defaultResolved)) {
    refuse(
      `${env}'s session store ${store} lies in the default ~/${defaultDir}; a resume would reach the operator's own threads`,
    );
  }
};

/** What the CLI could read of a stored thread's record. */
export type ClosedThreadRecord =
  | { readonly kind: "read"; readonly text: string }
  | { readonly kind: "missing" }
  | { readonly kind: "too-large"; readonly maxBytes: number }
  | { readonly kind: "unreadable"; readonly error: string };

/** Why a stored thread's record does not show a closed thread, or undefined
 * when it does. Codex rollouts replay a thread's recorded tools, instructions
 * and context on resume, which no launch switch removes (verified live, codex
 * 0.177.3), so the record must show the closed launch positively: its first
 * record is this thread's start in the closed working directory; every
 * developer item it records is the thread's own base instructions (a closed
 * launch records nothing else, with or without a system prompt, while memory,
 * skills, permissions and tool context each arrive as further developer
 * items); it records no tools; it records at least one turn; and every turn
 * ran in the closed working directory with the closed approvals and sandbox.
 * Records are parsed one at a time, and the first that fails ends the check. */
const notClosedBecause = (
  text: string,
  facts: {
    readonly sessionId: string;
    readonly work: string;
    readonly approval: string | undefined;
    readonly sandbox: string | undefined;
  },
): string | undefined => {
  let at = 0;
  let instructions: string | undefined;
  let turns = 0;
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    at += 1;
    let record: ReturnType<typeof object>;
    try {
      record = object(parseNativeJson(line));
    } catch {
      return `record ${at} is not JSON`;
    }
    const type = string(record?.type);
    const payload = object(record?.payload);
    if (at === 1) {
      if (type !== "session_meta" || string(payload?.id) !== facts.sessionId)
        return "its first record is not this thread's start";
      const startedIn = string(payload?.cwd) ?? undefined;
      if (startedIn === undefined || trimSlashes(startedIn) !== trimSlashes(facts.work))
        return `it started in ${startedIn ?? "an unrecorded directory"}`;
      instructions = string(object(payload?.base_instructions)?.text) ?? undefined;
      continue;
    }
    if (type === "response_item" && string(payload?.type) === "additional_tools") {
      const tools = payload?.tools;
      if (!Array.isArray(tools) || tools.length > 0) return "it recorded tools";
    }
    if (
      type === "response_item" &&
      string(payload?.type) === "message" &&
      string(payload?.role) === "developer"
    ) {
      const content = payload?.content;
      const text = Array.isArray(content)
        ? content.map((part) => string(object(part)?.text) ?? "").join("")
        : undefined;
      if (instructions === undefined || text !== instructions)
        return "it recorded developer context beyond its own instructions";
    }
    if (type !== "turn_context") continue;
    turns += 1;
    const cwd = string(payload?.cwd) ?? undefined;
    const approval = string(payload?.approval_policy) ?? undefined;
    const sandbox = string(object(payload?.sandbox_policy)?.type) ?? undefined;
    if (
      cwd === undefined ||
      trimSlashes(cwd) !== trimSlashes(facts.work) ||
      approval !== facts.approval ||
      sandbox !== facts.sandbox
    )
      return `turn ${turns} ran in ${cwd ?? "an unrecorded directory"} with approvals ${approval ?? "unrecorded"} and sandbox ${sandbox ?? "unrecorded"}`;
  }
  if (at === 0) return "its first record is not this thread's start";
  return turns === 0 ? "it records no turn" : undefined;
};

/** A closed resume reopens only a thread whose record shows it ran closed
 * from its start, in this same working directory (see notClosedBecause). */
export const assertClosedResumeOrigin = (
  h: HarnessDescriptor,
  facts: {
    readonly sessionId: string;
    readonly record: ClosedThreadRecord;
    readonly work: string;
  },
): void => {
  const { record, sessionId, work } = facts;
  const { params } = closedModeOf(h).resume;
  const thread = `${h.name} thread ${sessionId}`;
  const why =
    record.kind === "read"
      ? notClosedBecause(record.text, {
          sessionId,
          work,
          approval: typeof params.approvalPolicy === "string" ? params.approvalPolicy : undefined,
          sandbox: typeof params.sandbox === "string" ? params.sandbox : undefined,
        })
      : undefined;
  if (record.kind === "read" && why === undefined) return;
  throw new ArgvRefusalError({
    issue: "invalid-option-value",
    harness: h.name,
    option: "closed",
    supported: [`a thread that ran closed in ${work}`],
    detail:
      record.kind === "missing"
        ? `found no record of ${thread} to confirm it ran closed`
        : record.kind === "too-large"
          ? `${thread}'s record is over ${record.maxBytes} bytes, too large to confirm it ran closed`
          : record.kind === "unreadable"
            ? `could not read ${thread}'s record (${record.error})`
            : `${thread} did not run closed: ${why}; resuming it would replay the tools and instructions it ran with`,
  });
};

/** The params a closed resume request carries: the descriptor's fixed
 * settings and the closed working directory. */
export const closedResumeParams = (h: HarnessDescriptor, work: string): JsonObject => {
  const { params, cwdParam } = closedModeOf(h).resume;
  return { ...params, [cwdParam]: work };
};

/** The CLI flags a closed launch decides before any argv exists: it runs
 * in its own empty working directory, with no skills (an empty `--skills=`
 * included). Naming either beside `--closed` refuses. */
export const assertClosedFlagsAlone = (
  h: HarnessDescriptor,
  flags: { readonly cwd: boolean; readonly skills: boolean },
): void => {
  const beside = [...(flags.cwd ? ["--cwd"] : []), ...(flags.skills ? ["--skills"] : [])];
  if (beside.length === 0) return;
  throw new ArgvRefusalError({
    issue: "mutually-exclusive-options",
    harness: h.name,
    option: "closed",
    supported: ["--closed without --cwd or --skills"],
    detail: `--closed decides ${beside.join(" and ")} itself (an empty working directory, no skills)`,
  });
};

/** The closed launch's own directories must be empty when it spawns: an
 * entry there (a home file, a project file) is configuration the harness
 * would load. */
export const assertClosedDirectoriesEmpty = (
  h: HarnessDescriptor,
  /** Each directory's entries, or why it could not be made or listed (a
   * file in its place, a permission). */
  directories: ReadonlyArray<{
    readonly path: string;
    readonly entries: readonly string[] | { readonly error: string };
  }>,
): void => {
  for (const { path, entries } of directories) {
    const detail =
      "error" in entries
        ? `${path} is not a directory hcn can use (${entries.error}); remove it and launch again`
        : entries.length > 0
          ? `${path} is not empty (${entries.slice(0, 3).join(", ")}); remove it and launch again`
          : undefined;
    if (detail === undefined) continue;
    throw new ArgvRefusalError({
      issue: "invalid-option-value",
      harness: h.name,
      option: "closed",
      supported: ["empty closed-session home and working directories"],
      detail,
    });
  }
};
