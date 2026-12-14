import { describe, expect, test } from "vitest";
import {
  buildLaunchArgv,
  buildResumeArgv,
  buildSessionArgv,
  streamingGranularityOf,
} from "../../src/interpretation/argv.js";
import { capabilitiesOf } from "../../src/interpretation/capabilities.js";
import { decodeIdentity } from "../../src/interpretation/identity.js";
import { detectAuthFailureInLine, detectLimitInLine } from "../../src/interpretation/limits.js";
import { encodeIdentityProbe } from "../../src/interpretation/session-input.js";
import { slugFor, storePath } from "../../src/interpretation/store.js";
import { validateEffort, validateModel } from "../../src/interpretation/vocabulary.js";
import { grokCli } from "../../src/knowledge/grok.js";

const uuid = "0199a4c5-1111-4222-8333-444455556666";

const STREAM = ["--output-format", "streaming-messages-json", "--include-partial-messages"];

describe("grok descriptor (one-shot lane)", () => {
  test("the prompt is the value of -p, followed by the stream flags", () => {
    const argv = buildLaunchArgv(grokCli, { prompt: "fix the login bug" });
    expect(argv).toEqual(["grok", "-p", "fix the login bug", ...STREAM]);
    expect(streamingGranularityOf(grokCli, argv)).toBe("token");
  });

  const ids = grokCli.tools.builtins.map((tool) => tool.name);
  const denyAll = ["--disallowed-tools", ids.join(","), "--disable-web-search"];

  test("empty include and exclude-all disable every built-in", () => {
    for (const selection of [{ tools: [] }, { excludeTools: ids.map((id) => `native:${id}`) }]) {
      expect(buildLaunchArgv(grokCli, { prompt: "hi", ...selection })).toEqual([
        "grok",
        "-p",
        "hi",
        ...STREAM,
        ...denyAll,
      ]);
    }
  });

  test("read alone refuses because the native list adds tools", () => {
    expect(() => buildLaunchArgv(grokCli, { prompt: "hi", tools: ["read"] })).toThrow(
      /search_tool.*use_tool/,
    );
  });

  test("exclude read keeps every other built-in", () => {
    expect(buildLaunchArgv(grokCli, { prompt: "hi", excludeTools: ["read"] })).toEqual([
      "grok",
      "-p",
      "hi",
      ...STREAM,
      "--tools",
      ids.filter((id) => id !== "read_file").join(","),
    ]);
  });

  test("one-shot memory off still uses the launch flag", () => {
    expect(buildLaunchArgv(grokCli, { prompt: "hi", memory: false })).toContain("--no-memory");
  });

  test("an implicit prompt starting with '-' still refuses (flag-value style)", () => {
    expect(() => buildLaunchArgv(grokCli, { prompt: "-nasty" })).toThrow(/prompt must not start/);
  });

  test("model, effort and autonomy render (flags parse both sides of -p's value)", () => {
    const argv = buildLaunchArgv(grokCli, {
      prompt: "hi",
      model: "grok-4.6",
      effort: "high",
      autonomy: true,
    });
    // Effort is a turn option: it renders before the prompt. Both orders
    // parse in grok's grammar (probed: --reasoning-effort high -p "..." and
    // the captured runs' flags-after-prompt).
    expect(argv).toEqual([
      "grok",
      "--reasoning-effort",
      "high",
      "-p",
      "hi",
      ...STREAM,
      "-m",
      "grok-4.6",
      "--always-approve",
    ]);
  });

  test("resume renders --resume <id> before the prompt", () => {
    const argv = buildResumeArgv(grokCli, { sessionId: uuid, prompt: "continue" });
    expect(argv.slice(0, 3)).toEqual(["grok", "--resume", uuid]);
    expect(argv.slice(3, 6)).toEqual(["-p", "continue", "--output-format"]);
    expect(grokCli.resume.onMissing).toBe("error");
  });

  test("the model vocabulary is extensible and the effort ladder is the config option's", () => {
    // The catalog is account-dependent (56 ids on the capture account,
    // acceptsUnlistedModelIds true): a clean unknown selector passes.
    expect(validateModel(grokCli, "grok-4.8").ok).toBe(true);
    expect(validateModel(grokCli, "--yolo").ok).toBe(false);
    // From the 2.0.15 session/new configOptions: low/medium/high/xhigh.
    expect(grokCli.vocabulary.efforts).toEqual(["low", "medium", "high", "xhigh"]);
    expect(validateEffort(grokCli, "xhigh").ok).toBe(true);
    expect(validateEffort(grokCli, "minimal").ok).toBe(false);
  });

  test("the weekly-limit wall classifies weekly-limit ahead of the shared usage-limit matcher", () => {
    const line =
      "Error: Weekly usage limit reached. It resets in 1 day.: Buy credits to keep going now, or upgrade your plan for more weekly usage.";
    expect(detectLimitInLine(grokCli, line)).toBe("weekly-limit");
    expect(
      detectLimitInLine(
        grokCli,
        "jsonrpc request failed: 8 - Rate limited: Weekly usage limit reached. It resets in 1 day.",
      ),
    ).toBe("weekly-limit");
  });

  test("the auth walls classify not-logged-in (both captured phrasings)", () => {
    expect(
      detectAuthFailureInLine(grokCli, "Not signed in. To authenticate without a browser"),
    ).toBe("not-logged-in");
    expect(detectAuthFailureInLine(grokCli, "Authentication required")).toBe("not-logged-in");
  });

  test("the store slug is the RFC 3986 percent-encoding of the cwd", () => {
    // Verified on disk 2026-12-14: space %20, / %2F, + %2B, parens and
    // !' encoded, non-ASCII per UTF-8 byte, `.` and `~` kept.
    expect(slugFor(grokCli, "/tmp/grok-hcn-probe-cwd")).toBe("%2Ftmp%2Fgrok-hcn-probe-cwd");
    expect(slugFor(grokCli, "/tmp/a b/c+d")).toBe("%2Ftmp%2Fa%20b%2Fc%2Bd");
    expect(slugFor(grokCli, "/tmp/feat(x)!*'")).toBe("%2Ftmp%2Ffeat%28x%29%21%2A%27");
    expect(slugFor(grokCli, "/tmp/ünïcode")).toBe("%2Ftmp%2F%C3%BCn%C3%AFcode");
    expect(slugFor(grokCli, "/tmp/a.b/~t")).toBe("%2Ftmp%2Fa.b%2F~t");
    expect(
      storePath(grokCli, {
        home: "/Users/kevin",
        cwd: "/Users/kevin/dev/x",
        root: "/Users/kevin/.grok/sessions",
        sessionId: uuid,
      }),
    ).toBe(`/Users/kevin/.grok/sessions/%2FUsers%2Fkevin%2Fdev%2Fx/${uuid}`);
  });

  test("identity reads session_id off any line (the messages format carries it on every line)", () => {
    const decoded = decodeIdentity(grokCli, { type: "result", session_id: uuid }, null);
    expect(decoded).toMatchObject({ sessionId: uuid, identity: uuid, outcome: "announced" });
    // The auth wall's init line announces session_id "": an empty match
    // reads it as no announcement, not a malformed identity.
    expect(
      decodeIdentity(grokCli, { type: "system", subtype: "init", session_id: "" }, null).outcome,
    ).toBe("none");
  });

  test("versionSource is the installed binary (the npm line is a different numbering)", () => {
    expect(grokCli.versionSource).toEqual({ kind: "installed" });
    expect(grokCli.verifiedAgainst).toBe("0.0.0");
  });

  test("session, token streaming and no curated vision claim", () => {
    const caps = capabilitiesOf(grokCli, "", "headless-session");
    expect(caps.session).toBe(true);
    expect(caps.streaming).toBe("token");
    // An unknown model degrades (extensible registry, no curated list).
    expect(capabilitiesOf(grokCli, "grok-4.8", "headless-turn").source).toBe("unknown");
  });
});

describe("grok descriptor (ACP session lane)", () => {
  test("the session starts a dedicated agent before the mode word", () => {
    expect(buildSessionArgv(grokCli, { sessionId: uuid })).toEqual([
      "grok",
      "agent",
      "--no-leader",
      "stdio",
    ]);
  });

  test("the spawn model and effort validate but ride the protocol, not the argv", () => {
    const argv = buildSessionArgv(grokCli, { sessionId: uuid, model: "grok-4.6", effort: "low" });
    expect(argv).toEqual(["grok", "agent", "--no-leader", "stdio"]);
    // Validation still refuses at the spawn boundary.
    expect(() => buildSessionArgv(grokCli, { sessionId: uuid, effort: "minimal" })).toThrow(
      /effort/,
    );
    expect(() => buildSessionArgv(grokCli, { sessionId: uuid, model: "--yolo" })).toThrow(/model/);
  });

  test("dimensions the session grammar cannot carry refuse before spawn", () => {
    expect(() => buildSessionArgv(grokCli, { sessionId: uuid, agent: "explore" })).toThrow();
    expect(() => buildSessionArgv(grokCli, { sessionId: uuid, provider: "zai" })).toThrow();
    expect(() => buildSessionArgv(grokCli, { sessionId: uuid, contextWindow: 1000 })).toThrow();
    for (const selection of [{ tools: ["read"] }, { tools: [] }, { excludeTools: ["read"] }]) {
      expect(() => buildSessionArgv(grokCli, { sessionId: uuid, ...selection })).toThrow(
        /no per-session tool selection/,
      );
    }
    expect(() => buildSessionArgv(grokCli, { sessionId: uuid, autonomy: true })).toThrow(
      /session spawn carries no permission dimension/,
    );
  });

  test("the identity probe is initialize plus the session open, cwd included", () => {
    const fresh = encodeIdentityProbe(grokCli, {
      sessionId: uuid,
      clientVersion: "1.2.3",
      cwd: "/tmp/w",
    });
    expect(fresh).not.toBeNull();
    const lines = (fresh ?? "").trim().split("\n");
    expect(JSON.parse(lines[0] ?? "")).toEqual({
      jsonrpc: "2.0",
      id: "hcn-initialize",
      method: "initialize",
      params: {
        protocolVersion: 1,
        clientCapabilities: {},
        clientInfo: { name: "hcn", version: "1.2.3" },
      },
    });
    expect(JSON.parse(lines[1] ?? "")).toEqual({
      jsonrpc: "2.0",
      id: "hcn-identity",
      method: "session/new",
      params: { cwd: "/tmp/w", mcpServers: [] },
    });
    const resume = encodeIdentityProbe(grokCli, {
      sessionId: uuid,
      isResume: true,
      cwd: "/tmp/w",
    });
    const resumeLine = (resume ?? "").trim().split("\n")[1] ?? "";
    expect(JSON.parse(resumeLine)).toEqual({
      jsonrpc: "2.0",
      id: "hcn-identity",
      method: "session/resume",
      params: { sessionId: uuid, cwd: "/tmp/w", mcpServers: [] },
    });
  });
});
