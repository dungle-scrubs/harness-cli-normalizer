/**
 * The filesystem half of `hcn session --closed`: where the closed catalog
 * copy, the empty home and the empty working directory live, the
 * dedicated-home check over the real filesystem, and (launch only)
 * producing them. Renders stay in interpretation/closed-session.ts; the
 * catalog source runs in execution/closed-catalog.ts.
 *
 * Every path sits under hcn's state directory, never inside the caller's
 * dedicated home: hcn writes nothing into a directory the harness loads
 * configuration from.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { captureClosedCatalog } from "../execution/closed-catalog.js";
import type { RunnerDeps } from "../execution/deps.js";
import { resolveStoreRoot } from "../execution/store-root.js";
import {
  assertClosedDirectoriesEmpty,
  assertDedicatedHome,
  assertNoHostConfig,
  type ClosedSessionPaths,
  closedModeOf,
  closedSessionEnv,
  closeModelCatalog,
  type DirectoryIdentity,
} from "../interpretation/closed-session.js";
import { ArgvRefusalError } from "../interpretation/refusal.js";
import type { HarnessDescriptor } from "../knowledge/descriptor.js";
import { closedHost } from "./closed-host.js";
import { stateDir } from "./state-dir.js";

const realDirectory = (path: string): string | undefined => {
  try {
    return statSync(path).isDirectory() ? realpathSync(path) : undefined;
  } catch {
    return undefined;
  }
};

/** The closest existing ancestor resolved, the rest appended, so a state
 * directory that does not exist yet still compares as a real path. */
const resolvedPath = (path: string): string => {
  const absolute = resolve(path);
  const real = realDirectory(absolute);
  if (real !== undefined) return real;
  const parent = resolve(absolute, "..");
  return parent === absolute ? absolute : join(resolvedPath(parent), basename(absolute));
};

/** Filesystem identities of every existing directory on a path, the path
 * itself first when it exists, then each ancestor up to the root (issue
 * #584): on a case-insensitive filesystem Node's `realpathSync` keeps the
 * given case, so two spellings of one directory resolve to different
 * strings, while their identities match. The stat calls stay here; the
 * interpretation layer compares the facts. */
const identityChain = (path: string): DirectoryIdentity[] => {
  const chain: DirectoryIdentity[] = [];
  let current = resolve(path);
  for (;;) {
    try {
      const stats = statSync(current);
      if (stats.isDirectory()) chain.push({ dev: stats.dev, ino: stats.ino });
    } catch {
      // Not there yet: its existing ancestors still place it.
    }
    const parent = resolve(current, "..");
    if (parent === current) return chain;
    current = parent;
  }
};

const identityOf = (path: string): DirectoryIdentity | undefined => {
  try {
    const stats = statSync(path);
    return stats.isDirectory() ? { dev: stats.dev, ino: stats.ino } : undefined;
  } catch {
    return undefined;
  }
};

/** The login name managed preferences are kept under: the process's
 * own user, else the environment's. */
const loginName = (env: Readonly<Record<string, string | undefined>>): string | undefined => {
  try {
    const name = closedHost.userName();
    if (name !== "") return name;
  } catch {
    // No passwd entry for this uid; fall back to the environment.
  }
  const fromEnv = env.USER ?? env.LOGNAME;
  return fromEnv === undefined || fromEnv === "" ? undefined : fromEnv;
};

/** Which host-wide configuration paths exist, by lstat alone: hcn never
 * opens one, so nothing of their contents reaches a refusal. A path whose
 * check fails for any reason but absence counts as unchecked. */
const hostConfigFacts = (
  paths: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
): { present: string[]; unchecked: string[] } => {
  const user = loginName(env);
  const present: string[] = [];
  const unchecked: string[] = [];
  for (const template of paths) {
    if (template.includes("{user}") && user === undefined) {
      unchecked.push(template);
      continue;
    }
    const path = template.split("{user}").join(user ?? "");
    try {
      closedHost.lstat(path);
      present.push(path);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT" && code !== "ENOTDIR") unchecked.push(path);
    }
  }
  return { present, unchecked };
};

/** The closed launch's absolute paths for this harness, after the
 * dedicated-home and host-config checks. Writes nothing: the preview renders these same
 * paths. */
export const closedSessionPaths = (
  h: HarnessDescriptor,
  env: Readonly<Record<string, string | undefined>> = process.env,
): ClosedSessionPaths => {
  const closed = closedModeOf(h);
  const { env: homeVar, defaultDir, forbidden } = closed.dedicatedHome;
  const value = env[homeVar];
  const resolved = value === undefined || value === "" ? undefined : realDirectory(resolve(value));
  const operatorHome = env.HOME !== undefined && env.HOME !== "" ? env.HOME : homedir();
  const defaultPath = join(operatorHome, defaultDir);
  const state = resolvedPath(stateDir(env));
  const root = resolvedPath(join(state, "closed-session", h.name));
  // The dedicated home's session store, resolved as every store is: it must
  // not reach the operator's default home (a link into it would file closed
  // threads among the operator's own, and the --session-id check reads it).
  const store =
    resolved === undefined
      ? undefined
      : resolveStoreRoot(h, { env: { [homeVar]: resolved }, cwd: root, home: operatorHome });
  const storeResolved = store === undefined ? undefined : realDirectory(store);
  assertDedicatedHome(h, {
    value,
    resolved,
    defaultResolved: realDirectory(defaultPath) ?? defaultPath,
    present: resolved === undefined ? [] : forbidden.filter((n) => existsSync(join(resolved, n))),
    closedRoot: root,
    stateDir: state,
    identities: {
      closedRoot: identityOf(root),
      closedRootChain: identityChain(root),
      home: resolved === undefined ? undefined : identityOf(resolved),
      homeChain: resolved === undefined ? [] : identityChain(resolved),
      stateDirChain: identityChain(state),
    },
    ...(storeResolved === undefined ? {} : { storeResolved }),
  });
  const prefs = closed.managedPreferences;
  const asked =
    prefs === undefined ? undefined : closedHost.forcedPreferences(prefs.domain, prefs.keys);
  assertNoHostConfig(h, {
    ...hostConfigFacts(closed.hostConfig, env),
    forced: asked?.kind === "checked" ? asked.forced : [],
    ...(asked?.kind === "unavailable" ? { preferencesUnchecked: asked.reason } : {}),
  });
  return {
    catalog: join(root, "catalog.json"),
    home: join(root, "home"),
    work: join(root, "work"),
    dedicatedHome: resolved ?? "",
  };
};

/** The launch's preparation over paths closedSessionPaths returned: the
 * home and working directory exist and are empty, and the catalog copy
 * holds the closed form of the catalog the installed binary ships. The
 * copy is rewritten every launch (write, then rename), so it always
 * matches the binary that runs. */
export const prepareClosedSession = async (
  h: HarnessDescriptor,
  paths: ClosedSessionPaths,
  deps: Pick<RunnerDeps, "spawn" | "clock" | "signal">,
): Promise<void> => {
  const mode = closedModeOf(h);
  const { source } = mode.catalog;
  const listed = (path: string): string[] | { error: string } => {
    try {
      mkdirSync(path, { recursive: true, mode: 0o700 });
      return readdirSync(path);
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  };
  assertClosedDirectoriesEmpty(
    h,
    [paths.home, paths.work].map((path) => ({ path, entries: listed(path) })),
  );
  // The same cwd and env overlay the session spawn gets.
  const captured = await captureClosedCatalog(
    h,
    source,
    { cwd: paths.work, env: closedSessionEnv(h, paths) },
    deps,
  );
  if (!captured.ok) {
    throw new ArgvRefusalError({
      issue: "invalid-option-value",
      harness: h.name,
      option: "closed",
      supported: [`a ${h.bin} whose \`${source.join(" ")}\` prints its model catalog`],
      detail: captured.detail,
    });
  }
  const catalog = closeModelCatalog(h, captured.printed);
  const partial = `${paths.catalog}.${process.pid}.tmp`;
  try {
    writeFileSync(partial, catalog, { mode: 0o600 });
    renameSync(partial, paths.catalog);
  } finally {
    rmSync(partial, { force: true });
  }
};
