/**
 * The impure half of `hcn session --closed`: where the closed catalog copy
 * and the empty home live, the dedicated-home check over the real
 * filesystem, and (launch only) producing both. The renders stay in
 * interpretation/closed-session.ts.
 *
 * Both paths sit under hcn's state directory, never inside the caller's
 * dedicated home: hcn writes nothing into a directory the harness loads
 * configuration from.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import {
  assertDedicatedHome,
  type ClosedSessionPaths,
  closedModeOf,
  closedSessionEnv,
  closeModelCatalog,
} from "../interpretation/closed-session.js";
import { ArgvRefusalError } from "../interpretation/refusal.js";
import type { HarnessDescriptor } from "../knowledge/descriptor.js";
import { stateDir } from "./ledger.js";

const realDirectory = (path: string): string | undefined => {
  try {
    return statSync(path).isDirectory() ? realpathSync(path) : undefined;
  } catch {
    return undefined;
  }
};

/** The closed launch's paths for this harness, after the dedicated-home
 * check. Writes nothing: the preview renders these same paths. */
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
  assertDedicatedHome(h, {
    value,
    resolved,
    defaultResolved: realDirectory(defaultPath) ?? defaultPath,
    present: resolved === undefined ? [] : forbidden.filter((n) => existsSync(join(resolved, n))),
  });
  const root = join(stateDir(), "closed-session", h.name);
  return {
    catalog: join(root, "catalog.json"),
    home: join(root, "home"),
    dedicatedHome: resolved ?? "",
  };
};

/** The launch's preparation: the empty home exists, and the catalog copy
 * holds the closed form of the catalog the installed binary ships. The
 * copy is rewritten every launch (write, then rename), so it always
 * matches the binary that runs. */
export const prepareClosedSession = (
  h: HarnessDescriptor,
  env: Readonly<Record<string, string | undefined>> = process.env,
): ClosedSessionPaths => {
  const paths = closedSessionPaths(h, env);
  const { source } = closedModeOf(h).catalog;
  mkdirSync(paths.home, { recursive: true, mode: 0o700 });
  const printed = spawnSync(h.bin, [...source], {
    encoding: "utf8",
    env: { ...env, ...closedSessionEnv(h, paths) },
    maxBuffer: 64 * 1024 * 1024,
    timeout: 30_000,
  });
  if (printed.error !== undefined || printed.status !== 0) {
    throw new ArgvRefusalError({
      issue: "invalid-option-value",
      harness: h.name,
      option: "closed",
      supported: [`a ${h.bin} whose \`${source.join(" ")}\` prints its model catalog`],
      detail:
        printed.error !== undefined
          ? `\`${h.bin} ${source.join(" ")}\` did not run: ${printed.error.message}`
          : `\`${h.bin} ${source.join(" ")}\` exited ${String(printed.status)}`,
    });
  }
  const catalog = closeModelCatalog(h, printed.stdout);
  const partial = `${paths.catalog}.${process.pid}.tmp`;
  writeFileSync(partial, catalog, { mode: 0o600 });
  renameSync(partial, paths.catalog);
  return paths;
};
