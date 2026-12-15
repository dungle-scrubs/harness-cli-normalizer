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
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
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
import { codexRecordPath } from "../execution/native-codex-record.js";
import {
  assertClosedDirectoriesEmpty,
  assertClosedResumeOrigin,
  assertDedicatedHome,
  type ClosedSessionPaths,
  closedModeOf,
  closedSessionEnv,
  closeModelCatalog,
  recordedThreadCwd,
} from "../interpretation/closed-session.js";
import { ArgvRefusalError } from "../interpretation/refusal.js";
import type { HarnessDescriptor } from "../knowledge/descriptor.js";
import { stateDir } from "./state-dir.js";

/** The working directory a stored thread started in, read from the first
 * line of its rollout (bounded), or undefined when it cannot be read. */
const threadStart = (store: string, sessionId: string): string | undefined => {
  let record: string | undefined;
  try {
    record = codexRecordPath(store, sessionId);
  } catch {
    return undefined;
  }
  if (record === undefined) return undefined;
  const fd = openSync(record, "r");
  try {
    const chunk = Buffer.alloc(FIRST_RECORD_MAX_BYTES);
    const read = readSync(fd, chunk, 0, chunk.length, 0);
    const text = chunk.subarray(0, read).toString("utf8");
    const end = text.indexOf("\n");
    return end === -1 ? undefined : recordedThreadCwd(text.slice(0, end));
  } catch {
    return undefined;
  } finally {
    closeSync(fd);
  }
};

/** A rollout's first record carries the thread's base instructions; a few
 * MiB holds it with room to spare. */
const FIRST_RECORD_MAX_BYTES = 4 * 1024 * 1024;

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

/** The closed launch's absolute paths for this harness, after the
 * dedicated-home check. Writes nothing: the preview renders these same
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
  const root = resolvedPath(join(stateDir(env), "closed-session", h.name));
  const store = resolved === undefined ? undefined : realDirectory(join(resolved, closed.storeDir));
  assertDedicatedHome(h, {
    value,
    resolved,
    defaultResolved: realDirectory(defaultPath) ?? defaultPath,
    present: resolved === undefined ? [] : forbidden.filter((n) => existsSync(join(resolved, n))),
    closedRoot: root,
    ...(store === undefined ? {} : { storeResolved: store }),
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
  /** The thread a resume reopens: it must have started closed, here. */
  resumeId?: string,
): Promise<void> => {
  const mode = closedModeOf(h);
  const { source } = mode.catalog;
  if (resumeId !== undefined) {
    const startedIn = threadStart(join(paths.dedicatedHome, mode.storeDir), resumeId);
    assertClosedResumeOrigin(h, {
      sessionId: resumeId,
      startedIn: startedIn === undefined ? undefined : (realDirectory(startedIn) ?? startedIn),
      work: paths.work,
    });
  }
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
