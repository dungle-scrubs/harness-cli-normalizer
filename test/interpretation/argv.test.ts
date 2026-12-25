import { describe, expect, test } from "vitest";
import {
  ArgvRefusalError,
  buildLaunchArgv,
  buildResumeArgv,
  buildSessionArgv,
} from "../../src/interpretation/argv.js";
import { claudeCode } from "../../src/knowledge/claude-code.js";
import { codexCli } from "../../src/knowledge/codex.js";
import { museCode } from "../../src/knowledge/muse.js";
import { piCli } from "../../src/knowledge/pi.js";

describe("GPT-6 Codex model selection", () => {
  test.each(["gpt-6.1-sol", "gpt-6-sol", "gpt-6-luna"])(
    "renders %s with its supported effort",
    (model) => {
      const argv = buildLaunchArgv(codexCli, { prompt: "Reply OK", model, effort: "high" });
      expect(argv[argv.indexOf("--model") + 1]).toBe(model);
      expect(argv).toContain('model_reasoning_effort="high"');
      expect(() =>
        buildLaunchArgv(codexCli, { prompt: "Reply OK", model, effort: "minimal" }),
      ).toThrow();
    },
  );
});

describe("buildLaunchArgv (claude)", () => {
  test("resume refuses conflicting access grants instead of choosing one by argv order", () => {
    expect(() =>
      buildResumeArgv(claudeCode, {
        prompt: "continue",
        sessionId: "native-session",
        access: "read",
        tools: ["shell"],
      }),
    ).toThrow(/mutual exclusion/);
  });
  test("read-only access uses after-prompt placement on launch and resume", () => {
    for (const argv of [
      buildLaunchArgv(claudeCode, { prompt: "Reply OK", access: "read" }),
      buildResumeArgv(claudeCode, {
        prompt: "Reply OK",
        access: "read",
        sessionId: "known-session",
      }),
    ]) {
      const promptAt = argv.indexOf("Reply OK");
      expect(promptAt).toBeGreaterThan(-1);
      for (const flag of ["--tools", "--disallowedTools"]) {
        const at = argv.indexOf(flag);
        expect(at, `${flag} requires access read argvPlacement: after-prompt`).toBeGreaterThan(
          promptAt,
        );
        const values: string[] = [];
        for (const token of argv.slice(at + 1)) {
          if (token.startsWith("-")) break;
          values.push(token);
        }
        expect(values).toEqual(
          flag === "--tools" ? ["Read,Grep,Glob,WebFetch,WebSearch"] : ["mcp__*"],
        );
      }
      expect(argv).not.toContain("--allowedTools");
    }
  });
  test("pi keeps its positional prompt outside the read preset on launch and resume", () => {
    for (const argv of [
      buildLaunchArgv(piCli, { prompt: "Reply OK", access: "read" }),
      buildResumeArgv(piCli, { prompt: "Reply OK", access: "read", sessionId: "known-session" }),
    ]) {
      expect(argv.indexOf("Reply OK")).toBeGreaterThan(-1);
      expect(argv.indexOf("Reply OK")).toBeLessThan(argv.indexOf("--tools"));
    }
  });
  test.each(["claude-opus-5-5", "opus"])("routes %s to Opus 5.5", (model) => {
    const launch = buildLaunchArgv(claudeCode, { model, prompt: "hello" });
    const session = buildSessionArgv(claudeCode, { model, sessionId: "opus-check" });
    expect(launch[launch.indexOf("--model") + 1]).toBe("claude-opus-5-5");
    expect(session[session.indexOf("--model") + 1]).toBe("claude-opus-5-5");
  });

  test("routes claude-opus-5-6 at medium effort, leaving the opus alias on Opus 5.5", () => {
    const options = { model: "claude-opus-5-6", effort: "medium" } as const;
    for (const argv of [
      buildLaunchArgv(claudeCode, { ...options, prompt: "hello" }),
      buildSessionArgv(claudeCode, { ...options, sessionId: "opus-check" }),
    ]) {
      expect(argv[argv.indexOf("--model") + 1]).toBe("claude-opus-5-6");
      expect(argv[argv.indexOf("--effort") + 1]).toBe("medium");
    }
    expect(claudeCode.vocabulary.aliases.opus).toBe("claude-opus-5-5");
  });

  // Claude Code 2.1.358's initialize reply: Opus 4.8, Opus 4.7 and Sonnet 5.6
  // offer the whole ladder; Opus 4.6 offers every effort but xhigh.
  test.each([
    ["claude-opus-4-8", ["low", "medium", "high", "xhigh", "max"]],
    ["claude-opus-4-7", ["low", "medium", "high", "xhigh", "max"]],
    ["claude-opus-4-6", ["low", "medium", "high", "max"]],
    ["claude-sonnet-5-6", ["low", "medium", "high", "xhigh", "max"]],
  ] as const)("routes %s on turns and sessions at each effort it offers", (model, efforts) => {
    for (const effort of efforts) {
      for (const argv of [
        buildLaunchArgv(claudeCode, { model, effort, prompt: "hello" }),
        buildSessionArgv(claudeCode, { model, effort, sessionId: "model-check" }),
      ]) {
        expect(argv[argv.indexOf("--model") + 1]).toBe(model);
        expect(argv[argv.indexOf("--effort") + 1]).toBe(effort);
      }
    }
  });

  test("refuses xhigh on Opus 4.6 for turns and sessions", () => {
    const options = { model: "claude-opus-4-6", effort: "xhigh" } as const;
    const ladder = /supported: low, medium, high, max\b/;
    for (const build of [
      () => buildLaunchArgv(claudeCode, { ...options, prompt: "hello" }),
      () => buildSessionArgv(claudeCode, { ...options, sessionId: "opus-check" }),
    ]) {
      expect(build).toThrow(ArgvRefusalError);
      expect(build).toThrow(ladder);
    }
  });

  test("leaves the opus and sonnet aliases on their 5.5 models", () => {
    expect(claudeCode.vocabulary.aliases.opus).toBe("claude-opus-5-5");
    expect(claudeCode.vocabulary.aliases.sonnet).toBe("claude-sonnet-5-5");
  });

  test.each(["claude-opus-4-8", "claude-opus-4-7", "claude-opus-4-6", "claude-sonnet-5-6"])(
    "keeps the read preset's tool limits on %s",
    (model) => {
      const argv = buildLaunchArgv(claudeCode, { model, prompt: "hello", access: "read" });
      expect(argv[argv.indexOf("--model") + 1]).toBe(model);
      expect(argv[argv.indexOf("--tools") + 1]).toBe("Read,Grep,Glob,WebFetch,WebSearch");
      expect(argv[argv.indexOf("--permission-mode") + 1]).toBe("dontAsk");
    },
  );

  test.each(["claude-haiku-5-5", "haiku"])("routes %s to Haiku 5.5", (model) => {
    for (const argv of [
      buildLaunchArgv(claudeCode, { model, prompt: "hello", effort: "medium" }),
      buildResumeArgv(claudeCode, { model, prompt: "hello", sessionId: "haiku-check" }),
      buildSessionArgv(claudeCode, { model, sessionId: "haiku-check" }),
    ]) {
      expect(argv[argv.indexOf("--model") + 1]).toBe("claude-haiku-5-5");
    }
  });

  test("keeps explicit Haiku 4.5 selection available", () => {
    const model = "claude-haiku-4-5-20251001";
    const argv = buildLaunchArgv(claudeCode, { model, prompt: "hello" });
    expect(argv[argv.indexOf("--model") + 1]).toBe(model);
  });

  test.each(["claude-fable-5-2", "fable"])("routes %s to Fable 5.2", (model) => {
    const launch = buildLaunchArgv(claudeCode, { model, prompt: "hello" });
    const session = buildSessionArgv(claudeCode, { model, sessionId: "fable-check" });
    expect(launch[launch.indexOf("--model") + 1]).toBe("claude-fable-5-2");
    expect(session[session.indexOf("--model") + 1]).toBe("claude-fable-5-2");
  });

  test("keeps explicit Fable 5.1 selection available", () => {
    const model = "claude-fable-5-1";
    const argv = buildLaunchArgv(claudeCode, { model, prompt: "hello" });
    expect(argv[argv.indexOf("--model") + 1]).toBe(model);
  });

  test("places the positional prompt before --allowedTools", () => {
    const argv = buildLaunchArgv(claudeCode, {
      prompt: "summarize this repo",
      tools: ["read", "grep"],
    });
    const promptAt = argv.indexOf("summarize this repo");
    const toolsFlagAt = argv.indexOf("--allowedTools");
    expect(promptAt).toBeGreaterThan(-1);
    expect(toolsFlagAt).toBeGreaterThan(-1);
    expect(promptAt).toBeLessThan(toolsFlagAt);
  });

  test("refuses a positional prompt that starts with '-' (flag injection)", () => {
    expect(() =>
      buildLaunchArgv(claudeCode, { prompt: "--dangerously-skip-permissions do it" }),
    ).toThrow(/prompt/i);
  });

  test("refuses an empty or blank tool grant instead of emitting --allowedTools ''", () => {
    expect(() => buildLaunchArgv(claudeCode, { prompt: "hi", tools: [""] })).toThrow(/tool/i);
    expect(() => buildLaunchArgv(claudeCode, { prompt: "hi", tools: ["read", "  "] })).toThrow(
      /tool/i,
    );
  });
});

describe("buildResumeArgv (claude)", () => {
  test("resumes the caller-assigned id verbatim with --resume, no rotation handling", () => {
    const id = "eb04301d-8756-4a8b-ae3e-aac0e71f7265";
    const argv = buildResumeArgv(claudeCode, { sessionId: id, prompt: "continue" });
    const at = argv.indexOf("--resume");
    expect(at).toBeGreaterThan(-1);
    expect(argv[at + 1]).toBe(id);
    // A-005: resume never mints a new id, so there is nothing fork-shaped
    // in a plain resume - forking is only ever an explicit flag.
    expect(argv).not.toContain("--fork-session");
  });

  test("refuses a session id containing control characters (selector oracle)", () => {
    expect(() => buildResumeArgv(claudeCode, { sessionId: "abc\n--yolo", prompt: "hi" })).toThrow(
      /session/i,
    );
  });
});

describe("buildSessionArgv (claude)", () => {
  test("opens a persistent session with the A-001-verified stream-json flag set", () => {
    const argv = buildSessionArgv(claudeCode, {
      sessionId: "eb04301d-8756-4a8b-ae3e-aac0e71f7265",
    });
    for (const required of [
      "--input-format",
      "--output-format",
      "--include-partial-messages",
      "--verbose",
      "--setting-sources",
    ]) {
      expect(argv).toContain(required);
    }
    expect(argv[argv.indexOf("--input-format") + 1]).toBe("stream-json");
    expect(argv[argv.indexOf("--output-format") + 1]).toBe("stream-json");
    expect(argv[argv.indexOf("--setting-sources") + 1]).toBe("project");
    expect(argv[argv.indexOf("--session-id") + 1]).toBe("eb04301d-8756-4a8b-ae3e-aac0e71f7265");
  });

  test("pins the whole argv for claude (no extra flags)", () => {
    const argv = buildSessionArgv(claudeCode, {
      sessionId: "eb04301d-8756-4a8b-ae3e-aac0e71f7265",
    });
    expect(argv).toEqual([
      "claude",
      "-p",
      "--input-format",
      "stream-json",
      "--output-format",
      "stream-json",
      "--include-partial-messages",
      "--verbose",
      "--setting-sources",
      "project",
      "--session-id",
      "eb04301d-8756-4a8b-ae3e-aac0e71f7265",
    ]);
  });

  test("pins the whole argv for pi as pi --mode rpc (no -p, no duplicated --mode)", () => {
    const argv = buildSessionArgv(piCli, {
      sessionId: "eb04301d-8756-4a8b-ae3e-aac0e71f7265",
    });
    expect(argv).toEqual([
      "pi",
      "--mode",
      "rpc",
      "--session-id",
      "eb04301d-8756-4a8b-ae3e-aac0e71f7265",
    ]);
  });
});

describe("buildSessionArgv effort", () => {
  test("claude renders the validated effort after the session id", () => {
    const argv = buildSessionArgv(claudeCode, {
      sessionId: "eb04301d-8756-4a8b-ae3e-aac0e71f7265",
      effort: "high",
    });
    expect(argv[argv.indexOf("--effort") + 1]).toBe("high");
    expect(argv.indexOf("--effort")).toBeGreaterThan(
      argv.indexOf("eb04301d-8756-4a8b-ae3e-aac0e71f7265"),
    );
  });

  test("pi renders effort through its own flag (--thinking), its own ladder (off)", () => {
    const argv = buildSessionArgv(piCli, {
      sessionId: "eb04301d-8756-4a8b-ae3e-aac0e71f7265",
      effort: "off",
    });
    expect(argv[argv.indexOf("--thinking") + 1]).toBe("off");
  });

  test("model and effort ride together: model flag first, effort validated after", () => {
    const argv = buildSessionArgv(claudeCode, {
      sessionId: "eb04301d-8756-4a8b-ae3e-aac0e71f7265",
      model: "opus",
      effort: "high",
    });
    expect(argv[argv.indexOf("--model") + 1]).toBe("claude-opus-5-5");
    expect(argv[argv.indexOf("--effort") + 1]).toBe("high");
    expect(argv.indexOf("--model")).toBeLessThan(argv.indexOf("--effort"));
  });

  test("an off-ladder effort refuses with the harness ladder as the supported list", () => {
    let caught: unknown;
    try {
      buildSessionArgv(claudeCode, {
        sessionId: "eb04301d-8756-4a8b-ae3e-aac0e71f7265",
        effort: "off",
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ArgvRefusalError);
    const err = caught as ArgvRefusalError;
    expect(err.issue).toBe("unknown-effort");
    expect(err.supported).toEqual(["low", "medium", "high", "xhigh", "max"]);
  });

  test("effort and provider render in TURN_OPTION_KEYS order (effort first)", () => {
    const argv = buildSessionArgv(piCli, {
      sessionId: "eb04301d-8756-4a8b-ae3e-aac0e71f7265",
      effort: "high",
      provider: "lmstudio",
    });
    expect(argv.indexOf("--thinking")).toBeLessThan(argv.indexOf("--provider"));
  });
});

describe("shared spawn-boundary guards", () => {
  test("buildResumeArgv refuses a flag-shaped prompt exactly like buildLaunchArgv", () => {
    expect(() =>
      buildResumeArgv(claudeCode, {
        sessionId: "eb04301d-8756-4a8b-ae3e-aac0e71f7265",
        prompt: "--dangerously-skip-permissions",
      }),
    ).toThrow(/prompt/i);
  });

  test("a comma inside one tool name is refused - it would silently split the grant", () => {
    expect(() =>
      buildLaunchArgv(claudeCode, { prompt: "hi", tools: ["read,write", "grep"] }),
    ).toThrow(/tool/i);
  });

  test("a traversal-shaped session id never reaches argv", () => {
    expect(() =>
      buildResumeArgv(claudeCode, { sessionId: "../../../etc/passwd", prompt: "hi" }),
    ).toThrow(/session id/i);
  });

  test("a malformed resume id is a typed ArgvRefusalError, not a bare throw (F-01)", () => {
    for (const build of [
      () => buildResumeArgv(claudeCode, { sessionId: "../../etc/passwd", prompt: "hi" }),
      () => buildSessionArgv(claudeCode, { sessionId: "--dangerously-skip-permissions" }),
    ]) {
      let caught: unknown;
      try {
        build();
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(ArgvRefusalError);
      const err = caught as ArgvRefusalError;
      expect(err.issue).toBe("invalid-option-value");
      expect(err.harness).toBe("claude");
      expect(err.supported[0]).toMatch(/session id/);
    }
  });

  test("validated model and autonomy selections are inserted by the builder, never appended by callers", () => {
    const argv = buildLaunchArgv(claudeCode, {
      prompt: "hi",
      model: "opus",
      autonomy: true,
      tools: ["read"],
    });
    expect(argv[argv.indexOf("--model") + 1]).toBe("claude-opus-5-5");
    expect(argv).toContain("--dangerously-skip-permissions");
    // The tools flags stay LAST so nothing after them can be swallowed; on
    // claude an include renders grant + deny-complement, and the final
    // pair is the disallow list.
    expect(argv[argv.length - 2]).toBe("--disallowedTools");
    expect(argv[argv.length - 1]).not.toContain("Read,");
    expect(argv[argv.length - 1]).toContain("Edit");
    expect(() => buildLaunchArgv(claudeCode, { prompt: "hi", model: "gpt-5.6-sol" })).toThrow(
      /model/i,
    );
  });
});

describe("Muse 1.5.5 model selection", () => {
  // Muse 1.5.5's model catalog: the four new models offer minimal through max.
  // Ultra is not listed for them; asked for it, muse runs xhigh instead.
  const NEW_MODELS = ["muse-wonder-1.0", "muse-ember-1.1", "muse-ember-1.0", "muse-spark-1.3"];
  const LADDER = ["minimal", "low", "medium", "high", "xhigh", "max"];
  const SESSION_ID = "eb04301d-8756-4a8b-ae3e-aac0e71f7265";

  test.each(NEW_MODELS)("routes %s on new and resumed turns at each effort it offers", (model) => {
    for (const effort of LADDER) {
      for (const argv of [
        buildLaunchArgv(museCode, { model, effort, prompt: "hello" }),
        buildResumeArgv(museCode, { model, effort, prompt: "hello", sessionId: SESSION_ID }),
      ]) {
        expect(argv[argv.indexOf("--model") + 1]).toBe(model);
        expect(argv[argv.indexOf("--reasoning-effort") + 1]).toBe(effort);
      }
    }
  });

  test.each(NEW_MODELS)("refuses ultra on %s for new and resumed turns", (model) => {
    const options = { model, effort: "ultra", prompt: "hello" } as const;
    for (const build of [
      () => buildLaunchArgv(museCode, options),
      () => buildResumeArgv(museCode, { ...options, sessionId: SESSION_ID }),
    ]) {
      expect(build).toThrow(ArgvRefusalError);
      expect(build).toThrow(/supported: minimal, low, medium, high, xhigh, max\b/);
    }
  });

  test("keeps ultra on the models listed before 1.5.5", () => {
    const argv = buildLaunchArgv(museCode, {
      model: "muse-spark-1.3-contributor",
      effort: "ultra",
      prompt: "hello",
    });
    expect(argv[argv.indexOf("--reasoning-effort") + 1]).toBe("ultra");
  });

  test("keeps the vocabulary free of aliases", () => {
    expect(museCode.vocabulary.aliases).toEqual({});
  });

  test.each(NEW_MODELS)("keeps the read preset's write and shell gates on %s", (model) => {
    for (const argv of [
      buildLaunchArgv(museCode, { model, prompt: "hello", access: "read" }),
      buildResumeArgv(museCode, { model, prompt: "hello", access: "read", sessionId: SESSION_ID }),
    ]) {
      expect(argv[argv.indexOf("--model") + 1]).toBe(model);
      expect(argv).toContain("--disable-write");
      expect(argv).toContain("--disable-shell");
    }
  });
});

describe("buildSessionArgv refuses no-session-mode harnesses (F-48)", () => {
  test("codex has a session mode; muse does not - buildSessionArgv throws no-session-mode", () => {
    // Codex grew a session mode (issue #330, app-server JSON-RPC); the
    // refusal pin moved to muse, which still declares none.
    let caught: unknown;
    try {
      buildSessionArgv(museCode, { sessionId: "eb04301d-8756-4a8b-ae3e-aac0e71f7265" });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(ArgvRefusalError);
    const err = caught as ArgvRefusalError;
    expect(err.issue).toBe("no-session-mode");
    expect(err.harness).toBe("muse");
    expect(err.supported).toContain("codex");
    expect(err.supported.length).toBeGreaterThan(0);
    for (const name of err.supported) {
      expect(typeof name).toBe("string");
      expect(name.length).toBeGreaterThan(0);
      expect(name).not.toContain(" ");
    }
  });
});

describe("pi resume argv matches captured fixture (F-26)", () => {
  test("buildResumeArgv pi reproduces resume.argv.json with prompt substituted", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { piCli } = await import("../../src/knowledge/pi.js");
    const prompt = "Reply with only the codeword you were told.";
    const sessionId = "01a022e3-9afb-7ce5-88f5-07ad0e9ac8fa";
    // The captured argv carries --thinking high and --tools from the effective
    // config at capture time (fixture README: hcn inspect pi --argv --resume
    // <id> --prompt "..."); the interpretation test must include those to
    // reproduce the fixture. Minimal buildResumeArgv without them would omit
    // those flags.
    const expectedRaw = JSON.parse(
      readFileSync(
        join(
          import.meta.dirname,
          "../fixtures/pi-rpc-spike/06-resume-after-close/resume.argv.json",
        ),
        "utf8",
      ),
    ) as string[];
    const expected = expectedRaw.map((tok) => (tok === "[prompt:43ch]" ? prompt : tok));
    const argv = buildResumeArgv(piCli, {
      sessionId,
      prompt,
      effort: "high",
      tools: ["read", "shell", "edit", "write", "grep", "glob", "list"],
    });
    expect(argv).toEqual(expected);
  });
});

describe("buildSessionArgv resumeFlag vs idFlag (issue #97)", () => {
  test("a resuming session argv for claude never contains --session-id", () => {
    const id = "eb04301d-8756-4a8b-ae3e-aac0e71f7265";
    const argv = buildSessionArgv(claudeCode, { sessionId: id, isResume: true });
    expect(argv).toContain("--resume");
    expect(argv).not.toContain("--session-id");
    expect(argv[argv.indexOf("--resume") + 1]).toBe(id);
  });

  test("fresh session argv for claude still contains --session-id", () => {
    const id = "eb04301d-8756-4a8b-ae3e-aac0e71f7265";
    const fresh = buildSessionArgv(claudeCode, { sessionId: id });
    expect(fresh).toContain("--session-id");
    expect(fresh).not.toContain("--resume");
  });

  test("pi resume and fresh both use --session-id (same flag)", () => {
    const id = "eb04301d-8756-4a8b-ae3e-aac0e71f7265";
    const fresh = buildSessionArgv(piCli, { sessionId: id });
    const resumed = buildSessionArgv(piCli, { sessionId: id, isResume: true });
    expect(fresh).toContain("--session-id");
    expect(resumed).toContain("--session-id");
  });
});

describe("codex sandbox on resume renders as -c sandbox_mode (spike A-001, issue #72)", () => {
  const tid = "01a02f1a-ae41-7343-a9c8-e9241e75e073";

  test("renders the config-kv spelling, never --sandbox, which resume rejects", () => {
    const argv = buildResumeArgv(codexCli, { sessionId: tid, prompt: "hi", sandbox: "read-only" });
    expect(argv).toContain("-c");
    expect(argv).toContain('sandbox_mode="read-only"');
    expect(argv).not.toContain("--sandbox");
  });

  test("is the same spelling the live spike proved enforced", () => {
    // test/fixtures/phase13-codex-sandbox-resume/: a thread that wrote under
    // workspace-write, resumed under -c sandbox_mode="read-only", could not
    // write; resumed again under workspace-write, wrote. Enforced, not merely
    // accepted - the descriptor's previous resumeRender: null understated it.
    const ro = buildResumeArgv(codexCli, { sessionId: tid, prompt: "p", sandbox: "read-only" });
    const rw = buildResumeArgv(codexCli, {
      sessionId: tid,
      prompt: "p",
      sandbox: "workspace-write",
    });
    expect(ro.indexOf("-c")).toBeGreaterThan(ro.indexOf("resume"));
    expect(rw).toContain('sandbox_mode="workspace-write"');
  });
});
