/**
 * Every `hcn inspect` refusal answers `--json` with exactly one `failure`
 * event carrying an `issue` code, then the terminal `done`, and exits 2.
 * Without `--json` the refusal stays stderr prose with an empty stdout.
 * A config file hcn refuses to load is `issue: "config-invalid"` naming the
 * offending key and the file's scope, never the key's value.
 *
 * Drives the built binary, as a caller does.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { RefusalIssue } from "../../src/interpretation/refusal.js";
import { cliFixtureTmpdir } from "./fixture-tmpdir.js";

const CLI = resolve("dist/cli.js");
const SECRET = "s3cret-VALUE-do-not-echo";
const RESUME = "11111111-1111-4111-8111-111111111111";

let root: string;
let configDir: string;
let cwd: string;

beforeEach(() => {
  root = mkdtempSync(join(cliFixtureTmpdir(), "hcn-inspect-json-refusals-"));
  configDir = join(root, "config");
  cwd = join(root, "work");
  mkdirSync(configDir, { recursive: true });
  // A git root stops project-config discovery inside the fixture.
  mkdirSync(join(cwd, ".git"), { recursive: true });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const writeUserConfig = (text: string): void => {
  writeFileSync(join(configDir, "config.json"), text);
};

const hcn = (args: readonly string[]) => {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    encoding: "utf8",
    timeout: 30_000,
    env: {
      HOME: root,
      XDG_CONFIG_HOME: root,
      HCN_CONFIG_DIR: configDir,
      // No harness binaries: every case here refuses before any probe.
      PATH: dirname(process.execPath),
    },
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
};

/** The stream must be exactly the failure and its terminal event. */
const failurePair = (
  stdout: string,
  terminal: "done" | "closed" = "done",
): Record<string, unknown> => {
  const lines = stdout.split("\n").filter((line) => line.length > 0);
  expect(lines, stdout).toHaveLength(2);
  const failure = JSON.parse(lines[0] as string) as Record<string, unknown>;
  const done = JSON.parse(lines[1] as string) as Record<string, unknown>;
  expect(failure.kind).toBe("failure");
  expect(failure.class).toBe("rejected");
  expect(failure.retryable).toBe(false);
  expect(typeof failure.issue).toBe("string");
  const { kind: _kind, ...summary } = failure;
  expect(done).toEqual({ kind: terminal, exitCode: null, cause: "failed", failure: summary });
  return failure;
};

const INSPECT_PATHS: ReadonlyArray<{ readonly name: string; readonly args: readonly string[] }> = [
  { name: "default dump", args: ["inspect", "claude"] },
  { name: "--argv", args: ["inspect", "claude", "--argv", "--prompt", "x"] },
  { name: "--runtime", args: ["inspect", "claude", "--runtime", "--prompt", "x"] },
  {
    name: "--argv session preview",
    args: ["inspect", "claude", "--argv", "--mode", "headless-session"],
  },
  {
    name: "--runtime session",
    args: ["inspect", "claude", "--runtime", "--mode", "headless-session", "--resume", RESUME],
  },
  { name: "--context", args: ["inspect", "claude", "--context", "--prompt", "x"] },
];

describe("config-invalid under --json", () => {
  test.each(INSPECT_PATHS)("$name names the key and scope, never the value", ({ args }) => {
    writeUserConfig(JSON.stringify({ version: 1, claudeConfigDir: `relative/${SECRET}` }));
    const result = hcn([...args, "--json"]);
    expect(result.status, result.stderr).toBe(2);
    const failure = failurePair(result.stdout);
    expect(failure).toMatchObject({
      issue: "config-invalid",
      configKey: "claudeConfigDir",
      configScope: "user",
    });
    expect(failure.message).toContain('config key "claudeConfigDir"');
    expect(result.stdout).not.toContain(SECRET);
    expect(result.stderr).not.toContain(SECRET);
  });

  test("an unknown key is named as configKey", () => {
    writeUserConfig(JSON.stringify({ version: 1, claudeConfigDirr: SECRET }));
    const result = hcn(["inspect", "claude", "--runtime", "--prompt", "x", "--json"]);
    expect(result.status).toBe(2);
    expect(failurePair(result.stdout)).toMatchObject({
      issue: "config-invalid",
      configKey: "claudeConfigDirr",
      configScope: "user",
    });
    expect(result.stdout).not.toContain(SECRET);
  });

  test("a nested key path is named whole", () => {
    writeUserConfig(JSON.stringify({ version: 1, toolMap: { pi: { "web-search": 7 } } }));
    const result = hcn(["inspect", "pi", "--json"]);
    expect(result.status).toBe(2);
    expect(failurePair(result.stdout)).toMatchObject({
      issue: "config-invalid",
      configKey: "toolMap.pi.web-search",
      configScope: "user",
    });
  });

  test("a project config names the project scope", () => {
    mkdirSync(join(cwd, ".hcn"));
    writeFileSync(
      join(cwd, ".hcn", "config.json"),
      JSON.stringify({ version: 1, claudeConfigDir: `/abs/${SECRET}` }),
    );
    const result = hcn(["inspect", "claude", "--argv", "--prompt", "x", "--json"]);
    expect(result.status).toBe(2);
    expect(failurePair(result.stdout)).toMatchObject({
      issue: "config-invalid",
      configKey: "claudeConfigDir",
      configScope: "project",
    });
    expect(result.stdout).not.toContain(SECRET);
  });

  test("a file that is not JSON has a null key and quotes none of its text", () => {
    writeUserConfig(`{"version":1,"model":${SECRET}}`);
    const result = hcn(["inspect", "claude", "--json"]);
    expect(result.status).toBe(2);
    const failure = failurePair(result.stdout);
    expect(failure).toMatchObject({
      issue: "config-invalid",
      configKey: null,
      configScope: "user",
    });
    expect(failure.message).toContain("config is not valid JSON");
    expect(result.stdout).not.toContain("s3cret");
    expect(result.stderr).not.toContain("s3cret");
  });

  test("an unreadable config file has a null key", () => {
    // A directory where the file belongs: the read fails, not the parse.
    mkdirSync(join(configDir, "config.json"));
    const result = hcn(["inspect", "claude", "--argv", "--prompt", "x", "--json"]);
    expect(result.status).toBe(2);
    const failure = failurePair(result.stdout);
    expect(failure).toMatchObject({
      issue: "config-invalid",
      configKey: null,
      configScope: "user",
    });
    expect(failure.message).toContain("cannot read config at");
  });

  test("hcn run reports the same config-invalid refusal", () => {
    writeUserConfig(JSON.stringify({ version: 1, claudeConfigDir: `relative/${SECRET}` }));
    const result = hcn(["run", "claude", "x", "--json"]);
    expect(result.status).toBe(2);
    expect(failurePair(result.stdout)).toMatchObject({
      issue: "config-invalid",
      configKey: "claudeConfigDir",
      configScope: "user",
    });
    expect(result.stdout).not.toContain(SECRET);
  });
});

test("hcn session reports config-invalid and ends with closed", () => {
  writeUserConfig(JSON.stringify({ version: 1, claudeConfigDir: `relative/${SECRET}` }));
  const result = hcn(["session", "claude", "--json"]);
  expect(result.status).toBe(2);
  expect(failurePair(result.stdout, "closed")).toMatchObject({
    issue: "config-invalid",
    configKey: "claudeConfigDir",
    configScope: "user",
  });
  expect(result.stdout).not.toContain(SECRET);
  expect(result.stderr).toBe(
    'config error: config key "claudeConfigDir" must be a non-empty absolute path\n',
  );
});

test.each([
  ["inspect", "claude", "--argv", "--model", "nope", "--prompt", "--json"],
  [
    "inspect",
    "claude",
    "--runtime",
    "--mode",
    "headless-session",
    "--timeout",
    "5",
    "--prompt",
    "--json",
  ],
  ["inspect", "claude", "--context", "--model", "nope", "--prompt", "--json"],
  ["run", "claude", "--model", "nope", "--prompt", "--json"],
])("a prompt whose text is --json does not switch on JSON output: %s", (...args) => {
  const result = hcn(args);
  expect(result.status, result.stderr).toBe(2);
  expect(result.stdout).toBe("");
});

test.each([
  ["--native-settings", "--bogus"],
  ["--native-settings", "--resume"],
  ["--native-settings", "--memory", "--no-memory"],
  // An option missing its value does not swallow the mode flag.
  ["--resume", "--native-settings"],
  ["--model", "--native-settings"],
  // The value form alone, with no bare flag, still selects the mode.
  ["--native-settings=true"],
  ["--native-settings=false"],
])("--native-settings answers unparseable options with its own result: %s", (...modeArgs) => {
  for (const json of [[], ["--json"]]) {
    const result = hcn(["inspect", "codex", ...modeArgs, ...json]);
    expect(result.status).toBe(2);
    expect(JSON.parse(result.stdout)).toEqual({
      harness: "codex",
      reason: "invalid-request",
      status: "unavailable",
      v: 1,
    });
  }
});

// Strict parseArgs refuses `--model --json` as ambiguous instead of reading
// `--json` as the model, so the switch stands; a malformed `--json=<v>` does
// not cancel a bare `--json`. The first three are inspect refusals that now
// write the pair (0.10.4 wrote nothing); the rest already wrote it in 0.10.4.
test.each([
  ["inspect", "claude", "--argv", "--model", "--json"],
  ["inspect", "claude", "--argv", "--json", "--json=false"],
  ["inspect", "claude", "--capabilities", "--mode", "--json"],
  ["inspect", "claude", "--context", "--model", "--json"],
  ["inspect", "nope", "--model", "--json"],
  ["inspect", "--model", "--json"],
  ["run", "claude", "--model", "--json"],
  ["run", "claude", "--cwd", "--json"],
  // ls takes no prompt, so `--prompt --json` is two switches there.
  ["ls", "--prompt", "--json"],
  ["ls", "--model", "--json"],
])("a bare --json beside a valueless or malformed option still asks for JSON: %s", (...args) => {
  const result = hcn(args);
  expect(result.status).toBe(2);
  // The pair only: an `ls` usage failure carries no issue code yet.
  const kinds = result.stdout
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => (JSON.parse(line) as { kind: string }).kind);
  expect(kinds).toEqual(["failure", "done"]);
});

test.each([
  ["inspect", "claude", "--argv", "--bogus", "--json=false"],
  ["inspect", "nope", "--argv", "--prompt", "--json"],
  ["inspect", "claude", "--argv", "--bogus", "--", "--json"],
  ["run", "nope", "--prompt", "--json"],
  ["session", "claude", "--prompt", "--json", "--bogus"],
  ["session", "claude", "--bogus", "--", "--json"],
  ["session", "nope", "--prompt", "--json"],
])(
  "neither --json=<v>, a --json prompt nor a passthrough --json switches on JSON output: %s",
  (...args) => {
    const result = hcn(args);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
  },
);

test("a prompt whose text is --native-approvals attaches no approval evidence", () => {
  const literal = hcn([
    "inspect",
    "claude",
    "--argv",
    "--prompt",
    "--native-approvals",
    "--bogus",
    "--json",
  ]);
  expect(literal.status).toBe(2);
  expect(failurePair(literal.stdout)).not.toHaveProperty("nativeApproval");
  const passthrough = hcn([
    "inspect",
    "claude",
    "--argv",
    "--bogus",
    "--json",
    "--",
    "--native-approvals",
  ]);
  expect(passthrough.status).toBe(2);
  expect(failurePair(passthrough.stdout)).not.toHaveProperty("nativeApproval");
  for (const flagArgs of [
    ["--native-approvals", "--bogus"],
    // An option missing its value does not swallow the flag.
    ["--resume", "--native-approvals"],
  ]) {
    const flag = hcn(["inspect", "claude", "--argv", ...flagArgs, "--json"]);
    expect(flag.status).toBe(2);
    expect(failurePair(flag.stdout)).toHaveProperty("nativeApproval");
  }
});

test("a prompt whose text is --json does not switch a parse failure to JSON", () => {
  const result = hcn(["inspect", "claude", "--argv", "--prompt", "--json", "--bogus"]);
  expect(result.status).toBe(2);
  expect(result.stdout).toBe("");
});

test("a prompt whose text is --native-settings is not the native settings mode", () => {
  const result = hcn([
    "inspect",
    "claude",
    "--argv",
    "--prompt",
    "--native-settings",
    "--bogus",
    "--json",
  ]);
  expect(result.status).toBe(2);
  expect(failurePair(result.stdout).issue).toBe("invalid-option-value");
});

test("an unknown --capabilities mode lists the modes as supported", () => {
  const result = hcn(["inspect", "claude", "--capabilities", "--mode", "bogus", "--json"]);
  expect(failurePair(result.stdout).supported).toEqual([
    "headless-turn",
    "headless-session",
    "interactive",
  ]);
});

describe("config errors without --json are unchanged", () => {
  test.each(INSPECT_PATHS)("$name: stderr prose, empty stdout, exit 2", ({ args }) => {
    writeUserConfig(JSON.stringify({ version: 1, claudeConfigDir: `relative/${SECRET}` }));
    const result = hcn(args);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      'config error: config key "claudeConfigDir" must be a non-empty absolute path\n',
    );
  });
});

const HARNESSES = ["claude", "codex", "pi", "muse", "cursor", "antigravity", "opencode", "grok"];

test("inspect --help documents the --json refusal contract", () => {
  const result = hcn(["inspect", "--help"]);
  expect(result.status).toBe(0);
  // Reflow-proof: compare with line breaks collapsed.
  const help = result.stdout.replace(/\s+/g, " ");
  for (const fact of [
    "With --json, a refusal also writes one failure event with an issue code, then done.",
    "--transcript keeps its own transcript-inspection-error object",
    "--native-settings answers every request for a supported harness with its own result object",
    "issue config-invalid, naming the key in configKey and the file (user or project) in configScope, never the key's value.",
  ])
    expect(help).toContain(fact);
});

const OTHER_REFUSALS: ReadonlyArray<{
  readonly name: string;
  readonly args: readonly string[];
  readonly issue: RefusalIssue;
  readonly stderr: string;
  readonly supported?: readonly string[];
}> = [
  {
    name: "--context outside headless-turn (already a pair at base)",
    args: ["inspect", "claude", "--context", "--mode", "headless-session", "--prompt", "x"],
    issue: "invalid-option-value",
    stderr: "--context supports headless-turn only\n",
  },
  {
    name: "--capabilities with an unknown --mode",
    args: ["inspect", "claude", "--capabilities", "--mode", "bogus"],
    issue: "invalid-option-value",
    stderr: 'invalid --mode "bogus"\nsupported: headless-turn, headless-session, interactive\n',
  },
  {
    name: "--capabilities with --argv",
    args: ["inspect", "claude", "--capabilities", "--argv"],
    issue: "invalid-option-value",
    stderr:
      "--capabilities, --context and --models are mutually exclusive with other inspection modes\n",
  },
  {
    name: "--runtime session without --resume",
    args: ["inspect", "claude", "--runtime", "--mode", "headless-session"],
    issue: "invalid-option-value",
    stderr: "Persistent session runtime inspection requires a valid --resume ID\n",
  },
  {
    // The plain preview accepts the run spawn configuration and the wall
    // clock (ADR 0016); the runtime report keeps its narrower rule.
    name: "--runtime session preview with an unsupported option",
    args: ["inspect", "claude", "--runtime", "--mode", "headless-session", "--timeout", "5"],
    issue: "invalid-option-value",
    stderr: "Unsupported persistent session preview options: timeout\n",
  },
  {
    name: "--argv with an invalid mode",
    args: ["inspect", "claude", "--argv", "--mode", "interactive", "--prompt", "x"],
    issue: "invalid-option-value",
    supported: ["headless-turn", "headless-session"],
    stderr: "invalid argv mode: interactive\nsupported: headless-turn, headless-session\n",
  },
  {
    name: "--argv session preview with a fractional timeout",
    args: ["inspect", "claude", "--argv", "--mode", "headless-session", "--timeout", "1.5"],
    issue: "invalid-option-value",
    stderr:
      'invalid value for option "timeout" (1.5); supported: whole seconds, >= 0 (0 disables) - use a supported value instead\nsupported: whole seconds, >= 0 (0 disables)\n',
  },
  {
    name: "--argv session preview on a harness without a session mode",
    args: ["inspect", "muse", "--argv", "--mode", "headless-session"],
    issue: "no-session-mode",
    stderr: "",
  },
  {
    name: "--models on a harness without stores",
    args: ["inspect", "codex", "--models"],
    issue: "invalid-option-value",
    stderr: "--models is supported for pi only; codex has no installed-model stores\n",
  },
  {
    name: "--native-settings-fingerprint without --argv or --runtime",
    args: ["inspect", "claude", "--native-settings-fingerprint", "abc"],
    issue: "invalid-option-value",
    stderr: "--native-settings-fingerprint requires --argv or --runtime for inspection\n",
  },
  {
    name: "--argv session preview with a malformed --resume id",
    args: ["inspect", "claude", "--argv", "--mode", "headless-session", "--resume", "bogus"],
    issue: "invalid-option-value",
    stderr:
      '--resume "bogus" is not a claude session id\nsupported: a session id matching /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i\n',
  },
  {
    name: "--runtime with --mode interactive",
    args: ["inspect", "claude", "--runtime", "--mode", "interactive", "--prompt", "x"],
    issue: "invalid-option-value",
    stderr: "",
  },
  {
    name: "--runtime with an unknown --mode",
    args: ["inspect", "claude", "--runtime", "--mode", "weird", "--prompt", "x"],
    issue: "invalid-option-value",
    stderr: "",
  },
  {
    name: "an unknown flag",
    args: ["inspect", "claude", "--argv", "--bogus-flag"],
    issue: "invalid-option-value",
    stderr: "",
  },
  {
    name: "a missing harness",
    args: ["inspect"],
    issue: "invalid-option-value",
    supported: HARNESSES,
    stderr:
      "inspect requires <harness>; supported: claude, codex, pi, muse, cursor, antigravity, opencode, grok\n",
  },
  {
    name: "an unknown harness",
    args: ["inspect", "nope"],
    issue: "unsupported-option",
    supported: HARNESSES,
    stderr:
      'unknown harness "nope"; supported: claude, codex, pi, muse, cursor, antigravity, opencode, grok\n',
  },
];

describe("other inspect refusals", () => {
  test.each(OTHER_REFUSALS)(
    "$name: one failure with its issue under --json",
    ({ args, issue, supported }) => {
      const result = hcn([...args, "--json"]);
      expect(result.status, result.stderr).toBe(2);
      const failure = failurePair(result.stdout);
      expect(failure.issue).toBe(issue);
      if (supported !== undefined) expect(failure.supported).toEqual(supported);
    },
  );

  test.each(OTHER_REFUSALS)("$name: unchanged without --json", ({ args, stderr }) => {
    const result = hcn(args);
    expect(result.status, result.stderr).toBe(2);
    expect(result.stdout).toBe("");
    if (stderr !== "") expect(result.stderr).toBe(stderr);
    else expect(result.stderr.length).toBeGreaterThan(0);
  });
});
