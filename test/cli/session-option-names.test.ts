/**
 * Issue #607: the options every session launch refuses by name refuse in the
 * session argv preview with the launch's own issue and option, and the launch
 * refuses them before anything spawns. --env and --native-settings-fingerprint
 * gained their names at launch in the same change.
 *
 * Claude, Codex, Pi and Antigravity run fake binaries that record a spawn;
 * Cursor runs the real worker over the scripted fake SDK and refuses before
 * the worker opens. No harness or model runs.
 */
import { describe, expect, test } from "vitest";
import { runCliWithFakeSdk } from "./cursor-sdk-fixture.js";
import { runCliFixture, runtimes } from "./session-fixture.js";

const refusedAtLaunch = {
  "--sandbox": [["--sandbox", "read-only"], "sandbox"],
  "--skills": [["--skills", "none"], "skills"],
  "--write": [["--write"], "write"],
  "--no-write": [["--no-write"], "write"],
  "--shell": [["--shell"], "shell"],
  "--no-shell": [["--no-shell"], "shell"],
  "--isolation": [["--isolation", "worktree"], "isolation"],
  "--resume-last": [["--resume-last"], "resumeLast"],
  "--env": [["--env", "A=1"], "env"],
  "--native-settings-fingerprint": [
    ["--native-settings-fingerprint", "abc"],
    "nativeSettingsFingerprint",
  ],
} as const;
type Spelling = keyof typeof refusedAtLaunch;
const spellings = Object.keys(refusedAtLaunch) as Spelling[];

const fake = { claude: "claude", codex: "codex", pi: "pi", antigravity: "agy" } as const;

const recordsOf = (stdout: string): Record<string, unknown>[] =>
  stdout
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);

/** The refusal fields a caller branches on. */
const fieldsOf = (stdout: string) => {
  const [failure] = recordsOf(stdout);
  return { kind: failure?.kind, issue: failure?.issue, option: failure?.option };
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
  describe(`${runtime}: session options refused by name`, () => {
    for (const [harness, bin] of Object.entries(fake)) {
      for (const spelling of spellings) {
        const [flags, option] = refusedAtLaunch[spelling];
        test(`${harness} ${spelling}: launch and preview refuse with option ${option}`, () => {
          const launched = runCliFixture(runtime, ["session", harness, "--json", ...flags], {
            binaries: [bin],
          });
          expect(launched.status, launched.stderr).toBe(2);
          expect(launched.spawned).toBe(false);
          expect(recordsOf(launched.stdout).map((record) => record.kind)).toEqual([
            "failure",
            "closed",
          ]);
          const owed = { kind: "failure", issue: "invalid-option-value", option };
          expect(fieldsOf(launched.stdout)).toEqual(owed);
          const shown = runCliFixture(runtime, previewArgs(harness, flags), { binaries: [bin] });
          expect(shown.status, shown.stderr).toBe(2);
          expect(fieldsOf(shown.stdout)).toEqual(owed);
        });
      }
    }

    // --native-approvals parses for the session previews only; every other
    // inspection keeps the turn plan's refusal, with its approval evidence.
    test("--native-approvals: the session previews name it, other inspections keep the turn plan's refusal", () => {
      const sessionViews = [
        ["--argv"],
        ["--runtime", "--resume", "11111111-1111-4111-8111-111111111111"],
      ];
      for (const view of sessionViews) {
        const shown = runCliFixture(
          runtime,
          [
            "inspect",
            "claude",
            "--json",
            "--mode",
            "headless-session",
            ...view,
            "--native-approvals",
          ],
          { binaries: ["claude"] },
        );
        expect(shown.status, shown.stderr).toBe(2);
        expect(fieldsOf(shown.stdout)).toEqual({
          kind: "failure",
          issue: "unsupported-option",
          option: "nativeApprovals",
        });
      }
      for (const mode of [["--argv"], ["--capabilities"], ["--models"]]) {
        const shown = runCliFixture(
          runtime,
          ["inspect", "claude", "--json", ...mode, "--native-approvals"],
          { binaries: ["claude"] },
        );
        expect(shown.status, shown.stderr).toBe(2);
        const [failure] = recordsOf(shown.stdout);
        expect(failure).toMatchObject({ kind: "failure", issue: "invalid-option-value" });
        expect(failure).not.toHaveProperty("option");
        expect(failure).toHaveProperty("nativeApproval");
      }
    });
  });
}

describe("cursor session options refused by name (fake SDK worker)", () => {
  for (const spelling of spellings) {
    const [flags, option] = refusedAtLaunch[spelling];
    test(`${spelling}: launch and preview refuse with option ${option} before the worker opens`, async () => {
      const launched = await runCliWithFakeSdk({
        script: {},
        args: ["session", "cursor", "--json", ...flags],
      });
      const shown = await runCliWithFakeSdk({ script: {}, args: previewArgs("cursor", flags) });
      try {
        const owed = { kind: "failure", issue: "invalid-option-value", option };
        expect(launched.status, launched.stderr).toBe(2);
        expect(launched.calls).toEqual([]);
        expect(fieldsOf(launched.stdout)).toEqual(owed);
        expect(shown.status, shown.stderr).toBe(2);
        expect(fieldsOf(shown.stdout)).toEqual(owed);
      } finally {
        launched.cleanup();
        shown.cleanup();
      }
    });
  }
});
