/**
 * The host reads a closed session's host-config check makes, in one place
 * so a test can stand synthetic hosts in for them: whether something is at
 * a path (never its contents), the process's login name, and which
 * managed-preference keys are forced (never their values).
 */
import { lstatSync } from "node:fs";
import { userInfo } from "node:os";
import { type ForcedPreferences, forcedPreferences } from "./managed-preferences.js";

export interface ClosedHost {
  /** Returns when an entry (a dangling link included) is at `path`;
   * throws as lstat does otherwise. */
  readonly lstat: (path: string) => void;
  /** The process's login name; throws when it has none. */
  readonly userName: () => string;
  readonly forcedPreferences: (domain: string, keys: readonly string[]) => ForcedPreferences;
}

export const closedHost: ClosedHost = {
  lstat: (path) => {
    lstatSync(path);
  },
  userName: () => userInfo().username,
  forcedPreferences: (domain, keys) => forcedPreferences(domain, keys),
};
