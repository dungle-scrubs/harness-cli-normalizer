import { isAbsolute, join, resolve } from "node:path";
import { expandRoot } from "../interpretation/store.js";
import type { HarnessDescriptor } from "../knowledge/descriptor.js";

/** RFC-05: resolve the store root impurely from the environment, through
 * the descriptor's precedence table instead of a harness-name branch.
 * Each entry's native directory flag overrides its environment value;
 * flag paths expand ~ against home and stop at the native `--` separator.
 * First set entry wins; set-but-empty counts as unset (probe 53);
 * relative values resolve against the spawn cwd (probe 54; the
 * process-cwd split is unverified, so the resolved spawn cwd anchors
 * it); else defaultRoot with {home} expanded. Descriptors without
 * rootEnv and defaultRoot (the four existing harnesses) yield undefined
 * and their paths compute exactly as today. */
export const resolveStoreRoot = (
  h: HarnessDescriptor,
  opts: {
    readonly env: Readonly<Record<string, string | undefined>>;
    readonly cwd: string;
    readonly home: string;
    readonly argv?: readonly string[];
  },
): string | undefined => {
  for (const entry of h.store.rootEnv ?? []) {
    const argv = opts.argv ?? [];
    const end = argv.indexOf("--");
    const options = end === -1 ? argv : argv.slice(0, end);
    const at = entry.flag === undefined ? -1 : options.lastIndexOf(entry.flag);
    const value = at === -1 ? opts.env[entry.name] : options[at + 1];
    if (value === undefined || value === "") continue;
    const suffix = expandRoot(h, entry.suffix, opts.home, opts.cwd);
    const directory =
      at !== -1 && (value === "~" || value.startsWith("~/"))
        ? join(opts.home, value.slice(2))
        : value;
    const rooted = suffix === "" ? directory : join(directory, suffix);
    return isAbsolute(rooted) ? rooted : resolve(opts.cwd, rooted);
  }
  return h.store.defaultRoot === undefined
    ? undefined
    : expandRoot(h, h.store.defaultRoot, opts.home, opts.cwd);
};
