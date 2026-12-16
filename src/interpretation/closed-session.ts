/**
 * The closed text-only session (`hcn session --closed`): pure renders over
 * the descriptor's `sessionMode.closed` fact. The CLI and the execution
 * layer own the impure part (running the catalog source, writing the
 * closed copy, creating the empty directories, reading the dedicated
 * home's entries) and hand the results here.
 */
import type { ClosedSessionMode, HarnessDescriptor } from "../knowledge/descriptor.js";
import { defaultDescriptors } from "../knowledge/overrides.js";
import { renderArgvParts } from "./inline-settings.js";
import { ArgvRefusalError } from "./refusal.js";
import { encodeJson, object, parseNativeJson } from "./transcript/json.js";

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

/** The fields the closed launch overrides on every catalog entry, as the
 * closed preview's `catalog:` line prints them: one JSON object in the
 * descriptor's key order. The argv carries only the closed copy's path, so
 * this line is what a caller pins to notice a change in what the copy
 * overrides (issue #592). */
export const closedCatalogOverrides = (h: HarnessDescriptor): string =>
  encodeJson(closedModeOf(h).catalog.overrides);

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

/** Filesystem identity of a directory, as stat reports it: two paths with
 * one identity are one directory on disk, whatever their spellings say. */
export interface DirectoryIdentity {
  readonly dev: number;
  readonly ino: number;
}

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
    /** hcn's resolved state directory, which holds the command ledger.
     * The closed root sits under it, but a link can carry the closed root
     * out of a state directory that lies in the home (issue #581). */
    readonly stateDir: string;
    /** The dedicated home's resume store, resolved through links, when
     * it exists. */
    readonly storeResolved?: string;
    /** Filesystem identities (issue #584): of the closed root and of the
     * dedicated home when each exists, and of every existing directory on
     * each one's path, itself included. The home found on the closed
     * root's path, or the closed root on the home's, is an overlap through
     * a case-alias or link spelling, which comparing the resolved strings
     * misses when the platform's realpath keeps the given case. */
    readonly identities?: {
      readonly closedRoot?: DirectoryIdentity;
      readonly closedRootChain: readonly DirectoryIdentity[];
      readonly home?: DirectoryIdentity;
      readonly homeChain: readonly DirectoryIdentity[];
      readonly stateDirChain?: readonly DirectoryIdentity[];
    };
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
  const ids = facts.identities;
  const onPath = (
    one: DirectoryIdentity | undefined,
    chain: readonly DirectoryIdentity[] | undefined,
  ): boolean =>
    one !== undefined && (chain ?? []).some((id) => id.dev === one.dev && id.ino === one.ino);
  const sameTree =
    onPath(ids?.home, ids?.closedRootChain) || onPath(ids?.closedRoot, ids?.homeChain);
  if (within(facts.closedRoot, resolved) || within(resolved, facts.closedRoot) || sameTree) {
    refuse(
      `${env} and hcn's closed-session directory ${facts.closedRoot} overlap; hcn writes nothing into the dedicated home`,
    );
  }
  if (within(facts.stateDir, resolved) || onPath(ids?.home, ids?.stateDirChain)) {
    refuse(
      `${env} holds hcn's state directory ${facts.stateDir}, where hcn keeps its command ledger; hcn writes nothing into the dedicated home`,
    );
  }
  const store = facts.storeResolved;
  if (store !== undefined && within(store, facts.defaultResolved)) {
    refuse(
      `${env}'s session store ${store} lies in the default ~/${defaultDir}; a closed thread would be filed among the operator's own threads`,
    );
  }
};

/** The host-config rule, over what the CLI found: `present` host paths
 * exist and `unchecked` ones could not be ruled out (the user name was
 * unknown, or the check itself failed); `forced` managed-preference keys
 * are forced, and `preferencesUnchecked` says why whether any is forced
 * could not be asked. Refuses while any of them holds, naming paths and
 * keys only. */
export const assertNoHostConfig = (
  h: HarnessDescriptor,
  facts: {
    readonly present: readonly string[];
    readonly unchecked: readonly string[];
    readonly forced: readonly string[];
    readonly preferencesUnchecked?: string;
  },
): void => {
  const mode = closedModeOf(h);
  const prefs = mode.managedPreferences;
  const found = [
    ...(facts.present.length > 0 ? [`${facts.present.join(", ")} exists`] : []),
    ...(facts.unchecked.length > 0 ? [`${facts.unchecked.join(", ")} could not be checked`] : []),
    ...(facts.forced.length > 0
      ? [`managed preferences force ${prefs?.domain ?? ""} ${facts.forced.join(", ")}`]
      : []),
    ...(facts.preferencesUnchecked === undefined
      ? []
      : [
          `whether managed preferences force ${prefs?.domain ?? ""} ${prefs?.keys.join(" or ") ?? ""} could not be checked (${facts.preferencesUnchecked})`,
        ]),
  ];
  if (found.length === 0) return;
  const unforced =
    prefs === undefined
      ? ""
      : ` and no forced ${prefs.domain} preference for ${prefs.keys.join(" or ")}`;
  throw new ArgvRefusalError({
    issue: "invalid-option-value",
    harness: h.name,
    option: "closed",
    supported: [`a host with none of ${mode.hostConfig.join(", ")}${unforced}`],
    detail: `${found.join("; ")}; ${h.name} loads host-wide configuration whatever ${mode.dedicatedHome.env} and the working directory say, and it can add servers, hooks or instructions that no closed switch removes`,
  });
};

/** What a closed session offers instead of a resume. */
const CLOSED_FRESH =
  "--closed with no --resume or --resume-last, and --session-id only for a new thread";
/** Why a closed session never resumes: Codex replays a resumed thread's
 * record (its tools, instructions and developer context, compacted history
 * included) over the launch's switches, and no switch removes it. */
const REPLAY =
  "a resumed thread replays the tools and instructions it recorded, which no closed switch removes";

/** A closed session starts a fresh thread and never resumes one: naming a
 * resume beside `--closed` refuses. */
export const assertClosedFresh = (
  h: HarnessDescriptor,
  flags: { readonly resume: boolean; readonly resumeLast: boolean },
): void => {
  const beside = [
    ...(flags.resume ? ["--resume"] : []),
    ...(flags.resumeLast ? ["--resume-last"] : []),
  ];
  if (beside.length === 0) return;
  throw new ArgvRefusalError({
    issue: "mutually-exclusive-options",
    harness: h.name,
    option: "closed",
    supported: [CLOSED_FRESH],
    detail: `--closed starts a fresh thread and takes no ${beside.join(" or ")}: ${REPLAY}`,
  });
};

/** The refusal for a `--session-id` that names a thread in the dedicated
 * home's active session store (the one a resume reads): the launch would
 * resume it. */
export const refuseClosedExistingThread = (h: HarnessDescriptor, sessionId: string): never => {
  throw new ArgvRefusalError({
    issue: "invalid-option-value",
    harness: h.name,
    option: "closed",
    supported: [CLOSED_FRESH],
    detail: `--session-id ${sessionId} names a ${h.name} thread in the dedicated home's session store, and resuming it would break the closed session: ${REPLAY}`,
  });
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
