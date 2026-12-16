/**
 * `hcn session codex --closed` through the built CLI: the preview and the
 * launch spawn the same closed argv, the launch writes the closed catalog
 * copy under hcn's state directory and spawns in the empty working
 * directory with the empty home and the dedicated CODEX_HOME, and every
 * unsafe setup, a resume of any kind included, refuses before any spawn.
 *
 * Synthetic processes: the fake codex prints a synthetic catalog for
 * `debug models --bundled` and, as the session peer, records its argv, the
 * two env values and the catalog copy it was pointed at. They prove what
 * hcn hands codex, not what codex loads (verified live in
 * .evidence/codex-closed-session/).
 */
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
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
  /** An entry left in the closed session's home or working directory, or
   * a file where the working directory goes. */
  readonly leftover?: "home" | "work" | "work-file";
  /** The dedicated home's session store is a link into ~/.codex. */
  readonly linkedStore?: boolean;
  /** hcn's closed-session directory is a link out of the state directory. */
  readonly linkedClosedRoot?: string;
  /** hcn's user config file. */
  readonly userConfig?: Record<string, unknown>;
  readonly env?: Record<string, string>;
  /** Runs while the fixture root still exists, after the CLI child exited
   * (see CliFixtureOptions.teardown). */
  readonly teardown?: (root: string) => void;
}

/** The command ledger's lines under the fixture's state directory. */
const ledgerLines = (root: string): Array<Record<string, unknown>> =>
  readFileSync(join(root, "state", "commands.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Record<string, unknown>);

const run = (runtime: string, args: readonly string[], setup: Setup = {}): CliFixtureRun =>
  runCliFixture(runtime, args, {
    binaries: ["codex"],
    env: {
      ...(setup.codexHome === null ? {} : { CODEX_HOME: setup.codexHome ?? DEDICATED }),
      ...setup.env,
    },
    teardown: setup.teardown,
    setup: (root) => {
      writeFileSync(join(root, "bin", "codex"), FAKE_CODEX, { mode: 0o755 });
      mkdirSync(join(root, DEDICATED), { recursive: true });
      mkdirSync(join(root, ".codex"), { recursive: true });
      for (const name of setup.dedicatedFiles ?? []) {
        writeFileSync(join(root, DEDICATED, name), "");
      }
      if (setup.store !== undefined) {
        writeCodexRollout(
          join(root, setup.store === "dedicated" ? DEDICATED : ".codex"),
          SESSION_ID,
        );
      }
      if (setup.linkedStore === true) {
        mkdirSync(join(root, ".codex", "sessions"), { recursive: true });
        symlinkSync(join(root, ".codex", "sessions"), join(root, DEDICATED, "sessions"));
      }
      if (setup.linkedClosedRoot !== undefined) {
        const state = join(root, setup.linkedClosedRoot);
        mkdirSync(state, { recursive: true });
        mkdirSync(join(root, "elsewhere"), { recursive: true });
        symlinkSync(join(root, "elsewhere"), join(state, "closed-session"));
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
  for (const id of [[], ["--session-id", SESSION_ID]]) {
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
      const launch = run(runtime, ["session", "codex", "--json", ...options]);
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
        'instructions="Be brief."',
      ]);
      expect(preview.stderr).toMatch(
        /env: HOME=.+\/state\/closed-session\/codex\/home CODEX_HOME=.+\/dedicated/,
      );
      expect(preview.stderr).toMatch(/cwd: .+\/state\/closed-session\/codex\/work\n/);
      // The catalog line names what the closed copy overrides (issue #592),
      // and the copy the launch wrote carries exactly that on every entry.
      const catalogLine = /^catalog: (.+)$/m.exec(preview.stderr)?.[1];
      expect(catalogLine).toBe(
        '{"tool_mode":"direct","multi_agent_version":"disabled","experimental_supported_tools":[],"apply_patch_tool_type":null,"supports_search_tool":false}',
      );
      const overrides = JSON.parse(catalogLine ?? "{}") as Record<string, unknown>;
      for (const model of facts.catalog?.models ?? []) expect(model).toMatchObject(overrides);
      expect(facts.HOME).toMatch(/\/state\/closed-session\/codex\/home$/);
      expect(facts.cwd).toMatch(/\/state\/closed-session\/codex\/work$/);
      expect(facts.CODEX_HOME).toMatch(/\/dedicated$/);
      // A closed launch always starts a fresh thread.
      const open = requests.find((r) => r.method?.startsWith("thread/"));
      expect(open).toMatchObject({ method: "thread/start", params: {} });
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
      "a resume of a thread in the dedicated home",
      ["--resume", SESSION_ID],
      { store: "dedicated" },
      "--closed starts a fresh thread and takes no --resume:",
    ],
    [
      "a resume whose session is only in the operator's ~/.codex",
      ["--resume", SESSION_ID],
      { store: "operator" },
      "--closed starts a fresh thread and takes no --resume:",
    ],
    [
      "a resume of the most recent thread",
      ["--resume-last"],
      {},
      "--closed starts a fresh thread and takes no --resume-last:",
    ],
    [
      "a session id naming a thread the dedicated home holds",
      ["--session-id", SESSION_ID],
      { store: "dedicated" },
      `--session-id ${SESSION_ID} names a codex thread in the dedicated home's session store`,
    ],
    // Closed conflicts come before the option beside them is validated.
    ["an unregistered skill", ["--skills", "nosuch"], {}, "--closed decides --skills"],
    [
      "a resume beside native approvals",
      ["--resume-last", "--native-approvals"],
      {},
      "--closed starts a fresh thread and takes no --resume-last:",
    ],
    ["native approvals", ["--native-approvals"], {}, "--closed decides --native-approvals"],
    ["memory on", ["--memory"], {}, "--memory"],
    ["a tool grant", ["--tools", "read"], {}, "--tools"],
    ["a native tail", ["--", "--enable", "shell_tool"], {}, "native tail"],
    // The native tail is a closed conflict, refused before the sandbox
    // option beside it is checked against the closed launch's access.
    [
      "a native tail beside a sandbox",
      ["--sandbox", "read-only", "--", "-c", "model=fixture"],
      {},
      "native tail",
    ],
    ["a failing catalog source", [], { env: { FAKE_CATALOG_FAIL: "1" } }, "exited 3"],
  ])(`${runtime}: %s refuses before the session spawns`, (_name, extra, setup, detail) => {
    const result = run(runtime, ["session", "codex", "--json", "--closed", ...extra], setup);
    expect(result.status, result.stderr).toBe(2);
    expect(result.spawned).toBe(false);
    expect(result.events[0]).toMatchObject({
      kind: "failure",
      class: "rejected",
      option: "closed",
    });
    expect(result.events.at(-1)).toMatchObject({ kind: "closed", cause: "failed" });
    expect(result.stderr).toContain(detail);
  });

  test(`${runtime}: without --json a closed conflict still names --closed first`, () => {
    const result = run(runtime, [
      "session",
      "codex",
      "--closed",
      "--resume-last",
      "--native-approvals",
    ]);
    expect(result.status, result.stderr).toBe(2);
    expect(result.spawned).toBe(false);
    expect(result.stderr).toContain("--closed starts a fresh thread and takes no --resume-last:");
    expect(result.stderr).not.toContain("--native-approvals needs --json");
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
    ["--resume", SESSION_ID],
    ["--resume-last"],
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

  test(`${runtime}: a closed overlap refusal writes no ledger line into the dedicated home (issue #581)`, () => {
    let stateExists = true;
    const result = run(runtime, ["session", "codex", "--json", "--closed"], {
      env: { HCN_STATE_DIR: `${DEDICATED}/state` },
      teardown: (root) => {
        stateExists = existsSync(join(root, DEDICATED, "state"));
      },
    });
    expect(result.status, result.stderr).toBe(2);
    expect(result.spawned).toBe(false);
    expect(result.stderr).toContain("overlap");
    expect(stateExists).toBe(false);
  });

  test(`${runtime}: a state directory in the home refuses though its closed root links out (issue #581)`, () => {
    let ledger = true;
    const result = run(runtime, ["session", "codex", "--json", "--closed"], {
      env: { HCN_STATE_DIR: `${DEDICATED}/state`, FAKE_CATALOG_FAIL: "1" },
      linkedClosedRoot: `${DEDICATED}/state`,
      teardown: (root) => {
        ledger = existsSync(join(root, DEDICATED, "state", "commands.jsonl"));
      },
    });
    expect(result.status, result.stderr).toBe(2);
    expect(result.spawned).toBe(false);
    expect(result.stderr).toContain("state directory");
    expect(result.events[0]).toMatchObject({ kind: "failure", option: "closed" });
    expect(ledger).toBe(false);
  });

  test(`${runtime}: a prompt whose text is --closed is a plain session with both ledger lines`, () => {
    let lines: Array<Record<string, unknown>> = [];
    const result = run(runtime, ["session", "codex", "--json", "--prompt", "--closed"], {
      teardown: (root) => {
        lines = ledgerLines(root);
      },
    });
    expect(result.spawned, result.stderr).toBe(true);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ event: "start", command: "session" });
  });

  test(`${runtime}: a closed launch that refuses after its checks still writes both ledger lines`, () => {
    let lines: Array<Record<string, unknown>> = [];
    const result = run(runtime, ["session", "codex", "--json", "--closed"], {
      env: { FAKE_CATALOG_FAIL: "1" },
      teardown: (root) => {
        lines = ledgerLines(root);
      },
    });
    expect(result.status, result.stderr).toBe(2);
    expect(result.stderr).toContain("exited 3");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ event: "start", command: "session" });
    expect(lines[1]).toMatchObject({ event: "end", exit: 2, ok: false });
  });

  test(`${runtime}: a plain session still writes both ledger lines`, () => {
    let lines: Array<Record<string, unknown>> = [];
    const result = run(runtime, ["session", "codex", "--json"], {
      teardown: (root) => {
        lines = ledgerLines(root);
      },
    });
    expect(result.spawned, result.stderr).toBe(true);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ event: "start", command: "session" });
    expect(lines[1]).toMatchObject({ event: "end", exit: result.status, ok: result.status === 0 });
  });

  test(`${runtime}: another command still writes both ledger lines`, () => {
    let lines: Array<Record<string, unknown>> = [];
    const result = run(runtime, ["inspect", "codex", "--argv", "--mode", "headless-session"], {
      teardown: (root) => {
        lines = ledgerLines(root);
      },
    });
    expect(result.status, result.stderr).toBe(0);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ event: "start", command: "inspect" });
    expect(lines[1]).toMatchObject({ event: "end", exit: 0, ok: true });
  });
}
