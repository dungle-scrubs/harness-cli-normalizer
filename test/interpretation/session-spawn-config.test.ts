/** Session launch flags use the run renderers where verified (ADR 0016). */
import { describe, expect, test } from "vitest";
import { buildSessionArgv, sessionResumeMemoryNote } from "../../src/interpretation/argv.js";
import { ArgvRefusalError } from "../../src/interpretation/refusal.js";
import { antigravityCli } from "../../src/knowledge/antigravity.js";
import { claudeCode } from "../../src/knowledge/claude-code.js";
import { codexCli } from "../../src/knowledge/codex.js";
import { cursorCli } from "../../src/knowledge/cursor.js";
import { piCli } from "../../src/knowledge/pi.js";

const sid = "eb04301d-8756-4a8b-ae3e-aac0e71f7265";

const refuse = (fn: () => unknown): ArgvRefusalError => {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(ArgvRefusalError);
    return err as ArgvRefusalError;
  }
  throw new Error("expected an ArgvRefusalError");
};

describe("buildSessionArgv run spawn configuration (claude)", () => {
  test("the system-prompt pair renders exactly as a one-shot launch renders it", () => {
    const argv = buildSessionArgv(claudeCode, {
      sessionId: sid,
      systemPrompt: "You are a terse echo.",
      appendSystemPrompt: "End every reply with WALRUS.",
    });
    // issue #48: the replacement pairs the dynamic-section exclusion, the
    // same token order a one-shot launch renders.
    expect(argv.slice(argv.indexOf("--exclude-dynamic-system-prompt-sections"))).toEqual([
      "--exclude-dynamic-system-prompt-sections",
      "--system-prompt",
      "You are a terse echo.",
      "--append-system-prompt",
      "End every reply with WALRUS.",
    ]);
  });

  test("an empty system prompt refuses with the run lane's own validation", () => {
    const err = refuse(() => buildSessionArgv(claudeCode, { sessionId: sid, systemPrompt: "" }));
    expect(err.issue).toBe("invalid-option-value");
    expect(err.option).toBe("systemPrompt");
    expect(err.supported).toEqual(["non-empty prompt text"]);
  });

  // issue #583: a lone surrogate has no UTF-8 or TOML spelling, so codex
  // would read the escape's backslash text instead of the prompt.
  test("a system prompt holding a lone surrogate refuses before rendering", () => {
    for (const h of [codexCli, claudeCode]) {
      for (const text of ["a\ud800b", "a\udc00b", "\ud800"]) {
        const err = refuse(() => buildSessionArgv(h, { sessionId: sid, systemPrompt: text }));
        expect(err.issue).toBe("invalid-option-value");
        expect(err.option).toBe("systemPrompt");
        expect(err.supported).toEqual(["well-formed Unicode text"]);
      }
    }
    // A surrogate pair is one well-formed character and renders.
    const argv = buildSessionArgv(codexCli, { sessionId: sid, systemPrompt: "a\ud83d\ude00b" });
    expect(argv).toContain('instructions="a\ud83d\ude00b"');
  });

  test("the extensions and skills facets render the run spellings", () => {
    const argv = buildSessionArgv(claudeCode, {
      sessionId: sid,
      discovery: { extensions: false, skills: false },
    });
    // extensions facet: --setting-sources project (claude's only spelling) -
    // exactly once, because that pair is also the session's curated
    // default and the assembly emits the identical pair one time only.
    expect(argv.filter((token) => token === "--setting-sources")).toHaveLength(1);
    expect(argv[argv.indexOf("--setting-sources") + 1]).toBe("project");
    // skills facet: --disable-slash-commands (a full skills-off switch).
    expect(argv).toContain("--disable-slash-commands");
  });

  test("the tools facet stays a permission dimension, refused as on a turn", () => {
    const err = refuse(() =>
      buildSessionArgv(claudeCode, { sessionId: sid, discovery: { tools: false } }),
    );
    expect(err.issue).toBe("unsupported-option-facet");
    expect(err.facet).toBe("tools");
  });

  test("the passthrough tail is appended after the session flags, verbatim", () => {
    const argv = buildSessionArgv(claudeCode, {
      sessionId: sid,
      passthrough: ["--restricted", "--permission-prompts", "none"],
    });
    expect(argv.indexOf("--restricted")).toBeGreaterThan(argv.indexOf(sid));
    expect(argv.slice(argv.indexOf("--restricted"))).toEqual([
      "--restricted",
      "--permission-prompts",
      "none",
    ]);
    // The bare hcn `--` separator is never rendered (ADR 0003).
    expect(argv).not.toContain("--");
  });

  test("a tail repeating the setting pair stays verbatim - the dedupe never touches it", () => {
    const argv = buildSessionArgv(claudeCode, {
      sessionId: sid,
      passthrough: ["--setting-sources", "project"],
    });
    expect(argv.filter((token) => token === "--setting-sources")).toHaveLength(2);
  });

  test("the full research-style spawn configuration pins one argv", () => {
    const argv = buildSessionArgv(claudeCode, {
      sessionId: sid,
      model: "haiku",
      effort: "medium",
      tools: ["read", "grep", "glob"],
      autonomy: false,
      systemPrompt: "Research only.",
      discovery: { extensions: false, skills: false },
      passthrough: [
        "--restricted",
        "--disable-slash-commands",
        "--settings",
        '{"sandbox":{"enabled":true}}',
        "--strict-mcp-config",
        "--mcp-config",
        '{"mcpServers":{}}',
        "--permission-prompts",
        "none",
        "--no-session-persistence",
      ],
    });
    // The session prefix is unchanged; the run spawn configuration and the
    // tail ride after the session id, in the one order the shared render
    // owners emit (discovery facets, then the system-prompt pair).
    expect(argv.slice(0, 12)).toEqual([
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
      sid,
    ]);
    expect(argv[argv.indexOf("--model") + 1]).toBe("claude-haiku-5-5");
    expect(argv[argv.indexOf("--effort") + 1]).toBe("medium");
    // The tool grant renders the same shape a one-shot turn renders: the
    // include flag plus the complement deny, which keeps the granted names
    // out (checked by exact name, not substring).
    expect(argv[argv.indexOf("--allowedTools") + 1]).toBe("Read,Grep,Glob");
    expect(argv).toContain("--disallowedTools");
    const denied = String(argv[argv.indexOf("--disallowedTools") + 1]).split(",");
    expect(denied).not.toContain("Read");
    expect(denied).not.toContain("Grep");
    expect(denied).not.toContain("Glob");
    expect(argv.slice(argv.indexOf("--disable-slash-commands"))).toEqual([
      "--disable-slash-commands",
      "--exclude-dynamic-system-prompt-sections",
      "--system-prompt",
      "Research only.",
      "--restricted",
      "--disable-slash-commands",
      "--settings",
      '{"sandbox":{"enabled":true}}',
      "--strict-mcp-config",
      "--mcp-config",
      '{"mcpServers":{}}',
      "--permission-prompts",
      "none",
      "--no-session-persistence",
    ]);
  });

  test("an explicit setting-source selection and --no-extensions refuse together, as on run", () => {
    const err = refuse(() =>
      buildSessionArgv(claudeCode, {
        sessionId: sid,
        settingSources: ["user", "project"],
        discovery: { extensions: false },
      }),
    );
    expect(err.issue).toBe("mutually-exclusive-options");
    expect(err.option).toBe("settingSources");
  });
});

describe("buildSessionArgv refuses the spawn configuration elsewhere", () => {
  test("an append system prompt refuses on codex even though its turn grammar has one", () => {
    const err = refuse(() =>
      buildSessionArgv(codexCli, { sessionId: sid, appendSystemPrompt: "x" }),
    );
    expect(err.issue).toBe("unsupported-option");
    expect(err.option).toBe("appendSystemPrompt");
    expect(err.supported).toEqual(["claude", "pi"]);
  });

  test("codex takes the system prompt but refuses a facet it declares nothing for", () => {
    const argv = buildSessionArgv(codexCli, { sessionId: sid, systemPrompt: "be brief" });
    const at = argv.indexOf('instructions="be brief"');
    expect(argv.slice(at - 1, at + 1)).toEqual(["-c", 'instructions="be brief"']);
    const err = refuse(() =>
      buildSessionArgv(codexCli, { sessionId: sid, discovery: { skills: false } }),
    );
    expect(err.issue).toBe("unsupported-option");
    expect(err.option).toBe("discovery");
    expect(err.facet).toBe("skills");
    // Only harnesses that render the skills facet on a session, not every
    // harness whose session takes some run spawn configuration.
    expect(err.supported).toEqual(["claude", "pi"]);
  });

  test("only a harness that replays its start context notes memory on resume", () => {
    expect(sessionResumeMemoryNote(codexCli, false, true)).toContain("memory = false");
    expect(sessionResumeMemoryNote(codexCli, false, false)).toBeUndefined();
    expect(sessionResumeMemoryNote(claudeCode, false, true)).toBeUndefined();
    expect(sessionResumeMemoryNote(piCli, false, true)).toBeUndefined();
    // A descriptor with no session grammar at all writes none either.
    expect(
      sessionResumeMemoryNote({ ...codexCli, sessionMode: null }, false, true),
    ).toBeUndefined();
  });

  test("a facet only pi renders names only pi", () => {
    const err = refuse(() =>
      buildSessionArgv(codexCli, { sessionId: sid, discovery: { instructionFiles: false } }),
    );
    expect(err.facet).toBe("instructionFiles");
    expect(err.supported).toEqual(["pi"]);
  });

  test("the skills facet refuses on antigravity, with the facet named", () => {
    const err = refuse(() =>
      buildSessionArgv(antigravityCli, { sessionId: sid, discovery: { skills: false } }),
    );
    expect(err.issue).toBe("unsupported-option");
    expect(err.option).toBe("discovery");
    expect(err.facet).toBe("skills");
    expect(err.supported).toEqual(["claude", "pi"]);
  });

  test("the extensions facet refuses on the cursor SDK session", () => {
    const err = refuse(() =>
      buildSessionArgv(cursorCli, {
        sessionId: "agent-11111111-1111-4111-8111-111111111111",
        discovery: { extensions: false },
      }),
    );
    expect(err.issue).toBe("unsupported-option");
    expect(err.supported).toEqual(["claude", "pi"]);
  });

  test("a passthrough tail refuses on the cursor SDK worker", () => {
    const err = refuse(() =>
      buildSessionArgv(cursorCli, {
        sessionId: "agent-11111111-1111-4111-8111-111111111111",
        passthrough: ["--restricted"],
      }),
    );
    expect(err.issue).toBe("unsupported-passthrough");
    expect(err.supported).toEqual([
      "no passthrough tail: the cursor SDK worker takes no native CLI flags",
    ]);
  });
});

describe("Pi RPC session flags", () => {
  const flags = ["-nt", "-ne", "-ns", "-nc", "-np", "--no-themes", "--no-mcp", "--no-approve"];
  for (const isResume of [false, true]) {
    test(`closed argv, isResume=${isResume}`, () => {
      expect(
        buildSessionArgv(piCli, {
          sessionId: sid,
          isResume,
          systemPrompt: "Text",
          appendSystemPrompt: "More",
          passthrough: flags,
        }),
      ).toEqual([
        "pi",
        "--mode",
        "rpc",
        "--session-id",
        sid,
        "--system-prompt",
        "Text",
        "--append-system-prompt",
        "More",
        ...flags,
      ]);
    });
  }
  for (const flag of [
    "--mode",
    "--session-id",
    "--session",
    "--no-session",
    "-c",
    "--continue",
    "-r",
    "--resume",
    "--mode=json",
    "--session-id=other",
    "--restricted",
    "-e",
    "positional",
  ]) {
    test(`refuses ${flag} even after a verified switch`, () => {
      const err = refuse(() =>
        buildSessionArgv(piCli, { sessionId: sid, passthrough: ["-nt", flag] }),
      );
      expect(err.issue).toBe("unsupported-passthrough");
      expect(err.message).toContain(flag.split("=")[0]);
      expect(err.supported).toEqual(flags);
    });
  }
});

describe("buildSessionArgv memory (issue #577)", () => {
  test("codex renders --disable memories for memory off, fresh and resumed alike", () => {
    for (const isResume of [false, true]) {
      expect(buildSessionArgv(codexCli, { sessionId: sid, isResume, memory: false })).toEqual([
        "codex",
        "app-server",
        "--disable",
        "memories",
      ]);
      expect(buildSessionArgv(codexCli, { sessionId: sid, isResume, memory: true })).toEqual([
        "codex",
        "app-server",
      ]);
    }
  });

  test("an env-only or empty memory rendering adds no argv token", () => {
    const claude = buildSessionArgv(claudeCode, { sessionId: sid, memory: false });
    expect(claude).toEqual(buildSessionArgv(claudeCode, { sessionId: sid }));
    const pi = buildSessionArgv(piCli, { sessionId: sid, memory: false });
    expect(pi).toEqual(buildSessionArgv(piCli, { sessionId: sid }));
  });

  test("a harness with no memory spec renders nothing; the CLI reports the divergence", () => {
    expect(buildSessionArgv(antigravityCli, { sessionId: sid, memory: false })).toEqual(
      buildSessionArgv(antigravityCli, { sessionId: sid }),
    );
  });

  test("argv memory tokens on a session grammar that does not declare them refuse", () => {
    const { memory: _declared, ...sessionMode } = codexCli.sessionMode ?? {};
    const undeclared = { ...codexCli, sessionMode } as typeof codexCli;
    const err = refuse(() => buildSessionArgv(undeclared, { sessionId: sid, memory: false }));
    expect(err.issue).toBe("unsupported-option");
    expect(err.option).toBe("memory");
    expect(err.supported).toContain("codex");
    // Memory on renders no token, so it needs no declaration.
    expect(buildSessionArgv(undeclared, { sessionId: sid, memory: true })).toEqual([
      "codex",
      "app-server",
    ]);
  });
});
