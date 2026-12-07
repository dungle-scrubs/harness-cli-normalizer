/**
 * User-level config: ~/.config/hcn/config.json (or $HCN_CONFIG_DIR for
 * tests). Hard-fail discipline: unknown keys, malformed JSON, and schema
 * version mismatches exit 2 naming the offender - a config that silently
 * no-ops is a safety hole in a tool whose config can tighten a sandbox.
 *
 * Schema is intentionally minimal and mirrors the normalized option
 * surface; it grows as dimensions ratify. The parser validates SHAPE
 * (key known, value type plausible); value legality (effort in ladder,
 * model in vocabulary) is enforced by the same renderers as args, so
 * config and CLI can never disagree about what is legal.
 *
 * toolMap: { pi: { "web-search": "web_search" } } - extensible canonical
 * vocabulary per harness; unknown harness, harness with no allowlist
 * (codex, muse), non-string/empty values, or invalid selector canonical
 * keys hard-fail naming the key path. hcn cannot verify native names exist
 * at run time; a wrong name reaches the harness as an unknown tool.
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import type { TurnOptions } from "../interpretation/argv.js";
import { isQuestionMode, QUESTION_MODES } from "../interpretation/question.js";
import type { ConfigScope } from "../interpretation/refusal.js";
import type { ConfigTier } from "../interpretation/resolve-options.js";
import { CLEAN_SELECTOR, validateAccess } from "../interpretation/vocabulary.js";
import { HARNESS_NAMES } from "../knowledge/descriptor.js";
import { defaultDescriptors } from "../knowledge/overrides.js";

const SCHEMA_VERSION = 1;

/** A config file hcn refuses to load. `key` names the offending key path
 * (`"claudeConfigDir"`, `"toolMap.pi"`) when one is at fault and null when
 * the file as a whole is (unreadable, not JSON, not an object); `scope`
 * names which file. Neither field, nor the message, carries a config
 * VALUE: values can be secrets, and the message reaches --json callers. */
export class ConfigError extends Error {
  constructor(
    message: string,
    readonly key: string | null,
    readonly scope: ConfigTierName,
  ) {
    super(message);
    this.name = "ConfigError";
  }
}

export const userConfigPath = (): string =>
  join(
    process.env.HCN_CONFIG_DIR ??
      join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "hcn"),
    "config.json",
  );

/** Project config: `.hcn/config.json` at the git root (P4 ratified as A -
 * auto-discover, no trust gate; the config is code-reviewed like AGENTS.md
 * and every project-tier provenance line names its path). Null outside a
 * repo or when the repo declares none. */
export const projectConfigPath = (startDir: string = process.cwd()): string | null => {
  let dir = resolve(startDir);
  for (;;) {
    if (existsSync(join(dir, ".hcn", "config.json"))) return join(dir, ".hcn", "config.json");
    const parent = dirname(dir);
    if (parent === dir) return null;
    // stop at the git root: above it is not this project
    if (existsSync(join(dir, ".git")) && !existsSync(join(parent, ".git"))) {
      return null;
    }
    dir = parent;
  }
};

type MutableTurnOptions = {
  [K in keyof TurnOptions]?: TurnOptions[K];
};

// Isolation is invocation-only: a config must not silently change native auth
// or disable all tools for unrelated turns.
const KNOWN_KEYS = new Set([
  "effort",
  "model",
  "provider",
  "sandbox",
  "contextWindow",
  "tools",
  "excludeTools",
  "autonomy",
  "write",
  "shell",
  // persistent-memory dimension (ratified 2026-08-26): false = the bare
  // run feeds no cross-session memory into context.
  "memory",
  "maxSteps",
  "toolsets",
  "timeout",
  // question mode: ask|assume|none (behavior instruction, not a turn option)
  "questions",
  // issue #48: payload-stripping dimensions (opt-in-only, no profile
  // entry by ratification).
  "systemPrompt",
  "appendSystemPrompt",
  "toolMap",
  "access",
  // issue #446: user-level Claude launch fallback for CLAUDE_CONFIG_DIR.
  // A launch environment setting, not a turn option - it never renders a
  // flag and the launch-environment helper consumes it. User tier only.
  "claudeConfigDir",
]);

const LIST_KEYS = new Set(["tools", "excludeTools"]);
const BOOL_KEYS = new Set(["autonomy", "write", "shell", "memory"]);

/** Which file a config text belongs to. The one key whose legality
 * depends on the tier (claudeConfigDir) is checked against this. */
export type ConfigTierName = ConfigScope;

/** Parse + validate config text. Throws ConfigError with the offending key
 * named on any violation - never warns and continues. The tier names which
 * file is being parsed: a key a project config must not set refuses there
 * even when another harness runs, because config loads on every path. */
export const parseUserConfig = (text: string, tier: ConfigTierName = "user"): ConfigTier => {
  const fail = (message: string, key: string | null): ConfigError =>
    new ConfigError(message, key, tier);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    // The parser's own message quotes the file around the error (Node
    // prints a source excerpt), which can carry a secret. Say only that
    // the file is not JSON.
    throw fail("config is not valid JSON", null);
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw fail("config root must be a JSON object", null);
  }
  const obj = raw as Record<string, unknown>;

  if (obj.version === undefined) {
    throw fail("config missing required field: version", "version");
  }
  if (obj.version !== SCHEMA_VERSION) {
    // A number is echoed so the operator sees which schema they wrote;
    // anything else is a value hcn will not repeat.
    const written = typeof obj.version === "number" ? `${obj.version} ` : "";
    throw fail(`config version ${written}not supported (expected ${SCHEMA_VERSION})`, "version");
  }
  delete obj.version;

  const out: MutableTurnOptions = {};
  for (const [key, value] of Object.entries(obj)) {
    if (!KNOWN_KEYS.has(key)) {
      throw fail(`unknown config key: ${JSON.stringify(key)}`, key);
    }
    if (key === "claudeConfigDir") {
      // A project config is code-reviewed with the repo, but this key names
      // a directory on one operator's machine that carries their Claude
      // login and state - it is a user-level choice by ratification, so the
      // project tier refuses it outright rather than ignoring it.
      if (tier === "project") {
        throw fail(
          'config key "claudeConfigDir" is a user-level setting; the project config cannot set it',
          "claudeConfigDir",
        );
      }
      // Shape mirrors Claude's own rule for CLAUDE_CONFIG_DIR in a settings
      // file: an absolute path, written as the resolved value. hcn performs
      // no shell expansion, so ~ and $HOME shorthands refuse here instead of
      // reaching the harness as a literal relative path.
      if (
        typeof value !== "string" ||
        value.length === 0 ||
        value.includes("\0") ||
        !isAbsolute(value)
      ) {
        throw fail(
          'config key "claudeConfigDir" must be a non-empty absolute path',
          "claudeConfigDir",
        );
      }
      (out as Record<string, unknown>)[key] = value;
      continue;
    }
    if (key === "toolMap") {
      if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw fail(
          'config key "toolMap" must be an object of harness -> canonical -> native',
          "toolMap",
        );
      }
      const toolMapObj = value as Record<string, unknown>;
      const SEL = CLEAN_SELECTOR;
      const descSet = defaultDescriptors();
      const harnessNames = HARNESS_NAMES as readonly string[];
      for (const [harness, inner] of Object.entries(toolMapObj)) {
        if (!(harnessNames as readonly string[]).includes(harness)) {
          throw fail(
            `unknown config key: ${JSON.stringify(`toolMap.${harness}`)}`,
            `toolMap.${harness}`,
          );
        }
        const desc = (
          descSet as Record<
            string,
            {
              tools: {
                includeFlag: string | null;
                categories: readonly { canonical: readonly string[] }[];
              };
            }
          >
        )[harness];
        const canTakeToolMap =
          desc && (desc.tools.includeFlag !== null || desc.tools.categories.length > 0);
        const hasListOrCats = canTakeToolMap;
        if (!hasListOrCats) {
          throw fail(
            `unknown config key: ${JSON.stringify(`toolMap.${harness}`)}`,
            `toolMap.${harness}`,
          );
        }
        if (typeof inner !== "object" || inner === null || Array.isArray(inner)) {
          throw fail(
            `config key ${JSON.stringify(`toolMap.${harness}`)} must be an object of canonical -> native string`,
            `toolMap.${harness}`,
          );
        }
        const innerObj = inner as Record<string, unknown>;
        // For category-only harnesses (muse), only category-backed canonicals are valid (A4)
        const isCategoryOnly = desc.tools.includeFlag === null && desc.tools.categories.length > 0;
        const allowedForCategoryOnly = isCategoryOnly
          ? new Set(desc.tools.categories.flatMap((c) => [...c.canonical]))
          : null;
        for (const [canonical, nativeVal] of Object.entries(innerObj)) {
          if (isCategoryOnly && allowedForCategoryOnly && !allowedForCategoryOnly.has(canonical)) {
            throw fail(
              `unknown config key: ${JSON.stringify(`toolMap.${harness}.${canonical}`)}`,
              `toolMap.${harness}.${canonical}`,
            );
          }
          if (!SEL.test(canonical)) {
            throw fail(
              `config key ${JSON.stringify(`toolMap.${harness}.${canonical}`)} must match ${SEL.source}`,
              `toolMap.${harness}.${canonical}`,
            );
          }
          if (typeof nativeVal !== "string") {
            throw fail(
              `config key ${JSON.stringify(`toolMap.${harness}.${canonical}`)} must be a non-empty string, got ${typeof nativeVal}`,
              `toolMap.${harness}.${canonical}`,
            );
          }
          if (nativeVal.trim() === "") {
            throw fail(
              `config key ${JSON.stringify(`toolMap.${harness}.${canonical}`)} must be a non-empty string`,
              `toolMap.${harness}.${canonical}`,
            );
          }
        }
      }
      (out as Record<string, unknown>)[key] = value;
      continue;
    }
    if (key === "toolsets") {
      if (
        typeof value !== "object" ||
        value === null ||
        Array.isArray(value) ||
        Object.entries(value).some(
          ([, v]) => !Array.isArray(v) || v.some((t) => typeof t !== "string" || t.trim() === ""),
        )
      ) {
        throw fail(
          'config key "toolsets" must be an object of name -> non-empty string array',
          "toolsets",
        );
      }
      (out as Record<string, unknown>)[key] = value;
      continue;
    }
    if (key === "timeout") {
      if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
        throw fail(
          'config key "timeout" must be a whole number of seconds, >= 0 (0 disables)',
          "timeout",
        );
      }
      (out as Record<string, unknown>)[key] = value;
      continue;
    }
    if (key === "access") {
      const v = validateAccess(String(value));
      if (!v.ok) {
        throw fail('config key "access" must be "read" or "write"', "access");
      }
      (out as Record<string, unknown>)[key] = value;
      continue;
    }
    if (LIST_KEYS.has(key)) {
      if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) {
        throw fail(`config key ${JSON.stringify(key)} must be an array of strings`, key);
      }
      (out as Record<string, unknown>)[key] = value;
      continue;
    }
    if (key === "questions") {
      if (typeof value !== "string" || !isQuestionMode(value)) {
        throw fail(
          `config key ${JSON.stringify(key)} must be one of ${QUESTION_MODES.join(", ")}`,
          key,
        );
      }
      (out as Record<string, unknown>).questions = value;
      continue;
    }
    if (BOOL_KEYS.has(key)) {
      if (typeof value !== "boolean") {
        throw fail(`config key ${JSON.stringify(key)} must be a boolean`, key);
      }
      (out as Record<string, unknown>)[key] = value;
      continue;
    }
    if (typeof value !== "string" && typeof value !== "number") {
      throw fail(
        `config key ${JSON.stringify(key)} must be a string or number, got ${typeof value}`,
        key,
      );
    }
    (out as Record<string, unknown>)[key] = value;
  }
  return out as ConfigTier;
};

/** Load the user config if the file exists; absent file is an empty config
 * (no tiers engaged), unreadable or invalid file is a hard error. */
export const loadUserConfig = (): { config: ConfigTier; path: string } | null =>
  loadConfigAt(userConfigPath());

/** Load the project config (git-root auto-discovery, ratified A). */
export const loadProjectConfig = (
  startDir?: string,
): { config: ConfigTier; path: string } | null => {
  const path = projectConfigPath(startDir);
  if (path === null) return null;
  return loadConfigAt(path, "project");
};

const loadConfigAt = (
  path: string,
  tier: ConfigTierName = "user",
): { config: ConfigTier; path: string } | null => {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    throw new ConfigError(`cannot read config at ${path}: ${(e as Error).message}`, null, tier);
  }
  return { config: parseUserConfig(text, tier), path };
};
