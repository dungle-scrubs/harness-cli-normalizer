/**
 * The closed text-only session (`hcn session --closed`): pure renders over
 * the descriptor's `sessionMode.closed` fact. The CLI owns the impure part
 * (running the catalog source, writing the closed copy, creating the empty
 * home, reading the dedicated home's entries) and hands the results here.
 */
import type {
  ClosedSessionMode,
  HarnessDescriptor,
  JsonObject,
  JsonValue,
} from "../knowledge/descriptor.js";
import { defaultDescriptors } from "../knowledge/overrides.js";
import { renderArgvParts } from "./inline-settings.js";
import { ArgvRefusalError } from "./refusal.js";

/** The two paths a closed launch renders, prepared by the CLI. */
export interface ClosedSessionPaths {
  /** The closed copy of the native model catalog. */
  readonly catalog: string;
  /** An empty directory hcn owns, the child's home. */
  readonly home: string;
  /** The caller's dedicated harness state directory, as the caller named it. */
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

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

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
 * descriptor's overrides applied, everything else byte-for-byte the
 * native value. A catalog hcn cannot read refuses; it never launches with
 * the native one. */
export const closeModelCatalog = (h: HarnessDescriptor, printed: string): string => {
  const { overrides } = closedModeOf(h).catalog;
  let parsed: unknown;
  try {
    parsed = JSON.parse(printed);
  } catch {
    return refuseCatalog(h, "the catalog source printed no JSON");
  }
  if (!isObject(parsed)) return refuseCatalog(h, "the catalog is not an object");
  const models = parsed.models;
  if (!Array.isArray(models) || models.length === 0) {
    return refuseCatalog(h, "the catalog has no models list");
  }
  const closed: JsonValue[] = models.map((model: JsonValue) => {
    if (!isObject(model)) return refuseCatalog(h, "a catalog entry is not an object");
    return { ...model, ...overrides };
  });
  return JSON.stringify({ ...parsed, models: closed });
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
};
