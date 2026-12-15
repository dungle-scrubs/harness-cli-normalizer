/**
 * `hcn session codex --closed` through the built CLI: the preview and the
 * launch spawn the same closed argv, the launch writes the closed catalog
 * copy under hcn's state directory and spawns in the empty working
 * directory with the empty home and the dedicated CODEX_HOME, a resume
 * looks for the session in the dedicated home, and every unsafe setup
 * refuses before any spawn.
 *
 * Synthetic processes: the fake codex prints a synthetic catalog for
 * `debug models --bundled` and, as the session peer, records its argv, the
 * two env values and the catalog copy it was pointed at. They prove what
 * hcn hands codex, not what codex loads (verified live in
 * .evidence/codex-closed-session/).
 */
import { mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  type CliFixtureRun,
  runCliFixture,
  runtimes,
  writeCodexRollout,
} from "./session-fixture.js";

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const DEDICATED = "dedicated";
const MARK = "#hcn-test:";
const STDIN_MARK = "#hcn-stdin:";

const FAKE_CODEX = `#!${process.execPath}
const fs = require("node:fs");
if (process.argv.includes("debug")) {
  if (process.env.FAKE_CATALOG_FAIL === "1") process.exit(3);
  process.stdout.write(JSON.stringify({ models: [{
    slug: "fixture-model", display_name: "Fixture", context_window: 1000,
    tool_mode: "code_mode_only", multi_agent_version: "v2",
    experimental_supported_tools: ["clock"], apply_patch_tool_type: "freeform",
    supports_search_tool: true,
  }] }));
  process.exit(0);
}
const argv = process.argv.slice();
const at = argv.findIndex((t) => t.startsWith("model_catalog_json="));
const path = at === -1 ? null : JSON.parse(argv[at].slice("model_catalog_json=".length));
argv.push(${JSON.stringify(MARK)} + JSON.stringify({
  HOME: process.env.HOME,
  CODEX_HOME: process.env.CODEX_HOME,
  cwd: process.cwd(),
  catalog: path === null ? null : JSON.parse(fs.readFileSync(path, "utf8")),
}));
fs.writeFileSync(process.env.HCN_TEST_ARGV_CAPTURE, JSON.stringify(argv));
let input = "";
process.stdin.on("data", (chunk) => { input += chunk; });
process.stdin.on("end", () => {
  argv.push(${JSON.stringify(STDIN_MARK)} + input);
  fs.writeFileSync(process.env.HCN_TEST_ARGV_CAPTURE, JSON.stringify(argv));
  process.exit(0);
});
`;

interface Setup {
  readonly codexHome?: string | null;
  readonly dedicatedFiles?: readonly string[];
  /** Where a rollout for SESSION_ID exists: the dedicated home, or only
   * the operator's own ~/.codex. */
  readonly store?: "dedicated" | "operator";
  /** Where the stored thread started: the closed working directory
   * (default), or the fixture root. */
  readonly startedIn?: "closed" | "elsewhere";
  /** The stored thread recorded tools (it ran in the closed working
   * directory, but not closed). */
  readonly recordedTools?: boolean;
  /** The dedicated rollout is a link to one in ~/.codex, or a link to
   * nothing. */
  readonly rolloutLink?: "operator" | "dangling";
  /** An entry left in the closed session's home or working directory, or
   * a file where the working directory goes. */
  readonly leftover?: "home" | "work" | "work-file";
  /** The dedicated home's session store is a link into ~/.codex. */
  readonly linkedStore?: boolean;
  /** hcn's user config file. */
  readonly userConfig?: Record<string, unknown>;
  readonly env?: Record<string, string>;
}

const run = (runtime: string, args: readonly string[], setup: Setup = {}): CliFixtureRun =>
  runCliFixture(runtime, args, {
    binaries: ["codex"],
    env: {
      ...(setup.codexHome === null ? {} : { CODEX_HOME: setup.codexHome ?? DEDICATED }),
      ...setup.env,
    },
    setup: (root) => {
      writeFileSync(join(root, "bin", "codex"), FAKE_CODEX, { mode: 0o755 });
      mkdirSync(join(root, DEDICATED), { recursive: true });
      mkdirSync(join(root, ".codex"), { recursive: true });
      for (const name of setup.dedicatedFiles ?? []) {
        writeFileSync(join(root, DEDICATED, name), "");
      }
      if (setup.store !== undefined) {
        const real = realpathSync(root);
        const path = writeCodexRollout(
          join(root, setup.store === "dedicated" ? DEDICATED : ".codex"),
          SESSION_ID,
          {
            startedIn:
              setup.startedIn === "elsewhere"
                ? real
                : join(real, "state", "closed-session", "codex", "work"),
            ...(setup.recordedTools === true ? { tools: true } : {}),
          },
        );
        if (setup.rolloutLink !== undefined) {
          // The operator's copy of the same closed-looking thread.
          const target =
            setup.rolloutLink === "operator"
              ? writeCodexRollout(join(root, ".codex"), SESSION_ID, {
                  startedIn: join(real, "state", "closed-session", "codex", "work"),
                })
              : join(root, "nowhere.jsonl");
          rmSync(path);
          symlinkSync(target, path);
        }
      }
      if (setup.linkedStore === true) {
        mkdirSync(join(root, ".codex", "sessions"), { recursive: true });
        symlinkSync(join(root, ".codex", "sessions"), join(root, DEDICATED, "sessions"));
      }
      if (setup.userConfig !== undefined) {
        mkdirSync(join(root, "hcn"), { recursive: true });
        writeFileSync(join(root, "hcn", "config.json"), JSON.stringify(setup.userConfig));
      }
      if (setup.leftover === "work-file") {
        mkdirSync(join(root, "state", "closed-session", "codex"), { recursive: true });
        writeFileSync(join(root, "state", "closed-session", "codex", "work"), "");
      } else if (setup.leftover !== undefined) {
        const directory = join(root, "state", "closed-session", "codex", setup.leftover);
        mkdirSync(directory, { recursive: true });
        writeFileSync(join(directory, ".profile"), "");
      }
    },
  });

/** The spawned argv after the interpreter and script, and the recorded facts. */
const spawnOf = (result: CliFixtureRun) => {
  const raw = result.argv ?? [];
  const facts = raw.find((t) => t.startsWith(MARK));
  const input = raw.find((t) => t.startsWith(STDIN_MARK))?.slice(STDIN_MARK.length) ?? "";
  return {
    argv: [
      "codex",
      ...raw.slice(2).filter((t) => !t.startsWith(MARK) && !t.startsWith(STDIN_MARK)),
    ],
    /** The JSON-RPC requests hcn wrote to the peer, by method. */
    requests: input
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => JSON.parse(line) as { method?: string; params?: Record<string, unknown> }),
    facts: JSON.parse((facts ?? `${MARK}{}`).slice(MARK.length)) as {
      HOME?: string;
      CODEX_HOME?: string;
      cwd?: string;
      catalog?: { models: Record<string, unknown>[] };
    },
  };
};

const CLOSED_FLAGS = [
  "--disable",
  "memories",
  ...[
    "plugins",
    "hooks",
    "apps",
    "shell_tool",
    "unified_exec",
    "image_generation",
    "view_image",
    "multi_agent",
    "multi_agent_v2",
    "sleep_tool",
    "goals",
    "browser_use",
    "computer_use",
    "tool_suggest",
    "code_mode",
    "code_mode_host",
    "in_app_browser",
    "default_mode_request_user_input",
    "model_catalog_lookup",
    "model_catalog_in_context",
    "shell_snapshot",
  ].flatMap((feature) => ["--disable", feature]),
  "--enable",
  "skip_host_skill_discovery",
  ...[
    'web_search="disabled"',
    "project_doc_max_bytes=0",
    "include_permissions_instructions=false",
    "include_apps_instructions=false",
    "include_collaboration_mode_instructions=false",
    "include_environment_context=false",
    "skills.include_instructions=false",
    "skills.bundled.enabled=false",
    "tools.experimental_request_user_input={enabled=false}",
    'approval_policy="never"',
    'sandbox_mode="read-only"',
    "project_root_markers=[]",
  ].flatMap((setting) => ["-c", setting]),
];

for (const runtime of runtimes) {
  for (const id of [[], ["--session-id", SESSION_ID], ["--resume", SESSION_ID]]) {
    test(`${runtime}: closed launch ${id[0] ?? "(fresh)"} matches its preview and closes the catalog`, () => {
      const options = ["--closed", "--system-prompt", "Be brief.", ...id];
      const preview = run(runtime, [
        "inspect",
        "codex",
        "--argv",
        "--mode",
        "headless-session",
        ...options,
      ]);
      expect(preview.status, preview.stderr).toBe(0);
      const previewed = JSON.parse(preview.stdout) as string[];
      const launch = run(runtime, ["session", "codex", "--json", ...options], {
        ...(id[0] === "--resume" ? { store: "dedicated" as const } : {}),
      });
      expect(launch.spawned, launch.stderr).toBe(true);
      const { argv, facts, requests } = spawnOf(launch);
      // The fixture root differs per run; compare everything below it.
      const rooted = (tokens: readonly string[]) =>
        tokens.map((t) => t.replace(/"[^"]*\/state\/closed-session\//, '"<state>/closed-session/'));
      expect(rooted(argv)).toEqual(rooted(previewed));
      expect(rooted(argv)).toEqual([
        "codex",
        "app-server",
        ...CLOSED_FLAGS,
        "-c",
        'model_catalog_json="<state>/closed-session/codex/catalog.json"',
        "-c",
        "instructions=Be brief.",
      ]);
      expect(preview.stderr).toMatch(
        /env: HOME=.+\/state\/closed-session\/codex\/home CODEX_HOME=.+\/dedicated/,
      );
      expect(preview.stderr).toMatch(/cwd: .+\/state\/closed-session\/codex\/work\n/);
      expect(facts.HOME).toMatch(/\/state\/closed-session\/codex\/home$/);
      expect(facts.cwd).toMatch(/\/state\/closed-session\/codex\/work$/);
      expect(facts.CODEX_HOME).toMatch(/\/dedicated$/);
      // A resume names the closed settings and working directory: the
      // native resume otherwise restores the thread's saved ones.
      const open = requests.find((r) => r.method?.startsWith("thread/"));
      expect(open).toMatchObject(
        id[0] === "--resume"
          ? {
              method: "thread/resume",
              params: {
                threadId: SESSION_ID,
                cwd: facts.cwd,
                approvalPolicy: "never",
                sandbox: "read-only",
              },
            }
          : { method: "thread/start", params: {} },
      );
      expect(facts.catalog?.models).toEqual([
        {
          slug: "fixture-model",
          display_name: "Fixture",
          context_window: 1000,
          tool_mode: "direct",
          multi_agent_version: "disabled",
          experimental_supported_tools: [],
          apply_patch_tool_type: null,
          supports_search_tool: false,
        },
      ]);
    });
  }

  test.each<[string, readonly string[], Setup, string]>([
    ["CODEX_HOME unset", [], { codexHome: null }, "is not set"],
    ["CODEX_HOME the default", [], { codexHome: ".codex" }, "is the default"],
    ["CODEX_HOME missing", [], { codexHome: "absent" }, "existing directory"],
    ["AGENTS.md in the home", [], { dedicatedFiles: ["AGENTS.md"] }, "holds AGENTS.md"],
    ["config.toml in the home", [], { dedicatedFiles: ["config.toml"] }, "holds config.toml"],
    ["hooks.json in the home", [], { dedicatedFiles: ["hooks.json"] }, "holds hooks.json"],
    [
      "AGENTS.override.md in the home",
      [],
      { dedicatedFiles: ["AGENTS.override.md"] },
      "holds AGENTS.override.md",
    ],
    [
      "hcn's state inside the home",
      [],
      { env: { HCN_STATE_DIR: `${DEDICATED}/state` } },
      "overlap",
    ],
    [
      "a session store linked into ~/.codex",
      [],
      { linkedStore: true },
      "lies in the default ~/.codex",
    ],
    ["a leftover in the closed home", [], { leftover: "home" }, "is not empty (.profile)"],
    ["a leftover in the working directory", [], { leftover: "work" }, "is not empty (.profile)"],
    [
      "a file where the working directory goes",
      [],
      { leftover: "work-file" },
      "is not a directory hcn can use",
    ],
    ["a working directory", ["--cwd", "."], {}, "--closed decides --cwd"],
    ["an empty skills selection", ["--skills="], {}, "--closed decides --skills"],
    [
      "a resume whose session is only in the operator's ~/.codex",
      ["--resume", SESSION_ID],
      { store: "operator" },
      `no codex session ${SESSION_ID} found`,
    ],
    [
      "a resume of a thread that started outside the closed working directory",
      ["--resume", SESSION_ID],
      { store: "dedicated", startedIn: "elsewhere" },
      "did not run closed: it started in",
    ],
    [
      "a resume of a thread that recorded tools in the closed working directory",
      ["--resume", SESSION_ID],
      { store: "dedicated", recordedTools: true },
      "did not run closed: it recorded tools",
    ],
    [
      "a resume whose rollout links into ~/.codex",
      ["--resume", SESSION_ID],
      { store: "dedicated", rolloutLink: "operator" },
      "could not read",
    ],
    [
      "a resume whose rollout links to nothing",
      ["--resume", SESSION_ID],
      { store: "dedicated", rolloutLink: "dangling" },
      "could not read",
    ],
    ["memory on", ["--memory"], {}, "--memory"],
    ["a tool grant", ["--tools", "read"], {}, "--tools"],
    ["a native tail", ["--", "--enable", "shell_tool"], {}, "native tail"],
    ["a failing catalog source", [], { env: { FAKE_CATALOG_FAIL: "1" } }, "exited 3"],
  ])(`${runtime}: %s refuses before the session spawns`, (_name, extra, setup, detail) => {
    const result = run(runtime, ["session", "codex", "--json", "--closed", ...extra], setup);
    expect(result.status, result.stderr).toBe(2);
    expect(result.spawned).toBe(false);
    expect(result.events[0]).toMatchObject({ kind: "failure", class: "rejected" });
    expect(result.events.at(-1)).toMatchObject({ kind: "closed", cause: "failed" });
    expect(result.stderr).toContain(detail);
  });

  test(`${runtime}: a harness with no closed launch refuses --closed`, () => {
    const result = runCliFixture(runtime, ["session", "pi", "--json", "--closed"]);
    expect(result.status).toBe(2);
    expect(result.spawned).toBe(false);
    expect(result.stderr).toContain("supported: codex");
  });

  test(`${runtime}: a user config with memory on leaves a closed launch memory off`, () => {
    const setup = { userConfig: { version: 1, memory: true } };
    const preview = run(
      runtime,
      ["inspect", "codex", "--argv", "--mode", "headless-session", "--closed"],
      setup,
    );
    expect(preview.status, preview.stderr).toBe(0);
    expect((JSON.parse(preview.stdout) as string[]).slice(2, 4)).toEqual(["--disable", "memories"]);
    const launch = run(runtime, ["session", "codex", "--json", "--closed"], setup);
    expect(launch.spawned, launch.stderr).toBe(true);
    expect(spawnOf(launch).argv.slice(2, 4)).toEqual(["--disable", "memories"]);
  });

  test(`${runtime}: the runtime inspection refuses --closed`, () => {
    const result = run(runtime, [
      "inspect",
      "codex",
      "--mode",
      "headless-session",
      "--runtime",
      "--resume",
      SESSION_ID,
      "--closed",
    ]);
    expect(result.status).toBe(2);
    // The closed launch's own refusal, not the parser's unknown-flag error.
    expect(result.stderr).toContain("a closed launch spawns only from hcn session");
  });

  test.each([
    ["--skills", "demo"],
    ["--skills="],
    ["--cwd", "."],
    ["--native-approvals"],
    ["--", "-c", "model=fixture"],
  ])(`${runtime}: the closed preview refuses %s as a closed refusal`, (...flag) => {
    const result = run(runtime, [
      "inspect",
      "codex",
      "--argv",
      "--json",
      "--mode",
      "headless-session",
      "--closed",
      ...flag,
    ]);
    expect(result.status).toBe(2);
    expect(result.events[0]).toMatchObject({ kind: "failure", option: "closed" });
  });
}
