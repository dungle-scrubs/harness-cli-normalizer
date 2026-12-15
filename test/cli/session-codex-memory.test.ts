/**
 * Issue #577: a codex session that reports memory off launches with
 * memories disabled. The preview, a fresh launch and a resume all carry
 * `--disable memories` on the app-server argv; memory on carries nothing.
 *
 * A resume reports that the switch governs threads codex starts: a resumed
 * thread keeps the memory context it recorded when it started.
 *
 * Synthetic processes: the fake peer records its argv and never answers
 * the identity probe. They prove the argv, not that codex enforces it
 * (that is verified live in .evidence/codex-session-memory/).
 */
import { join } from "node:path";
import { expect, test } from "vitest";
import { runCliFixture, runtimes, writeCodexRollout } from "./session-fixture.js";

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
const launchRun = (runtime: string, flags: readonly string[], store = false) => {
  const result = runCliFixture(runtime, ["session", "codex", "--json", ...flags], {
    binaries: ["codex"],
    setup: (root) => {
      if (store) writeCodexRollout(join(root, ".codex"), SESSION_ID);
    },
  });
  expect(result.spawned, result.stderr).toBe(true);
  return result;
};
const launch = (runtime: string, flags: readonly string[], store = false): string[] => [
  "codex",
  ...(launchRun(runtime, flags, store).argv?.slice(2) ?? []),
];

const RESUME_NOTE = "a resumed codex thread keeps the memory context it recorded when it started";

for (const runtime of runtimes) {
  test(`${runtime}: memory off by default renders --disable memories on preview, launch and resume`, () => {
    expect(preview(runtime, [])).toEqual(MEMORY_OFF);
    expect(launch(runtime, [])).toEqual(MEMORY_OFF);
    expect(launch(runtime, ["--resume", SESSION_ID], true)).toEqual(MEMORY_OFF);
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

  test(`${runtime}: a resume reports that memory follows the thread's start; a fresh launch does not`, () => {
    expect(launchRun(runtime, ["--no-memory", "--resume", SESSION_ID], true).stderr).toContain(
      `divergence: memory = false applies to threads codex starts; ${RESUME_NOTE}`,
    );
    expect(launchRun(runtime, ["--no-memory"]).stderr).not.toContain(RESUME_NOTE);
    const previewed = runCliFixture(runtime, [
      "inspect",
      "codex",
      "--argv",
      "--mode",
      "headless-session",
      "--resume",
      SESSION_ID,
    ]);
    expect(previewed.stderr).toContain(RESUME_NOTE);
  });
}
