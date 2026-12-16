/** The closed text-only session's pure renders (`hcn session --closed`). */
import { describe, expect, test } from "vitest";
import { buildSessionArgv, type SessionOptions } from "../../src/interpretation/argv.js";
import {
  assertClosedDirectoriesEmpty,
  assertClosedFlagsAlone,
  assertClosedFresh,
  assertDedicatedHome,
  assertNoHostConfig,
  closedSessionEnv,
  closeModelCatalog,
  refuseClosedExistingThread,
  renderClosedSession,
} from "../../src/interpretation/closed-session.js";
import { ArgvRefusalError } from "../../src/interpretation/refusal.js";
import { claudeCode } from "../../src/knowledge/claude-code.js";
import { codexCli } from "../../src/knowledge/codex.js";
import { piCli } from "../../src/knowledge/pi.js";

const sid = "eb04301d-8756-4a8b-ae3e-aac0e71f7265";
const catalog = "/state/closed-session/codex/catalog.json";

const refuse = (fn: () => unknown): ArgvRefusalError => {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(ArgvRefusalError);
    return err as ArgvRefusalError;
  }
  throw new Error("expected an ArgvRefusalError");
};

/** A native entry with every field the closed copy overrides set open. */
const openEntry = (slug: string) => ({
  slug,
  display_name: slug.toUpperCase(),
  context_window: 500000,
  tool_mode: "code_mode_only",
  multi_agent_version: "v2",
  experimental_supported_tools: ["clock", "request_user_input_async"],
  apply_patch_tool_type: "freeform",
  supports_search_tool: true,
});

describe("closeModelCatalog", () => {
  test("every entry gets the closed tool fields; every other field and key stays native", () => {
    const printed = JSON.stringify({ fetched: "x", models: [openEntry("a"), openEntry("b")] });
    const closed = JSON.parse(closeModelCatalog(codexCli, printed));
    expect(closed.fetched).toBe("x");
    expect(closed.models).toHaveLength(2);
    for (const [i, slug] of ["a", "b"].entries()) {
      expect(closed.models[i]).toEqual({
        slug,
        display_name: slug.toUpperCase(),
        context_window: 500000,
        tool_mode: "direct",
        multi_agent_version: "disabled",
        experimental_supported_tools: [],
        apply_patch_tool_type: null,
        supports_search_tool: false,
      });
    }
  });

  test("a native number keeps its native text", () => {
    const printed = '{"models":[{"slug":"a","context_window":9007199254740993,"price":1.50}]}';
    const closed = closeModelCatalog(codexCli, printed);
    expect(closed).toContain('"context_window":9007199254740993');
    expect(closed).toContain('"price":1.50');
  });

  test.each([
    ["not JSON", "models:"],
    ["not an object", "[1]"],
    ["no models list", "{}"],
    ["an empty models list", '{"models":[]}'],
    ["a non-object entry", '{"models":["a"]}'],
  ])("a catalog that is %s refuses instead of launching open", (_name, printed) => {
    const err = refuse(() => closeModelCatalog(codexCli, printed));
    expect(err.issue).toBe("invalid-option-value");
    expect(err.option).toBe("closed");
  });

  test("a harness with no closed launch refuses", () => {
    const err = refuse(() => closeModelCatalog(piCli, '{"models":[{}]}'));
    expect(err.issue).toBe("unsupported-option");
    expect(err.supported).toEqual(["codex"]);
  });
});

describe("renderClosedSession and closedSessionEnv", () => {
  test("the catalog copy rides last, as a config override", () => {
    const tokens = renderClosedSession(codexCli, { catalog });
    expect(tokens.slice(-2)).toEqual(["-c", `model_catalog_json="${catalog}"`]);
    expect(tokens.slice(0, -2)).toEqual(codexCli.sessionMode?.closed?.flags);
  });

  test("the env names the empty home and the dedicated state directory", () => {
    expect(closedSessionEnv(codexCli, { home: "/state/home", dedicatedHome: "/d" })).toEqual({
      HOME: "/state/home",
      CODEX_HOME: "/d",
    });
  });
});

describe("assertDedicatedHome", () => {
  const ok = {
    value: "/d",
    resolved: "/d",
    defaultResolved: "/u/.codex",
    present: [],
    closedRoot: "/state/closed-session/codex",
    stateDir: "/state",
  };

  test("a dedicated directory holding none of the forbidden entries passes", () => {
    expect(() => assertDedicatedHome(codexCli, ok)).not.toThrow();
  });

  test.each([
    ["unset", { value: undefined, resolved: undefined }, "is not set"],
    ["empty", { value: "", resolved: undefined }, "is not set"],
    ["missing", { value: "/gone", resolved: undefined }, "does not name an existing directory"],
    ["the default", { value: "/u/.codex/", resolved: "/u/.codex/" }, "is the default"],
    ["holding AGENTS.md", { present: ["AGENTS.md"] }, "holds AGENTS.md"],
    ["holding config.toml", { present: ["config.toml", "hooks.json"] }, "config.toml, hooks.json"],
    ["holding hcn's closed files", { closedRoot: "/d/state/closed-session/codex" }, "overlap"],
    ["inside hcn's closed files", { value: "/s/x", resolved: "/s/x", closedRoot: "/s" }, "overlap"],
    [
      "holding hcn's state directory, its closed root linked out",
      { stateDir: "/d/state", closedRoot: "/elsewhere/codex" },
      "holds hcn's state directory /d/state",
    ],
    [
      "holding hcn's state directory by identity alone",
      {
        stateDir: "/D/state",
        closedRoot: "/elsewhere/codex",
        identities: {
          closedRootChain: [],
          home: { dev: 1, ino: 7 },
          homeChain: [{ dev: 1, ino: 7 }],
          stateDirChain: [
            { dev: 1, ino: 9 },
            { dev: 1, ino: 7 },
          ],
        },
      },
      "holds hcn's state directory",
    ],
    [
      "holding a session store linked into the default",
      { storeResolved: "/u/.codex/sessions" },
      "lies in the default ~/.codex",
    ],
  ])("a home that is %s refuses", (_name, facts, detail) => {
    const err = refuse(() => assertDedicatedHome(codexCli, { ...ok, ...facts }));
    expect(err.option).toBe("closed");
    expect(err.message).toContain(detail);
  });
});

test("a session store of its own passes", () => {
  expect(() =>
    assertDedicatedHome(codexCli, {
      value: "/d",
      resolved: "/d",
      defaultResolved: "/u/.codex",
      present: [],
      closedRoot: "/state/closed-session/codex",
      stateDir: "/state",
      storeResolved: "/d/sessions",
    }),
  ).not.toThrow();
});

describe("assertNoHostConfig", () => {
  test("codex names the system, legacy managed and managed-preference paths", () => {
    expect(codexCli.sessionMode?.closed?.hostConfig).toEqual([
      "/etc/codex/config.toml",
      "/etc/codex/requirements.toml",
      "/etc/codex/managed_config.toml",
      "/Library/Managed Preferences/com.openai.codex.plist",
      "/Library/Managed Preferences/{user}/com.openai.codex.plist",
    ]);
    expect(codexCli.sessionMode?.closed?.managedPreferences).toEqual({
      domain: "com.openai.codex",
      keys: ["config_toml_base64", "requirements_toml_base64"],
    });
  });

  test("a host with none of them passes", () => {
    expect(() =>
      assertNoHostConfig(codexCli, { present: [], unchecked: [], forced: [] }),
    ).not.toThrow();
  });

  test.each([
    [
      { present: ["/etc/codex/config.toml"], unchecked: [], forced: [] },
      "/etc/codex/config.toml exists;",
    ],
    [
      {
        present: [],
        unchecked: ["/Library/Managed Preferences/{user}/com.openai.codex.plist"],
        forced: [],
      },
      "/Library/Managed Preferences/{user}/com.openai.codex.plist could not be checked;",
    ],
    [
      {
        present: ["/etc/codex/requirements.toml"],
        unchecked: ["/etc/codex/config.toml"],
        forced: [],
      },
      "/etc/codex/requirements.toml exists; /etc/codex/config.toml could not be checked;",
    ],
    [
      { present: [], unchecked: [], forced: ["requirements_toml_base64"] },
      "managed preferences force com.openai.codex requirements_toml_base64;",
    ],
    [
      { present: [], unchecked: [], forced: [], preferencesUnchecked: "no Core Foundation" },
      "whether managed preferences force com.openai.codex config_toml_base64 or requirements_toml_base64 could not be checked (no Core Foundation);",
    ],
  ])("%o refuses naming closed", (facts, detail) => {
    const err = refuse(() => assertNoHostConfig(codexCli, facts));
    expect(err.issue).toBe("invalid-option-value");
    expect(err.option).toBe("closed");
    expect(err.message).toContain(detail);
    expect(err.message).toContain("no closed switch removes");
    expect(err.supported).toEqual([
      "a host with none of /etc/codex/config.toml, /etc/codex/requirements.toml, /etc/codex/managed_config.toml, /Library/Managed Preferences/com.openai.codex.plist, /Library/Managed Preferences/{user}/com.openai.codex.plist and no forced com.openai.codex preference for config_toml_base64 or requirements_toml_base64",
    ]);
  });
});

describe("assertClosedFresh and refuseClosedExistingThread", () => {
  test.each([
    [{ resume: true, resumeLast: false }, "takes no --resume:"],
    [{ resume: false, resumeLast: true }, "takes no --resume-last:"],
    [{ resume: true, resumeLast: true }, "takes no --resume or --resume-last:"],
  ])("%o refuses naming closed", (flags, named) => {
    const err = refuse(() => assertClosedFresh(codexCli, flags));
    expect(err.issue).toBe("mutually-exclusive-options");
    expect(err.option).toBe("closed");
    expect(err.message).toContain(named);
    expect(err.message).toContain("replays the tools and instructions it recorded");
  });

  test("a fresh launch passes", () => {
    expect(() => assertClosedFresh(codexCli, { resume: false, resumeLast: false })).not.toThrow();
  });

  test("an id the store already holds refuses naming closed", () => {
    const err = refuse(() => refuseClosedExistingThread(codexCli, sid));
    expect(err.issue).toBe("invalid-option-value");
    expect(err.option).toBe("closed");
    expect(err.message).toContain(
      `--session-id ${sid} names a codex thread in the dedicated home's session store`,
    );
  });
});

describe("assertClosedDirectoriesEmpty and assertClosedFlagsAlone", () => {
  test("empty directories pass; the first entry found refuses", () => {
    expect(() =>
      assertClosedDirectoriesEmpty(codexCli, [{ path: "/h", entries: [] }]),
    ).not.toThrow();
    const err = refuse(() =>
      assertClosedDirectoriesEmpty(codexCli, [
        { path: "/h", entries: [] },
        { path: "/w", entries: ["AGENTS.md"] },
      ]),
    );
    expect(err.message).toContain("/w is not empty (AGENTS.md)");
  });

  test.each([
    [{ cwd: true, skills: false }, "--cwd"],
    [{ cwd: false, skills: true }, "--skills"],
    [{ cwd: true, skills: true }, "--cwd and --skills"],
  ])("%o refuses as mutually exclusive", (flags, named) => {
    const err = refuse(() => assertClosedFlagsAlone(codexCli, flags));
    expect(err.issue).toBe("mutually-exclusive-options");
    expect(err.message).toContain(`--closed decides ${named} itself`);
  });

  test("neither flag passes", () => {
    expect(() => assertClosedFlagsAlone(codexCli, { cwd: false, skills: false })).not.toThrow();
  });
});

describe("buildSessionArgv closed", () => {
  test("memory off renders once, then the closed launch, then the system prompt", () => {
    const argv = buildSessionArgv(codexCli, {
      sessionId: sid,
      memory: false,
      closed: { catalog },
      systemPrompt: "Be brief.",
    });
    expect(argv.filter((t) => t === "memories")).toHaveLength(1);
    expect(argv.slice(0, 4)).toEqual(["codex", "app-server", "--disable", "memories"]);
    const closedAt = argv.indexOf("plugins") - 1;
    expect(
      argv.slice(closedAt, closedAt + renderClosedSession(codexCli, { catalog }).length),
    ).toEqual(renderClosedSession(codexCli, { catalog }));
    expect(argv.slice(-2)).toEqual(["-c", 'instructions="Be brief."']);
  });

  test.each<[string, Partial<SessionOptions>]>([
    ["memory on", { memory: true }],
    ["a native tail", { passthrough: ["--enable", "shell_tool"] }],
    ["a tool grant", { tools: ["read"] }],
    ["an exclusion", { excludeTools: ["shell"] }],
    ["an access preset", { access: "read" }],
    ["autonomy", { autonomy: true }],
    ["a discovery facet", { discovery: { tools: false } }],
    ["a skills allowlist", { skills: { picks: [], known: [] } }],
    ["native approvals", { nativeApprovals: true }],
  ])("%s beside --closed refuses", (_name, extra) => {
    const err = refuse(() =>
      buildSessionArgv(codexCli, { sessionId: sid, closed: { catalog }, ...extra }),
    );
    expect(err.issue).toBe("mutually-exclusive-options");
    expect(err.option).toBe("closed");
  });

  test.each([piCli, claudeCode])("$name refuses --closed", (h) => {
    const err = refuse(() => buildSessionArgv(h, { sessionId: sid, closed: { catalog } }));
    expect(err.issue).toBe("unsupported-option");
    expect(err.supported).toEqual(["codex"]);
  });
});
