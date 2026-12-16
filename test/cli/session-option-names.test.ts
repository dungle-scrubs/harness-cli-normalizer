/**
 * Issue #607: the options every session launch refuses by name refuse in the
 * session argv preview with the launch's own issue and option, and the launch
 * refuses them before anything spawns. --env and --native-settings-fingerprint
 * gained their names at launch in the same change. With several of them at
 * once, the preview names the one the launch names (PR #611 review).
 *
 * Claude, Codex, Pi and Antigravity run fake binaries that record a spawn;
 * Cursor runs the real worker over the scripted fake SDK and refuses before
 * the worker opens. No harness or model runs.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { runCliWithFakeSdk } from "./cursor-sdk-fixture.js";
import { runCliFixture, runtimes } from "./session-fixture.js";

/** In the order the launch checks them (src/cli/session.ts). */
const refusedAtLaunch = {
  "--resume-last": [["--resume-last"], "resumeLast"],
  "--write": [["--write"], "write"],
  "--no-write": [["--no-write"], "write"],
  "--shell": [["--shell"], "shell"],
  "--no-shell": [["--no-shell"], "shell"],
  "--sandbox": [["--sandbox", "read-only"], "sandbox"],
  "--env": [["--env", "A=1"], "env"],
  "--native-settings-fingerprint": [
    ["--native-settings-fingerprint", "abc"],
    "nativeSettingsFingerprint",
  ],
  "--isolation": [["--isolation", "worktree"], "isolation"],
} as const;
// An unknown skill fails at launch. The preview rejects the flag itself,
// even for a registered skill, so this case has no fixed launch priority.
const singleRefusals = {
  ...refusedAtLaunch,
  "--skills": [["--skills", "none"], "skills"],
} as const;
type Spelling = keyof typeof refusedAtLaunch;
const spellings = Object.keys(refusedAtLaunch) as Spelling[];

const fake = { claude: "claude", codex: "codex", pi: "pi", antigravity: "agy" } as const;
/** Harnesses whose session declares no permission channel: their launch
 * refuses --native-approvals before every option above. */
const noApprovalChannel = new Set(["codex", "antigravity"]);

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

const previewArgs = (harness: string, flags: readonly string[], view = "--argv"): string[] => [
  "inspect",
  harness,
  view,
  "--json",
  "--mode",
  "headless-session",
  ...flags,
];

for (const runtime of runtimes) {
  describe(`${runtime}: session options refused by name`, () => {
    for (const [harness, bin] of Object.entries(fake)) {
      for (const [spelling, [flags, option]] of Object.entries(singleRefusals)) {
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
          expect(fieldsOf(shown.stdout)).toEqual(
            option === "skills" ? { ...owed, issue: "unsupported-option" } : owed,
          );
        });
      }
    }

    // Several refused options at once: the launch names the first in its own
    // order, wherever it sits on the command line, and so does the preview.
    for (const [harness, bin] of Object.entries(fake)) {
      test(`${harness}: with several refused options the preview names the one the launch names`, () => {
        const order: (readonly [readonly string[], string, string])[] = [
          ...(noApprovalChannel.has(harness)
            ? [[["--native-approvals"], "nativeApprovals", "unsupported-option"] as const]
            : []),
          ...spellings.map(
            (spelling) =>
              [
                refusedAtLaunch[spelling][0],
                refusedAtLaunch[spelling][1],
                "invalid-option-value",
              ] as const,
          ),
        ];
        for (let first = 0; first < order.length - 1; first++) {
          const flags = order
            .slice(first)
            .reverse()
            .flatMap(([f]) => f);
          const [, option, issue] = order[first] as [readonly string[], string, string];
          const owed = { kind: "failure", issue, option };
          const launched = runCliFixture(runtime, ["session", harness, "--json", ...flags], {
            binaries: [bin],
          });
          expect(launched.spawned).toBe(false);
          expect(launched.events[0], flags.join(" ")).toMatchObject(owed);
          const shown = runCliFixture(runtime, previewArgs(harness, flags), { binaries: [bin] });
          expect(shown.events[0], flags.join(" ")).toMatchObject(owed);
        }
      });
    }

    test("Claude accepts native approvals, so env takes precedence in both views", () => {
      for (const view of ["--argv", "--runtime"]) {
        const shown = runCliFixture(runtime, [
          "inspect",
          "claude",
          "--json",
          "--mode",
          "headless-session",
          view,
          "--native-approvals",
          "--env",
          "A=1",
        ]);
        expect(shown.status, shown.stderr).toBe(2);
        expect(shown.events[0]).toMatchObject({
          kind: "failure",
          issue: "invalid-option-value",
          option: "env",
        });
      }
    });

    test("Claude launches with a registered skill that neither preview renders", () => {
      const registry = {
        binaries: ["claude"],
        setup: (root: string) => mkdirSync(join(root, "registry", "sample"), { recursive: true }),
        env: { HCN_SKILLS_ROOT: "./registry" },
      };
      const flags = ["--json", "--skills", "sample"];
      const launched = runCliFixture(runtime, ["session", "claude", ...flags], registry);
      expect(launched.spawned, launched.stderr).toBe(true);
      for (const view of ["--argv", "--runtime"]) {
        const shown = runCliFixture(
          runtime,
          ["inspect", "claude", "--mode", "headless-session", view, ...flags],
          registry,
        );
        expect(shown.status, shown.stderr).toBe(2);
        expect(shown.events[0]).toMatchObject({
          kind: "failure",
          issue: "unsupported-option",
          option: "skills",
        });
      }
    });

    // --skills: a launch takes a registered or an empty selection, which no
    // preview renders, so both views refuse it as unsupported (PR #611 review).
    test("--skills: a launch takes an empty selection, both previews refuse it as unsupported", () => {
      const launched = runCliFixture(runtime, ["session", "claude", "--json", "--skills="], {
        binaries: ["claude"],
      });
      expect(launched.spawned, launched.stderr).toBe(true);
      const views = [["--argv"], ["--runtime", "--resume", "11111111-1111-4111-8111-111111111111"]];
      for (const view of views) {
        for (const skills of [["--skills", "none"], ["--skills="]]) {
          const shown = runCliFixture(
            runtime,
            ["inspect", "claude", "--json", "--mode", "headless-session", ...view, ...skills],
            { binaries: ["claude"] },
          );
          expect(shown.status, shown.stderr).toBe(2);
          expect(fieldsOf(shown.stdout)).toEqual({
            kind: "failure",
            issue: "unsupported-option",
            option: "skills",
          });
        }
      }
    });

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
      // A session view beside --capabilities, --models or --context is a mode
      // conflict, not a session preview: it keeps the turn plan's refusal too.
      for (const mode of [
        ["--argv"],
        ["--capabilities"],
        ["--models"],
        ["--mode", "headless-session", "--argv", "--capabilities"],
        ["--mode", "headless-session", "--argv", "--models"],
        ["--mode", "headless-session", "--argv", "--context"],
      ]) {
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
  for (const [spelling, [flags, option]] of Object.entries(singleRefusals)) {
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
        expect(fieldsOf(shown.stdout)).toEqual(
          option === "skills" ? { ...owed, issue: "unsupported-option" } : owed,
        );
      } finally {
        launched.cleanup();
        shown.cleanup();
      }
    });
  }
});

const agentCases = [
  ["--max-steps", "3", "--agent", "helper"],
  ["--agent", "helper", "--max-steps", "3"],
];

function agentCommands(harness: string) {
  return agentCases.flatMap((flags) => [
    ["session", harness, "--json", ...flags],
    previewArgs(harness, flags),
    previewArgs(harness, flags, "--runtime"),
  ]);
}

const agentFailure = { kind: "failure", issue: "unsupported-option", option: "agent" };

for (const runtime of runtimes) {
  test(`${runtime}: Codex refuses agent before max steps at launch and in both previews`, () => {
    for (const args of agentCommands("codex")) {
      const result = runCliFixture(runtime, args, { binaries: ["codex"] });
      expect(result.status, result.stderr).toBe(2);
      expect(result.spawned).toBe(false);
      expect(fieldsOf(result.stdout), args.join(" ")).toEqual(agentFailure);
    }
  });
}

test("Cursor refuses agent before max steps at launch and in both previews", async () => {
  for (const args of agentCommands("cursor")) {
    const result = await runCliWithFakeSdk({ script: {}, args });
    try {
      expect(result.status, result.stderr).toBe(2);
      expect(result.calls).toEqual([]);
      expect(fieldsOf(result.stdout), args.join(" ")).toEqual(agentFailure);
    } finally {
      result.cleanup();
    }
  }
});

for (const runtime of runtimes) {
  for (const harness of ["codex", "cursor"]) {
    for (const flags of agentCases) {
      test(`${runtime}: closed ${harness} previews preserve ${flags[0]} first`, () => {
        const closed = ["--closed", ...flags];
        const argv = runCliFixture(runtime, previewArgs(harness, closed));
        expect(argv.status, argv.stderr).toBe(2);
        expect(fieldsOf(argv.stdout)).toEqual({
          kind: "failure",
          issue: "unsupported-option",
          option: flags[0] === "--max-steps" ? "maxSteps" : "agent",
        });
        const shown = runCliFixture(runtime, previewArgs(harness, closed, "--runtime"));
        expect(shown.status, shown.stderr).toBe(2);
        expect(fieldsOf(shown.stdout)).toEqual({
          kind: "failure",
          issue: "mutually-exclusive-options",
          option: "closed",
        });
      });
    }
  }
}

for (const scope of ["user", "project"]) {
  for (const harness of ["codex", "cursor"]) {
    test(`${harness} refuses an unsupported agent before reading ${scope} configuration`, () => {
      const fixture = {
        binaries: [],
        setup(root: string) {
          const dir = join(root, scope === "user" ? "hcn" : ".hcn");
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, "config.json"), '{"version":1,"unknownKey":true}');
        },
      };
      const runtime = process.execPath;
      const control = runCliFixture(runtime, previewArgs(harness, []), fixture);
      expect(control.events[0]).toMatchObject({ issue: "config-invalid", configScope: scope });
      for (const view of ["--argv", "--runtime"]) {
        const result = runCliFixture(
          runtime,
          previewArgs(harness, ["--agent", "helper"], view),
          fixture,
        );
        expect(result.status, result.stderr).toBe(2);
        expect(result.events[0]).toMatchObject(agentFailure);
      }
    });
  }
}

for (const view of ["--argv", "--runtime"]) {
  test(`Cursor ${view} checks skill support independently of registration`, () => {
    const fixture = {
      binaries: [],
      env: { HCN_SKILLS_ROOT: "./registry" },
      setup(root: string) {
        const dir = join(root, "registry", "sample");
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, "SKILL.md"), "# Sample");
      },
    };
    for (const name of ["sample", "missing", " , "]) {
      const result = runCliFixture(
        process.execPath,
        previewArgs("cursor", ["--agent", "helper", "--skills", name], view),
        fixture,
      );
      expect(result.status, result.stderr).toBe(2);
      expect(fieldsOf(result.stdout)).toEqual({
        kind: "failure",
        issue: "unsupported-option",
        option: name === " , " ? "agent" : "skills",
      });
    }
  });
}
