/**
 * Issue #577: a codex session that reports memory off launches with
 * memories disabled. The preview, a fresh launch and a resume all carry
 * `--disable memories` on the app-server argv; memory on carries nothing.
 *
 * Synthetic processes: the fake peer records its argv and never answers
 * the identity probe. They prove the argv, not that codex enforces it
 * (that is verified live in .evidence/codex-session-memory/).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { runCliFixture, runtimes } from "./session-fixture.js";

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const MEMORY_OFF = ["codex", "app-server", "--disable", "memories"];
const MEMORY_ON = ["codex", "app-server"];

const preview = (runtime: string, flags: readonly string[]): string[] => {
  const result = runCliFixture(runtime, [
    "inspect",
    "codex",
    "--argv",
    "--mode",
    "headless-session",
    ...flags,
  ]);
  expect(result.status, result.stderr).toBe(0);
  return JSON.parse(result.stdout) as string[];
};

/** The argv the fake codex was spawned with, without the interpreter and
 * script path the kernel puts in front of it. */
const launch = (runtime: string, flags: readonly string[], store = false): string[] => {
  const result = runCliFixture(runtime, ["session", "codex", "--json", ...flags], {
    binaries: ["codex"],
    setup: (root) => {
      if (!store) return;
      const directory = join(root, ".codex", "sessions", "2026", "12", "15");
      mkdirSync(directory, { recursive: true });
      writeFileSync(join(directory, `rollout-fixture-${SESSION_ID}.jsonl`), "{}\n");
    },
  });
  expect(result.spawned, result.stderr).toBe(true);
  return ["codex", ...(result.argv?.slice(2) ?? [])];
};

for (const runtime of runtimes) {
  test(`${runtime}: memory off by default renders --disable memories on preview and launch`, () => {
    expect(preview(runtime, [])).toEqual(MEMORY_OFF);
    expect(launch(runtime, [])).toEqual(MEMORY_OFF);
  });

  test(`${runtime}: --no-memory renders --disable memories on preview, launch and resume`, () => {
    expect(preview(runtime, ["--no-memory"])).toEqual(MEMORY_OFF);
    expect(launch(runtime, ["--no-memory"])).toEqual(MEMORY_OFF);
    expect(launch(runtime, ["--no-memory", "--resume", SESSION_ID], true)).toEqual(MEMORY_OFF);
  });

  test(`${runtime}: --memory renders no memory switch on preview, launch and resume`, () => {
    expect(preview(runtime, ["--memory"])).toEqual(MEMORY_ON);
    expect(launch(runtime, ["--memory"])).toEqual(MEMORY_ON);
    expect(launch(runtime, ["--memory", "--resume", SESSION_ID], true)).toEqual(MEMORY_ON);
  });
}
