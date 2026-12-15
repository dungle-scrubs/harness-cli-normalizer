/** The closed text-only session's pure renders (`hcn session --closed`). */
import { describe, expect, test } from "vitest";
import { buildSessionArgv, type SessionOptions } from "../../src/interpretation/argv.js";
import {
  assertClosedDirectoriesEmpty,
  assertClosedFlagsAlone,
  assertClosedResumeOrigin,
  assertDedicatedHome,
  closedResumeParams,
  closedSessionEnv,
  closeModelCatalog,
  renderClosedSession,
} from "../../src/interpretation/closed-session.js";
import { ArgvRefusalError } from "../../src/interpretation/refusal.js";
import { encodeIdentityProbe } from "../../src/interpretation/session-input.js";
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
      storeResolved: "/d/sessions",
    }),
  ).not.toThrow();
});

describe("closed resume params", () => {
  test("pin the working directory, approvals and sandbox", () => {
    expect(closedResumeParams(codexCli, "/state/work")).toEqual({
      cwd: "/state/work",
      approvalPolicy: "never",
      sandbox: "read-only",
    });
  });

  test("ride the thread/resume request beside the id, and never a fresh thread/start", () => {
    const params = closedResumeParams(codexCli, "/state/work");
    const lines = (isResume: boolean) =>
      (encodeIdentityProbe(codexCli, { sessionId: sid, isResume, resumeParams: params }) ?? "")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { method: string; params: unknown });
    expect(lines(true)[1]).toEqual({
      jsonrpc: "2.0",
      id: expect.anything(),
      method: "thread/resume",
      params: { ...params, threadId: sid },
    });
    expect(lines(false)[1]?.params).toEqual({});
  });

  test("a harness with no closed launch refuses", () => {
    expect(refuse(() => closedResumeParams(piCli, "/w")).option).toBe("closed");
  });
});

describe("closed resume origin", () => {
  const work = "/state/work";
  const instructions = "You are a helpful assistant.";
  const start = (payload: Record<string, unknown> = {}) => ({
    type: "session_meta",
    payload: { id: sid, cwd: work, base_instructions: { text: instructions }, ...payload },
  });
  const developer = (...texts: string[]) => ({
    type: "response_item",
    payload: {
      type: "message",
      role: "developer",
      content: texts.map((text) => ({ type: "input_text", text })),
    },
  });
  const turn = (payload: Record<string, unknown> = {}) => ({
    type: "turn_context",
    payload: {
      cwd: work,
      approval_policy: "never",
      sandbox_policy: { type: "read-only" },
      ...payload,
    },
  });
  const tools = (list: unknown[]) => ({
    type: "response_item",
    payload: { type: "additional_tools", tools: list },
  });
  const message = { type: "response_item", payload: { type: "message", role: "user" } };
  const rollout = (...records: unknown[]) => ({
    kind: "read" as const,
    text: `${records.map((r) => JSON.stringify(r)).join("\n")}\n`,
  });
  const check = (record: Parameters<typeof assertClosedResumeOrigin>[1]["record"]) => () =>
    assertClosedResumeOrigin(codexCli, { sessionId: sid, record, work });

  test("a thread whose every turn ran closed, here, passes", () => {
    expect(
      check(rollout(start(), message, turn(), message, turn({ cwd: `${work}/` }))),
    ).not.toThrow();
    expect(check(rollout(start(), tools([]), turn()))).not.toThrow();
    // A closed launch records its own instructions as its one developer item.
    expect(check(rollout(start(), developer(instructions), turn()))).not.toThrow();
  });

  test.each([
    ["started elsewhere", rollout(start({ cwd: "/repo" }), turn()), "it started in /repo"],
    [
      "started below the working directory",
      rollout(start({ cwd: `${work}/sub` }), turn()),
      "it started in /state/work/sub",
    ],
    ["another thread's start", rollout(start({ id: "other" }), turn()), "not this thread's start"],
    ["no start record", rollout(turn()), "not this thread's start"],
    ["recorded tools", rollout(start(), tools([{ name: "exec" }]), turn()), "it recorded tools"],
    [
      "a turn with approvals on request",
      rollout(start(), turn({ approval_policy: "on-request" })),
      "approvals on-request",
    ],
    [
      "a turn with a writable sandbox",
      rollout(start(), turn(), turn({ sandbox_policy: { type: "workspace-write" } })),
      "turn 2 ran",
    ],
    ["a turn elsewhere", rollout(start(), turn({ cwd: "/repo" })), "turn 1 ran in /repo"],
    ["no turn", rollout(start()), "records no turn"],
    [
      "a memory section beside its instructions",
      rollout(start(), developer(instructions), developer("## Memory\nnotes"), turn()),
      "developer context beyond its own instructions",
    ],
    [
      "its instructions with context appended",
      rollout(start(), developer(instructions, "<skills_instructions>"), turn()),
      "developer context beyond its own instructions",
    ],
    [
      "a developer item and no recorded instructions",
      rollout(start({ base_instructions: undefined }), developer(instructions), turn()),
      "developer context beyond its own instructions",
    ],
    ["an empty record", { kind: "read" as const, text: "\n" }, "not this thread's start"],
    [
      "a record that is not JSON",
      { kind: "read" as const, text: `${JSON.stringify(start())}\n{not json\n` },
      "record 2 is not JSON",
    ],
    ["no record", { kind: "missing" as const }, "found no record"],
    ["a record over the bound", { kind: "too-large" as const, maxBytes: 8 }, "over 8 bytes"],
    ["an unreadable record", { kind: "unreadable" as const, error: "ELOOP" }, "(ELOOP)"],
  ])("a thread with %s refuses", (_name, record, detail) => {
    const err = refuse(check(record));
    expect(err.option).toBe("closed");
    expect(err.message).toContain(detail);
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
    expect(argv.slice(-2)).toEqual(["-c", "instructions=Be brief."]);
  });

  test("a resume renders the same closed argv", () => {
    const fresh = buildSessionArgv(codexCli, {
      sessionId: sid,
      memory: false,
      closed: { catalog },
    });
    expect(
      buildSessionArgv(codexCli, {
        sessionId: sid,
        isResume: true,
        memory: false,
        closed: { catalog },
      }),
    ).toEqual(fresh);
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
