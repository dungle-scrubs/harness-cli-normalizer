/**
 * Issue #604: Cursor and Antigravity have no memory switch. With no memory
 * value anywhere, a session falls back to the harness's native memory and
 * reports the divergence on stderr. An explicit value (--memory, --no-memory,
 * or a `memory` key in either config tier) refuses at launch with the same
 * refusal the session preview gives, before anything spawns, as Muse does.
 *
 * Antigravity runs a fake `agy` that records its argv; Cursor runs the real
 * worker over the scripted fake SDK. Neither reaches a model.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { runCliWithFakeSdk } from "./cursor-sdk-fixture.js";
import { cliFixtureTmpdir } from "./fixture-tmpdir.js";
import { runCliFixture, runtimes } from "./session-fixture.js";

const DIVERGENCE = 'divergence: profile "memory" not expressible on';

type Source =
  | { readonly kind: "flag"; readonly flag: "--memory" | "--no-memory" }
  | { readonly kind: "config"; readonly tier: "user" | "project"; readonly memory: boolean };

const explicit: readonly Source[] = [
  { kind: "flag", flag: "--memory" },
  { kind: "flag", flag: "--no-memory" },
  { kind: "config", tier: "user", memory: false },
  { kind: "config", tier: "project", memory: true },
];

const label = (source: Source): string =>
  source.kind === "flag" ? source.flag : `${source.tier} config memory ${source.memory}`;
const flagsOf = (source: Source): string[] => (source.kind === "flag" ? [source.flag] : []);
const writeConfig = (root: string, source: Source): void => {
  if (source.kind !== "config") return;
  const dir = source.tier === "user" ? join(root, "hcn") : join(root, ".hcn");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "config.json"), JSON.stringify({ version: 1, memory: source.memory }));
};

/** The failure record's refusal fields. */
const refusalOf = (stdout: string) => {
  const failure = stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .find((record) => record.kind === "failure");
  return failure === undefined
    ? undefined
    : { issue: failure.issue, option: failure.option, message: failure.message };
};

for (const runtime of runtimes) {
  describe(`${runtime}: antigravity session memory`, () => {
    const preview = (source: Source) =>
      runCliFixture(
        runtime,
        [
          "inspect",
          "antigravity",
          "--argv",
          "--json",
          "--mode",
          "headless-session",
          ...flagsOf(source),
        ],
        { binaries: ["agy"], setup: (root) => writeConfig(root, source) },
      );
    const launch = (source: Source | undefined) =>
      runCliFixture(
        runtime,
        ["session", "antigravity", "--json", ...(source === undefined ? [] : flagsOf(source))],
        { binaries: ["agy"], setup: (root) => source && writeConfig(root, source) },
      );

    for (const source of explicit) {
      test(`${label(source)} refuses at launch as the preview does, before spawning`, () => {
        const shown = preview(source);
        expect(shown.status, shown.stderr).toBe(2);
        const launched = launch(source);
        expect(launched.status, launched.stderr).toBe(2);
        expect(launched.spawned).toBe(false);
        expect(refusalOf(launched.stdout)).toEqual(refusalOf(shown.stdout));
        expect(refusalOf(launched.stdout)).toMatchObject({
          issue: "unsupported-option",
          option: "memory",
        });
        expect(launched.stderr).not.toContain(DIVERGENCE);
      });
    }

    test("no memory value starts on the native default and reports the divergence", () => {
      const launched = launch(undefined);
      expect(launched.spawned, launched.stderr).toBe(true);
      expect(launched.stderr).toContain(`${DIVERGENCE} antigravity; harness default applies`);
    });
  });
}

describe("cursor session memory (fake SDK worker)", () => {
  const sources = explicit.filter((source) => source.kind === "flag" || source.tier === "project");

  const inProject = async <T>(source: Source, body: (cwd: string) => Promise<T>): Promise<T> => {
    const cwd = mkdtempSync(join(cliFixtureTmpdir(), "hcn-cursor-memory-"));
    try {
      writeConfig(cwd, source);
      return await body(cwd);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  };

  for (const source of sources) {
    test(`${label(source)} refuses at launch as the preview does, before the worker opens`, async () => {
      await inProject(source, async (cwd) => {
        const shown = await runCliWithFakeSdk({
          script: {},
          cwd,
          args: [
            "inspect",
            "cursor",
            "--argv",
            "--json",
            "--mode",
            "headless-session",
            ...flagsOf(source),
          ],
        });
        const launched = await runCliWithFakeSdk({
          script: {},
          cwd,
          args: ["session", "cursor", "--json", ...flagsOf(source)],
        });
        try {
          expect(shown.status, shown.stderr).toBe(2);
          expect(launched.status, launched.stderr).toBe(2);
          expect(launched.calls).toEqual([]);
          expect(refusalOf(launched.stdout)).toEqual(refusalOf(shown.stdout));
          expect(refusalOf(launched.stdout)).toMatchObject({
            issue: "unsupported-option",
            option: "memory",
          });
          expect(launched.stderr).not.toContain(DIVERGENCE);
        } finally {
          shown.cleanup();
          launched.cleanup();
        }
      });
    });
  }

  test("no memory value starts on the native default and reports the divergence", async () => {
    const launched = await runCliWithFakeSdk({
      script: {},
      args: ["session", "cursor", "--json"],
    });
    try {
      expect(launched.status, launched.stderr).toBe(0);
      expect(launched.stderr).toContain(`${DIVERGENCE} cursor; harness default applies`);
    } finally {
      launched.cleanup();
    }
  });
});
