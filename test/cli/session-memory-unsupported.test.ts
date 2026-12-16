/**
 * Issue #604: Cursor and Antigravity have no memory switch. With no memory
 * value anywhere, a session falls back to the harness's native memory and
 * reports the divergence on stderr. An explicit value (--memory, --no-memory,
 * or a `memory` key in either config tier) refuses at launch with the same
 * refusal the session preview gives, before anything spawns, as Muse does.
 * Beside another refused option, the launch reports the refusal the preview
 * reports: the argv and resume-id checks come before the memory check, and
 * all of them before the launch's own store lookup.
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
const BARE_UUID = "11111111-1111-4111-8111-111111111111";

/** One refused launch: its flags, an optional config tier holding a memory
 * value, and the refusal fields both surfaces owe. */
interface Case {
  readonly label: string;
  readonly flags: readonly string[];
  readonly config?: { readonly tier: "user" | "project"; readonly memory: boolean };
  readonly owed: { readonly issue: string; readonly option?: string };
  /** The preview words this refusal differently (issue #609): compare every
   * field but the message. */
  readonly messageDiffers?: true;
}

const MEMORY = { issue: "unsupported-option", option: "memory" } as const;

const memoryCases: readonly Case[] = [
  { label: "--memory", flags: ["--memory"], owed: MEMORY },
  { label: "--no-memory", flags: ["--no-memory"], owed: MEMORY },
  {
    label: "user config memory false",
    flags: [],
    config: { tier: "user", memory: false },
    owed: MEMORY,
  },
  {
    label: "project config memory true",
    flags: [],
    config: { tier: "project", memory: true },
    owed: MEMORY,
  },
];

/** An argv refusal outranks memory on both surfaces. */
const accessCase: Case = {
  label: "--access read beside --no-memory",
  flags: ["--access", "read", "--no-memory"],
  owed: { issue: "unsupported-option", option: "access" },
};

/** The options' checks precede the launch's store lookup: a resume id the
 * store does not hold still refuses on memory, as the preview (which never
 * reads the store) does. */
const absentStoreCase: Case = {
  label: "--resume of a session the store lacks beside --no-memory",
  flags: ["--resume", BARE_UUID, "--no-memory"],
  owed: MEMORY,
};

const writeConfig = (root: string, config: Case["config"]): void => {
  if (config === undefined) return;
  const dir = config.tier === "user" ? join(root, "hcn") : join(root, ".hcn");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "config.json"), JSON.stringify({ version: 1, memory: config.memory }));
};

const recordsOf = (stdout: string): Record<string, unknown>[] =>
  stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);

/** The launch owes the preview's whole failure record, then `closed`
 * carrying the same refusal; the preview ends with `done`. */
const withoutMessage = (record: Record<string, unknown> | undefined) => {
  const { message: _message, ...rest } = record ?? {};
  return rest;
};
const expectSameRefusal = (previewOut: string, launchOut: string, c: Case): void => {
  const { owed } = c;
  const shown = recordsOf(previewOut);
  const launched = recordsOf(launchOut);
  expect(shown.map((record) => record.kind)).toEqual(["failure", "done"]);
  expect(launched.map((record) => record.kind)).toEqual(["failure", "closed"]);
  if (c.messageDiffers === true) {
    expect(withoutMessage(launched[0])).toEqual(withoutMessage(shown[0]));
  } else {
    expect(launched[0]).toEqual(shown[0]);
  }
  expect(launched[0]).toMatchObject(owed);
  if (owed.option === undefined) expect(launched[0]).not.toHaveProperty("option");
  expect(launched[1]?.failure).toMatchObject({ issue: owed.issue });
};

const previewArgs = (harness: string, flags: readonly string[]): string[] => [
  "inspect",
  harness,
  "--argv",
  "--json",
  "--mode",
  "headless-session",
  ...flags,
];

for (const runtime of runtimes) {
  describe(`${runtime}: antigravity session memory`, () => {
    const run = (args: readonly string[], config: Case["config"]) =>
      runCliFixture(runtime, args, {
        binaries: ["agy"],
        setup: (root) => writeConfig(root, config),
      });

    for (const c of [...memoryCases, accessCase, absentStoreCase]) {
      test(`${c.label} refuses at launch as the preview does, before spawning`, () => {
        const shown = run(previewArgs("antigravity", c.flags), c.config);
        expect(shown.status, shown.stderr).toBe(2);
        const launched = run(["session", "antigravity", "--json", ...c.flags], c.config);
        expect(launched.status, launched.stderr).toBe(2);
        expect(launched.spawned).toBe(false);
        expectSameRefusal(shown.stdout, launched.stdout, c);
        expect(launched.stderr).not.toContain(DIVERGENCE);
      });
    }

    test("no memory value starts on the native default and reports the divergence", () => {
      const launched = run(["session", "antigravity", "--json"], undefined);
      expect(launched.spawned, launched.stderr).toBe(true);
      expect(launched.stderr).toContain(`${DIVERGENCE} antigravity; harness default applies`);
    });
  });
}

describe("cursor session memory (fake SDK worker)", () => {
  // The fake-SDK fixture owns HCN_CONFIG_DIR, so the user tier is covered on
  // antigravity, through the same resolution.
  const cases: readonly Case[] = [
    ...memoryCases.filter((c) => c.config?.tier !== "user"),
    accessCase,
    {
      label: "a bare resume UUID beside --no-memory",
      flags: ["--resume", BARE_UUID, "--no-memory"],
      owed: { issue: "invalid-option-value" },
      messageDiffers: true,
    },
  ];

  const inProject = async (config: Case["config"], body: (cwd: string) => Promise<void>) => {
    const cwd = mkdtempSync(join(cliFixtureTmpdir(), "hcn-cursor-memory-"));
    try {
      writeConfig(cwd, config);
      await body(cwd);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  };

  for (const c of cases) {
    test(`${c.label} refuses at launch as the preview does, before the worker opens`, async () => {
      await inProject(c.config, async (cwd) => {
        const shown = await runCliWithFakeSdk({
          script: {},
          cwd,
          args: previewArgs("cursor", c.flags),
        });
        const launched = await runCliWithFakeSdk({
          script: {},
          cwd,
          args: ["session", "cursor", "--json", ...c.flags],
        });
        try {
          expect(shown.status, shown.stderr).toBe(2);
          expect(launched.status, launched.stderr).toBe(2);
          expect(launched.calls).toEqual([]);
          expectSameRefusal(shown.stdout, launched.stdout, c);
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
