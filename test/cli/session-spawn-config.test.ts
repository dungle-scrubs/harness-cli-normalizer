/**
 * hcn session run spawn configuration (ADR 0016): the CLI surface. A host
 * (Support V2's research lane) moves a `hcn run claude` invocation to
 * `hcn session claude --json` and steers the turn with
 * `{"op":"send","delivery":"steer",...}`: the system-prompt pair, the
 * discovery facets, the `--timeout` wall clock and the native passthrough
 * tail all ride the session spawn with the same meaning, validation and
 * rendering as on hcn run. A session harness whose grammar is not the run
 * grammar (pi, codex, cursor, antigravity) refuses exit 2 before spawn,
 * the same shape every other unsupported session flag refuses with.
 *
 * The timeout test runs against the real one-second clock: the fixture
 * child is a fake native peer, but the CLI process, the session runner and
 * the escalation are the shipped ones. These are synthetic processes: they
 * prove the argv and the lifecycle, never that the native harness enforces
 * anything.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { runCliFixture, runtimes } from "./session-fixture.js";

const SESSION_ID = "11111111-1111-4111-8111-111111111111";

/** The value that follows a flag in a captured argv. */
const flagValue = (argv: readonly string[], flag: string): string | undefined => {
  const at = argv.indexOf(flag);
  return at === -1 ? undefined : argv[at + 1];
};

for (const runtime of runtimes) {
  test(`${runtime}: the run spawn configuration rides a claude session spawn`, () => {
    const result = runCliFixture(
      runtime,
      [
        "session",
        "claude",
        "--json",
        "--system-prompt",
        "Research only.",
        "--append-system-prompt",
        "Cite file paths.",
        "--no-extensions",
        "--no-skills",
        "--",
        "--restricted",
        "--no-session-persistence",
        "--help",
      ],
      { binaries: ["claude"] },
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.spawned).toBe(true);
    const argv = result.argv ?? [];
    expect(flagValue(argv, "--session-id")).toBeDefined();
    expect(flagValue(argv, "--system-prompt")).toBe("Research only.");
    expect(argv).toContain("--exclude-dynamic-system-prompt-sections");
    expect(flagValue(argv, "--append-system-prompt")).toBe("Cite file paths.");
    // The extensions facet pins the same pair the session default renders;
    // the argv carries it once.
    expect(argv.filter((token) => token === "--setting-sources")).toHaveLength(1);
    expect(flagValue(argv, "--setting-sources")).toBe("project");
    expect(argv).toContain("--disable-slash-commands");
    // The tail rides verbatim after the session flags. A --help in the
    // tail is the harness's own flag, never hcn's help request.
    expect(argv.indexOf("--restricted")).toBeGreaterThan(argv.indexOf("--system-prompt"));
    expect(argv.slice(-3)).toEqual(["--restricted", "--no-session-persistence", "--help"]);
    expect(result.stdout).not.toContain("hcn session");
  });

  test(`${runtime}: an empty system prompt on a session refuses like it does on a run`, () => {
    const result = runCliFixture(runtime, ["session", "claude", "--json", "--system-prompt", ""], {
      binaries: ["claude"],
    });
    expect(result.status).toBe(2);
    expect(result.spawned).toBe(false);
    expect(result.events[0]).toMatchObject({
      kind: "failure",
      issue: "invalid-option-value",
      option: "systemPrompt",
    });
    expect(result.events.at(-1)).toMatchObject({ kind: "closed", cause: "failed" });
    expect(result.stderr).toMatch(/non-empty prompt text/);
  });

  test(`${runtime}: a bad --timeout value on a session refuses with the run lane's validation`, () => {
    const result = runCliFixture(runtime, ["session", "claude", "--json", "--timeout", "1.5"], {
      binaries: ["claude"],
    });
    expect(result.status).toBe(2);
    expect(result.spawned).toBe(false);
    expect(result.events[0]).toMatchObject({
      kind: "failure",
      issue: "invalid-option-value",
      option: "timeout",
    });
    expect(result.stderr).toMatch(/whole seconds, >= 0/);
  });

  test(`${runtime}: a pi session refuses the system prompt with exit 2, before spawn`, () => {
    const result = runCliFixture(runtime, ["session", "pi", "--json", "--system-prompt", "x"], {
      binaries: ["pi"],
    });
    expect(result.status).toBe(2);
    expect(result.spawned).toBe(false);
    expect(result.events[0]).toMatchObject({ kind: "failure", issue: "unsupported-option" });
    expect(result.events.at(-1)).toMatchObject({ kind: "closed", cause: "failed" });
    expect(result.stderr).toMatch(/cannot express option "systemPrompt"/);
    expect(result.stderr).toMatch(/supported: claude/);
  });

  test(`${runtime}: a pi session refuses the discovery facet with exit 2`, () => {
    const result = runCliFixture(runtime, ["session", "pi", "--json", "--no-skills"], {
      binaries: ["pi"],
    });
    expect(result.status).toBe(2);
    expect(result.spawned).toBe(false);
    expect(result.events[0]).toMatchObject({ kind: "failure", issue: "unsupported-option" });
    expect(result.stderr).toMatch(/facet "skills"/);
  });

  test(`${runtime}: a codex session refuses the native tail with exit 2`, () => {
    const result = runCliFixture(runtime, ["session", "codex", "--json", "--", "--restricted"], {
      binaries: ["codex"],
    });
    expect(result.status).toBe(2);
    expect(result.spawned).toBe(false);
    expect(result.events[0]).toMatchObject({ kind: "failure", issue: "unsupported-passthrough" });
    expect(result.stderr).toMatch(/hcn session claude -- <native args>/);
  });

  test(`${runtime}: an explicit --setting-sources with --no-extensions refuses together on a session`, () => {
    const result = runCliFixture(
      runtime,
      ["session", "claude", "--json", "--setting-sources", "user,project", "--no-extensions"],
      { binaries: ["claude"] },
    );
    expect(result.status).toBe(2);
    expect(result.spawned).toBe(false);
    expect(result.events[0]).toMatchObject({
      kind: "failure",
      issue: "mutually-exclusive-options",
    });
    expect(result.stderr).toMatch(/pick one/);
  });

  test(`${runtime}: --timeout ends a live session the way a stall ends it, exit 1`, () => {
    const result = runCliFixture(
      runtime,
      ["session", "claude", "--json", "--timeout", "1", "--session-id", SESSION_ID],
      {
        binaries: ["claude"],
        // One send, then EOF: the close drains on the open turn and the
        // wall clock is what bounds that drain.
        input: `${JSON.stringify({ op: "send", id: "in-1", text: "hi" })}\n`,
      },
    );
    expect(result.status).toBe(1);
    expect(result.spawned).toBe(true);
    const kinds = result.events.map((e) => e.kind);
    expect(kinds[0]).toBe("session");
    expect(kinds).toContain("turn");
    const done = result.events.find((e) => e.kind === "done") as Record<string, unknown>;
    expect(done.cause).toBe("stall");
    expect(done.failure).toMatchObject({ class: "timeout" });
    const closed = result.events.at(-1) as Record<string, unknown>;
    expect(closed.kind).toBe("closed");
    expect(closed.cause).toBe("stall");
    expect(closed.failure).toMatchObject({ class: "timeout" });
  }, 20_000);

  test(`${runtime}: a config-tier timeout bounds the session, and --timeout 0 disables it`, () => {
    // The wall clock resolves through the one behaviour owner a run uses
    // (arg > project > user), so the config key reaches sessions too, and
    // an explicit 0 is an explicit disable of the configured value.
    const config = JSON.stringify({ version: 1, timeout: 1 });
    const timed = runCliFixture(
      runtime,
      ["session", "claude", "--json", "--session-id", SESSION_ID],
      {
        binaries: ["claude"],
        setup: (root) => {
          mkdirSync(join(root, "config"), { recursive: true });
          writeFileSync(join(root, "config", "config.json"), config);
        },
        env: { HCN_CONFIG_DIR: "config" },
        input: `${JSON.stringify({ op: "send", id: "in-1", text: "hi" })}\n`,
      },
    );
    expect(timed.status).toBe(1);
    const closed = timed.events.at(-1) as Record<string, unknown>;
    expect(closed.kind).toBe("closed");
    expect(closed.cause).toBe("stall");
    expect(closed.failure).toMatchObject({ class: "timeout" });

    const disabled = runCliFixture(
      runtime,
      ["session", "claude", "--json", "--timeout", "0", "--session-id", SESSION_ID],
      {
        binaries: ["claude"],
        setup: (root) => {
          mkdirSync(join(root, "config"), { recursive: true });
          writeFileSync(join(root, "config", "config.json"), config);
        },
        env: { HCN_CONFIG_DIR: "config" },
        // EOF closes the session cleanly before any clock could fire.
        input: "",
      },
    );
    expect(disabled.status).toBe(0);
    expect(disabled.events.at(-1)).toMatchObject({ kind: "closed", cause: "clean" });
  }, 20_000);
}
