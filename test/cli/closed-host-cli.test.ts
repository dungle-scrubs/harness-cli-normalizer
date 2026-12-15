/**
 * The host-config refusal end to end, in process through `dispatch`: the
 * closed preview (`hcn inspect codex --argv --mode headless-session
 * --closed`) and the closed launch (`hcn session codex --closed`) refuse
 * a host with system or managed Codex settings before either Codex
 * subprocess runs, the catalog source or the session itself.
 *
 * The host reads go through src/cli/closed-host.ts, which this file stands
 * synthetic hosts in for: system and managed files at their real paths, a
 * forced managed preference, a preference check that cannot run, a check
 * that fails, and no login name. With no synthetic host set the mock reads
 * the real host, so it changes nothing for other test files (Bun keeps a
 * module mock for the whole run). A stub `codex` on PATH logs every
 * invocation before it does anything else; it exits 3 on the catalog call,
 * so a launch that gets past the check stops there, with the call logged.
 */
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ClosedHost } from "../../src/cli/closed-host.js";
import { dispatch } from "../../src/cli/index.js";
import { cliFixtureTmpdir } from "./fixture-tmpdir.js";

interface SyntheticHost {
  host?: Partial<ClosedHost>;
}

const KEY = "__hcnClosedHostTest";
const synthetic = (): SyntheticHost => {
  const g = globalThis as unknown as Record<string, SyntheticHost | undefined>;
  g[KEY] ??= {};
  return g[KEY];
};

vi.mock("../../src/cli/closed-host.js", async () => {
  const { lstatSync } = await import("node:fs");
  const { userInfo } = await import("node:os");
  const { forcedPreferences } = await import("../../src/cli/managed-preferences.js");
  const state = (): SyntheticHost => {
    const g = globalThis as unknown as Record<string, SyntheticHost | undefined>;
    g.__hcnClosedHostTest ??= {};
    return g.__hcnClosedHostTest;
  };
  const closedHost: ClosedHost = {
    lstat: (path) => {
      const fake = state().host?.lstat;
      if (fake !== undefined) return fake(path);
      lstatSync(path);
    },
    userName: () => {
      const fake = state().host?.userName;
      return fake !== undefined ? fake() : userInfo().username;
    },
    forcedPreferences: (domain, keys) => {
      const fake = state().host?.forcedPreferences;
      return fake !== undefined ? fake(domain, keys) : forcedPreferences(domain, keys);
    },
  };
  return { closedHost };
});

const errno = (code: string): Error => Object.assign(new Error(code), { code });

/** A host where exactly `present` exist, and every other path is absent. */
const hostWith =
  (present: readonly string[], denied: readonly string[] = []): ClosedHost["lstat"] =>
  (path) => {
    if (denied.includes(path)) throw errno("EACCES");
    if (!present.includes(path)) throw errno("ENOENT");
  };

/** The one managed-preference question a closed launch must ask. */
const EXPECTED_ASK = {
  domain: "com.openai.codex",
  keys: ["config_toml_base64", "requirements_toml_base64"],
};
let asked: { domain: string; keys: string[] }[] = [];

/** A synthetic answer that records what it was asked and forces only the
 * keys in `forced` that were asked for, in the domain asked about. */
const forcing =
  (forced: readonly string[]): ClosedHost["forcedPreferences"] =>
  (domain, keys) => {
    asked.push({ domain, keys: [...keys] });
    return {
      kind: "checked",
      forced: domain === EXPECTED_ASK.domain ? keys.filter((key) => forced.includes(key)) : [],
    };
  };

const unforced = forcing([]);

const unavailable: ClosedHost["forcedPreferences"] = (domain, keys) => {
  asked.push({ domain, keys: [...keys] });
  return { kind: "unavailable", reason: "synthetic: no Core Foundation" };
};

const captureDispatch = async (
  argv: string[],
): Promise<{ stdout: string; stderr: string; exitCode: number | undefined }> => {
  const originalStdoutWrite = process.stdout.write.bind(process.stdout);
  const originalStderrWrite = process.stderr.write.bind(process.stderr);
  let stdout = "";
  let stderr = "";
  (process.stdout as unknown as { write: (c: string) => boolean }).write = (chunk: string) => {
    stdout += String(chunk);
    return true;
  };
  (process.stderr as unknown as { write: (c: string) => boolean }).write = (chunk: string) => {
    stderr += String(chunk);
    return true;
  };
  const prevExit = process.exitCode;
  process.exitCode = 0;
  let code: string | number | null | undefined;
  try {
    await dispatch(argv);
  } finally {
    code = process.exitCode;
    process.stdout.write = originalStdoutWrite as typeof process.stdout.write;
    process.stderr.write = originalStderrWrite as typeof process.stderr.write;
    // Bun keeps a set exit code when it is assigned undefined.
    process.exitCode = prevExit ?? 0;
  }
  return { stdout, stderr, exitCode: typeof code === "number" && code !== 0 ? code : undefined };
};

const STUB = `#!${process.execPath}
require("node:fs").appendFileSync(process.env.HCN_TEST_SPAWNS, process.argv.slice(2).join(" ") + "\\n");
if (process.argv.includes("debug")) process.exit(3);
process.exit(0);
`;

let root = "";
let spawnLog = "";
const saved: Record<string, string | undefined> = {};
const ENV_KEYS = [
  "PATH",
  "CODEX_HOME",
  "HOME",
  "HCN_STATE_DIR",
  "HCN_TEST_SPAWNS",
  "USER",
  "LOGNAME",
];

beforeEach(() => {
  asked = [];
  root = mkdtempSync(join(cliFixtureTmpdir(), "hcn-closed-host-"));
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "codex"), STUB);
  chmodSync(join(bin, "codex"), 0o755);
  mkdirSync(join(root, "dedicated"));
  mkdirSync(join(root, "operator"));
  spawnLog = join(root, "spawns.log");
  for (const key of ENV_KEYS) saved[key] = process.env[key];
  process.env.PATH = `${bin}:${process.env.PATH ?? ""}`;
  process.env.CODEX_HOME = join(root, "dedicated");
  process.env.HOME = join(root, "operator");
  process.env.HCN_STATE_DIR = join(root, "state");
  process.env.HCN_TEST_SPAWNS = spawnLog;
});

afterEach(() => {
  synthetic().host = undefined;
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  rmSync(root, { recursive: true, force: true });
});

const spawns = (): string[] => {
  try {
    return readFileSync(spawnLog, "utf8").split("\n").filter(Boolean);
  } catch {
    return [];
  }
};

const PREVIEW = ["inspect", "codex", "--argv", "--json", "--mode", "headless-session", "--closed"];
const LAUNCH = ["session", "codex", "--json", "--closed"];

const firstEvent = (stdout: string): Record<string, unknown> =>
  JSON.parse(stdout.split("\n").find((line) => line.startsWith("{")) ?? "{}") as Record<
    string,
    unknown
  >;

describe.each([
  ["preview", PREVIEW],
  ["launch", LAUNCH],
])("the closed %s", (_entry, argv) => {
  test.each<[string, Partial<ClosedHost>, string]>([
    [
      "a system config",
      { lstat: hostWith(["/etc/codex/config.toml"]), forcedPreferences: unforced },
      "/etc/codex/config.toml exists",
    ],
    [
      "system requirements",
      { lstat: hostWith(["/etc/codex/requirements.toml"]), forcedPreferences: unforced },
      "/etc/codex/requirements.toml exists",
    ],
    [
      "a legacy managed config",
      { lstat: hostWith(["/etc/codex/managed_config.toml"]), forcedPreferences: unforced },
      "/etc/codex/managed_config.toml exists",
    ],
    [
      "a host-wide managed preferences file",
      {
        lstat: hostWith(["/Library/Managed Preferences/com.openai.codex.plist"]),
        forcedPreferences: unforced,
      },
      "/Library/Managed Preferences/com.openai.codex.plist exists",
    ],
    [
      "the operator's managed preferences file",
      {
        lstat: hostWith(["/Library/Managed Preferences/synthetic-user/com.openai.codex.plist"]),
        userName: () => "synthetic-user",
        forcedPreferences: unforced,
      },
      "/Library/Managed Preferences/synthetic-user/com.openai.codex.plist exists",
    ],
    [
      "a forced config preference",
      {
        lstat: hostWith([]),
        forcedPreferences: forcing(["config_toml_base64"]),
      },
      "managed preferences force com.openai.codex config_toml_base64",
    ],
    [
      "a forced requirements preference",
      {
        lstat: hostWith([]),
        forcedPreferences: forcing(["requirements_toml_base64"]),
      },
      "managed preferences force com.openai.codex requirements_toml_base64",
    ],
    [
      "a preference check that cannot run",
      {
        lstat: hostWith([]),
        forcedPreferences: unavailable,
      },
      "could not be checked (synthetic: no Core Foundation)",
    ],
    [
      "a path check that fails",
      {
        lstat: hostWith([], ["/etc/codex/requirements.toml"]),
        forcedPreferences: unforced,
      },
      "/etc/codex/requirements.toml could not be checked",
    ],
  ])("refuses %s before any codex process runs", async (_name, host, detail) => {
    synthetic().host = host;
    const result = await captureDispatch(argv);
    expect(result.exitCode, result.stderr).toBe(2);
    expect(firstEvent(result.stdout)).toMatchObject({
      kind: "failure",
      class: "rejected",
      issue: "invalid-option-value",
      option: "closed",
    });
    expect(result.stderr).toContain(detail);
    expect(result.stderr).toContain("no closed switch removes");
    expect(spawns()).toEqual([]);
    expect(asked).toEqual([EXPECTED_ASK]);
  });

  test("refuses when no login name names the operator's managed preferences", async () => {
    delete process.env.USER;
    delete process.env.LOGNAME;
    synthetic().host = {
      lstat: hostWith([]),
      userName: () => {
        throw errno("ENOENT");
      },
      forcedPreferences: unforced,
    };
    const result = await captureDispatch(argv);
    expect(result.exitCode, result.stderr).toBe(2);
    expect(firstEvent(result.stdout)).toMatchObject({ kind: "failure", option: "closed" });
    expect(result.stderr).toContain(
      "/Library/Managed Preferences/{user}/com.openai.codex.plist could not be checked",
    );
    expect(spawns()).toEqual([]);
    expect(asked).toEqual([EXPECTED_ASK]);
  });
});

test("with none of them the preview renders the closed argv", async () => {
  synthetic().host = { lstat: hostWith([]), forcedPreferences: unforced };
  const result = await captureDispatch(PREVIEW.filter((token) => token !== "--json"));
  expect(result.exitCode, result.stderr).toBeUndefined();
  expect(result.stdout).toContain("skip_host_skill_discovery");
  expect(spawns()).toEqual([]);
  expect(asked).toEqual([EXPECTED_ASK]);
});

test("with none of them the launch gets past the check to the catalog source", async () => {
  synthetic().host = { lstat: hostWith([]), forcedPreferences: unforced };
  const result = await captureDispatch(LAUNCH);
  // The stub's catalog call exits 3, the launch's next refusal.
  expect(result.exitCode, result.stderr).toBe(2);
  expect(result.stderr).toContain("exited 3");
  expect(spawns()).toEqual(["debug models --bundled"]);
  expect(asked).toEqual([EXPECTED_ASK]);
});
