/**
 * Issue #443: the session preview. `hcn inspect <harness> --argv --mode
 * headless-session` previews the argv a SESSION would spawn - the same
 * builder the spawn uses - so the preview and the spawn agree by
 * construction. The preview names the session it previews: --resume
 * previews a resumed one, --session-id a fresh one, and neither previews
 * the stable placeholder id.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { expect, test } from "vitest";
import { claudeCode } from "../../src/knowledge/claude-code.js";
import { cliFixtureTmpdir } from "./fixture-tmpdir.js";

const cli = resolve("dist/cli.js");
const runtimes = ["node", "bun"].map((name) =>
  execFileSync("which", [name], { encoding: "utf8" }).trim(),
);

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const PREVIEW_ID = "00000000-0000-4000-8000-000000000000";

const runInspect = (runtime: string, args: readonly string[]) => {
  const root = mkdtempSync(join(cliFixtureTmpdir(), "hcn-inspect-session-"));
  const bin = join(root, "bin");
  mkdirSync(bin);
  // The runtime report asks the installed harness for its version; the
  // fake answers so the preview can complete.
  writeFileSync(
    join(bin, "claude"),
    `#!/bin/sh\nprintf '%s\\n' '${claudeCode.verifiedAgainst}'\n`,
    { mode: 0o700 },
  );
  try {
    const result = spawnSync(runtime, [cli, "inspect", ...args], {
      cwd: root,
      env: {
        HOME: root,
        PATH: `${bin}:${dirname(runtime)}:/usr/bin:/bin`,
        XDG_CONFIG_HOME: root,
        XDG_STATE_HOME: root,
        HCN_CONFIG_DIR: join(root, "config"),
        HCN_STATE_DIR: join(root, "state"),
      },
      encoding: "utf8",
      timeout: 20000,
    });
    expect(result.error).toBeUndefined();
    return { status: result.status, stderr: result.stderr, stdout: result.stdout };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

const argvOf = (stdout: string): string[] => JSON.parse(stdout) as string[];
const flagValue = (argv: readonly string[], flag: string): string | undefined => {
  const at = argv.indexOf(flag);
  return at === -1 ? undefined : argv[at + 1];
};

for (const runtime of runtimes) {
  test(`${runtime}: Pi previews all discovery switches and refuses native mode overrides`, () => {
    const args = [
      "pi",
      "--argv",
      "--mode",
      "headless-session",
      "--no-tools",
      "--no-instruction-files",
      "--no-extensions",
      "--no-skills",
    ];
    const result = runInspect(runtime, args);
    expect(result.status, result.stderr).toBe(0);
    expect(argvOf(result.stdout)).toEqual([
      "pi",
      "--mode",
      "rpc",
      "--session-id",
      PREVIEW_ID,
      "-nt",
      "-nc",
      "-ne",
      "-ns",
    ]);
    const conflict = runInspect(runtime, [...args, "--", "--mode", "json"]);
    expect(conflict.status).toBe(2);
    expect(conflict.stderr).toContain("refuses --mode after --");
  });

  test(`${runtime}: the session preview accepts the question mode a session launch takes`, () => {
    const base = ["pi", "--argv", "--mode", "headless-session", "--model", "fixture/model"];
    const plain = runInspect(runtime, base);
    const withQuestions = runInspect(runtime, [...base, "--questions", "none"]);
    expect(plain.status, plain.stderr).toBe(0);
    expect(withQuestions.status, withQuestions.stderr).toBe(0);
    expect(argvOf(withQuestions.stdout)).toEqual(argvOf(plain.stdout));
  });

  test(`${runtime}: the session preview names the placeholder id when none is given`, () => {
    const result = runInspect(runtime, ["claude", "--argv", "--mode", "headless-session"]);
    expect(result.status, result.stderr).toBe(0);
    const argv = argvOf(result.stdout);
    expect(flagValue(argv, "--session-id")).toBe(PREVIEW_ID);
    expect(result.stderr).toContain("argv:");
  });

  test(`${runtime}: the session preview renders a permission dimension`, () => {
    const result = runInspect(runtime, [
      "claude",
      "--argv",
      "--mode",
      "headless-session",
      "--tools",
      "read",
    ]);
    expect(result.status, result.stderr).toBe(0);
    const argv = argvOf(result.stdout);
    expect(flagValue(argv, "--allowedTools")).toBe("Read");
  });

  test(`${runtime}: the session preview names a resumed session`, () => {
    const result = runInspect(runtime, [
      "claude",
      "--argv",
      "--mode",
      "headless-session",
      "--resume",
      SESSION_ID,
    ]);
    expect(result.status, result.stderr).toBe(0);
    const argv = argvOf(result.stdout);
    expect(flagValue(argv, "--resume")).toBe(SESSION_ID);
  });

  test(`${runtime}: the session preview names a fresh session`, () => {
    const result = runInspect(runtime, [
      "claude",
      "--argv",
      "--mode",
      "headless-session",
      "--session-id",
      SESSION_ID,
    ]);
    expect(result.status, result.stderr).toBe(0);
    const argv = argvOf(result.stdout);
    expect(flagValue(argv, "--session-id")).toBe(SESSION_ID);
  });

  test(`${runtime}: two answers to one question refuse`, () => {
    const result = runInspect(runtime, [
      "claude",
      "--argv",
      "--mode",
      "headless-session",
      "--resume",
      SESSION_ID,
      "--session-id",
      SESSION_ID,
    ]);
    expect(result.status, result.stderr).toBe(2);
    expect(result.stderr).toContain("--resume or --session-id");
  });

  test(`${runtime}: runtime inspection also refuses conflicting session aliases`, () => {
    const result = runInspect(runtime, [
      "claude",
      "--runtime",
      "--mode",
      "headless-session",
      "--resume",
      SESSION_ID,
      "--session-id",
      SESSION_ID,
    ]);
    expect(result.status, result.stderr).toBe(2);
    expect(result.stderr).toContain("--resume or --session-id");
  });

  test(`${runtime}: an unusable session id refuses`, () => {
    const result = runInspect(runtime, [
      "claude",
      "--argv",
      "--mode",
      "headless-session",
      "--session-id",
      "bogus",
    ]);
    expect(result.status, result.stderr).toBe(2);
    expect(result.stderr).toContain("session id");
  });

  test(`${runtime}: a session grammar without the permission capability refuses`, () => {
    const result = runInspect(runtime, [
      "codex",
      "--argv",
      "--mode",
      "headless-session",
      "--tools",
      "read",
    ]);
    expect(result.status, result.stderr).toBe(2);
    expect(result.stderr).toContain("carries no permission dimension");
  });

  test(`${runtime}: a permission refusal recommends only harnesses that render the option (issue #580)`, () => {
    const result = runInspect(runtime, [
      "codex",
      "--argv",
      "--mode",
      "headless-session",
      "--no-tools",
      "--json",
    ]);
    expect(result.status, result.stderr).toBe(2);
    expect(result.stderr).toContain("carries no permission dimension");
    // Claude's session takes the permission dimension but has no
    // tools-discovery facet; only pi renders --no-tools, so only pi is
    // recommended (message, hint and supported list all follow the option).
    expect(result.stderr).toContain("supported: pi");
    expect(result.stderr).toContain("hint: route this permission work to pi, or drop the option");
    expect(result.stderr).not.toContain("claude");
    const failure = JSON.parse(result.stdout.trim().split("\n")[0] ?? "{}") as {
      kind?: string;
      supported?: readonly string[];
    };
    expect(failure.kind).toBe("failure");
    expect(failure.supported).toEqual(["pi"]);
  });

  test(`${runtime}: the permission refusal's supported list follows the refused option`, () => {
    const result = runInspect(runtime, [
      "codex",
      "--argv",
      "--mode",
      "headless-session",
      "--autonomy",
    ]);
    expect(result.status, result.stderr).toBe(2);
    expect(result.stderr).toContain("carries no permission dimension");
    // pi has no unattended-run flag; claude renders one, so the refusal
    // names claude alone for --autonomy where it named pi alone for
    // --no-tools.
    expect(result.stderr).toContain("supported: claude");
    expect(result.stderr).not.toContain("supported: claude, pi");
  });

  test(`${runtime}: an unsupported preview option refuses`, () => {
    const result = runInspect(runtime, [
      "claude",
      "--argv",
      "--mode",
      "headless-session",
      "--isolation",
      "tool-free",
    ]);
    expect(result.status, result.stderr).toBe(2);
    expect(result.stderr).toContain("Unsupported persistent session preview options");
  });

  test(`${runtime}: the runtime report keeps its own format`, () => {
    const result = runInspect(runtime, [
      "claude",
      "--runtime",
      "--mode",
      "headless-session",
      "--resume",
      SESSION_ID,
    ]);
    expect(result.status, result.stderr).toBe(0);
    const facts = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(facts.argvKind).toBe("redacted-preview");
    expect(Array.isArray(facts.argv)).toBe(true);
    expect((facts.argv as string[]).indexOf("--resume")).toBeGreaterThan(-1);
  });

  test(`${runtime}: the plain session preview accepts the run spawn configuration and the tail`, () => {
    const result = runInspect(runtime, [
      "claude",
      "--argv",
      "--mode",
      "headless-session",
      "--system-prompt",
      "guide",
      "--append-system-prompt",
      "more text",
      "--no-skills",
      "--no-extensions",
      "--timeout",
      "5",
      "--",
      "--help",
      "--transcript",
    ]);
    expect(result.status, result.stderr).toBe(0);
    const argv = argvOf(result.stdout);
    expect(flagValue(argv, "--system-prompt")).toBe("guide");
    expect(argv).toContain("--exclude-dynamic-system-prompt-sections");
    expect(flagValue(argv, "--append-system-prompt")).toBe("more text");
    expect(argv).toContain("--disable-slash-commands");
    expect(argv).not.toContain("--timeout");
    expect(argv.slice(-2)).toEqual(["--help", "--transcript"]);
  });

  test(`${runtime}: session preview applies spawn redaction to both output streams`, () => {
    const marker = "token=synthetic-example";
    const result = runInspect(runtime, [
      "claude",
      "--argv",
      "--mode",
      "headless-session",
      "--system-prompt",
      marker,
      "--",
      marker,
    ]);
    expect(result.status, result.stderr).toBe(0);
    const argv = argvOf(result.stdout);
    expect(flagValue(argv, "--system-prompt")).toBe("[redacted]");
    expect(argv.at(-1)).toBe("[redacted]");
    expect(result.stderr).toContain("[redacted]");
    expect(result.stderr + result.stdout).not.toContain(marker);
  });

  test(`${runtime}: an explicit unsupported memory flag still refuses`, () => {
    const result = runInspect(runtime, [
      "cursor",
      "--argv",
      "--mode",
      "headless-session",
      "--no-memory",
      "--json",
    ]);
    expect(result.status).toBe(2);
    expect(JSON.parse(result.stdout.split("\n")[0] ?? "")).toMatchObject({
      kind: "failure",
      issue: "unsupported-option",
      option: "memory",
    });
  });

  test(`${runtime}: cursor previews its own session form and the memory divergence`, () => {
    const result = runInspect(runtime, ["cursor", "--argv", "--mode", "headless-session"]);
    expect(result.status, result.stderr).toBe(0);
    expect(argvOf(result.stdout)).toEqual(["hcn-cursor-sdk-worker"]);
    expect(result.stderr).toContain(
      'divergence: profile "memory" not expressible on cursor; harness default applies',
    );
    expect(result.stderr).not.toContain("provenance: memory");
  });

  test(`${runtime}: antigravity previews its own session form and the memory divergence`, () => {
    const result = runInspect(runtime, ["antigravity", "--argv", "--mode", "headless-session"]);
    expect(result.status, result.stderr).toBe(0);
    expect(argvOf(result.stdout)).toEqual([
      "agy",
      "--input-format",
      "stream-json",
      "--output-format",
      "stream-json",
    ]);
    expect(result.stderr).toContain(
      'divergence: profile "memory" not expressible on antigravity; harness default applies',
    );
    expect(result.stderr).not.toContain("provenance: memory");
  });

  test(`${runtime}: a session grammar without a passthrough placement refuses the tail`, () => {
    const result = runInspect(runtime, [
      "codex",
      "--argv",
      "--mode",
      "headless-session",
      "--",
      "--native",
    ]);
    expect(result.status, result.stderr).toBe(2);
    // The launch's own refusal (issue #602).
    expect(result.stderr).toContain("codex joins tokens after the -- separator");
  });
}
