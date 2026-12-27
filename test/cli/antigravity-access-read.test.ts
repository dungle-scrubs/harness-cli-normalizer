/**
 * Antigravity's read preset is an inline `--settings` deny list. agy 1.6.4
 * replaces the `permissions` of `~/.gemini/antigravity-cli/settings.json`
 * with it for the run and keeps only the last `--settings` (probed
 * 2026-12-27), so hcn refuses rather than drop rules: while the settings
 * file declares any permission rule or cannot be read, and beside a native
 * `--settings` after `--`. The settings file comes through the injected
 * readNativeFiles, so no test reads the developer's home.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  childHomeFilePaths,
  defaultPlanDeps,
  type PlanDeps,
  planTurn,
  readNativeFilesFrom,
} from "../../src/cli/plan-turn.js";
import type { NativeRulesFile } from "../../src/interpretation/native-rules.js";
import { antigravityCli } from "../../src/knowledge/antigravity.js";
import { cliFixtureTmpdir } from "./fixture-tmpdir.js";
import { ensureDist } from "./stub-dist.js";

const DENY = '{"permissions":{"deny":["write_file(*)","command(*)","mcp(*)","execute_url(*)"]}}';
const SESSION = "11111111-2222-3333-4444-555555555555";

const FILE = [".gemini", "antigravity-cli", "settings.json"] as const;

const depsWith = (file: NativeRulesFile, seen: string[] = []): PlanDeps => ({
  loadUserConfig: () => null,
  loadProjectConfig: () => null,
  listKnownSkills: () => [],
  readNativeFiles: (_cwd, paths) => {
    seen.push(...paths);
    return paths.map(() => file);
  },
  resolveSkillNames: () => [],
  readPrompt: async (args) => ({
    prompt: args.promptFlag ?? args.positionalPrompt ?? "",
    source: "prompt-flag",
  }),
});

const plan = (args: readonly string[], file: NativeRulesFile, seen?: string[]) =>
  planTurn(antigravityCli, ["--prompt", "hi", ...args], { command: "run" }, depsWith(file, seen));

const absent: NativeRulesFile = { kind: "absent" };
const text = (value: string): NativeRulesFile => ({ kind: "text", text: value });

describe("antigravity --access read", () => {
  test("renders the deny list after the prompt, on launch and resume", async () => {
    for (const extra of [[], ["--resume", SESSION]]) {
      const outcome = await plan(["--access", "read", ...extra], absent);
      expect(outcome.kind).toBe("plan");
      if (outcome.kind !== "plan") return;
      const argv = outcome.plan.argv;
      const at = argv.indexOf("--settings");
      expect(at).toBeGreaterThan(argv.indexOf("hi"));
      expect(argv[at + 1]).toBe(DENY);
      expect(argv.filter((t) => t === "--settings")).toHaveLength(1);
    }
  });

  test("reads the agy settings file by its home-relative path", async () => {
    const seen: string[] = [];
    await plan(["--access", "read"], absent, seen);
    expect(seen).toEqual([join(process.env.HOME || homedir(), ...FILE)]);
  });

  test("reads it under the child's HOME when --env moves it", async () => {
    for (const extra of [[], ["--resume", SESSION]]) {
      const seen: string[] = [];
      await plan(["--access", "read", "--env", "HOME=/elsewhere/home", ...extra], absent, seen);
      expect(seen).toEqual([join("/elsewhere/home", ...FILE)]);
    }
  });

  test("spells HOME both lexically and as the kernel resolves it", () => {
    expect(childHomeFilePaths("rel", FILE)).toEqual([join("rel", ...FILE)]);
    expect(childHomeFilePaths("link/../h", FILE)).toEqual([
      join("h", ...FILE),
      `link/../h/${FILE.join("/")}`,
    ]);
    expect(childHomeFilePaths("/home/u/", FILE)).toEqual([join("/home/u", ...FILE)]);
    // A trailing backslash is part of a POSIX name, so it stays on the
    // spelling the kernel resolves.
    expect(childHomeFilePaths("link/../h\\", FILE)).toContain(`link/../h\\/${FILE.join("/")}`);
  });

  test("reads relative paths from the child's cwd and restores hcn's", () => {
    const base = realpathSync(mkdtempSync(join(cliFixtureTmpdir(), "hcn-agy-cwd-")));
    const here = process.cwd();
    try {
      writeFileSync(join(base, "f"), "x");
      expect(readNativeFilesFrom(base, ["f", "missing"])).toEqual([
        { kind: "text", text: "x" },
        { kind: "absent" },
      ]);
      expect(process.cwd()).toBe(here);
      expect(readNativeFilesFrom(join(base, "nowhere"), ["f"])).toEqual([{ kind: "unreadable" }]);
      // A FIFO with no writer would block a read forever; it refuses instead.
      expect(spawnSync("mkfifo", [join(base, "fifo")]).status).toBe(0);
      expect(readNativeFilesFrom(base, ["fifo"])).toEqual([{ kind: "unreadable" }]);
      expect(process.cwd()).toBe(here);
      expect(process.cwd()).toBe(here);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  // On disk: `link` is a symlink to real/sub, so `link/..` is real to the
  // kernel but the directory itself to a lexical join. Rules under either
  // place the harness may open refuse.
  test.each([
    [
      "the cwd crosses a symlink",
      ["--cwd", "{base}/link/..", "--env", "HOME=agy-home"],
      "real/agy-home",
    ],
    [
      "HOME crosses a symlink, physical target",
      ["--cwd", "{base}", "--env", "HOME=link/../agy-home"],
      "real/agy-home",
    ],
    [
      "HOME crosses a symlink, lexical target",
      ["--cwd", "{base}", "--env", "HOME=link/../agy-home"],
      "agy-home",
    ],
    // Linux only: /proc/self/cwd names the reading process's directory,
    // which is the child's once hcn reads from there.
    ...(existsSync("/proc/self/cwd")
      ? [
          [
            "HOME is /proc/self/cwd",
            ["--cwd", "{base}/real", "--env", "HOME=/proc/self/cwd"],
            "real",
          ] as [string, string[], string],
        ]
      : []),
  ])("refuses rules found on disk when %s", async (_name, args, rulesAt) => {
    const base = realpathSync(mkdtempSync(join(cliFixtureTmpdir(), "hcn-agy-link-")));
    try {
      mkdirSync(join(base, "real", "sub"), { recursive: true });
      symlinkSync(join(base, "real", "sub"), join(base, "link"));
      const dir = join(base, rulesAt, ".gemini", "antigravity-cli");
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "settings.json"), '{"permissions":{"deny":["read_file(x)"]}}');
      const deps = { ...depsWith(absent), readNativeFiles: defaultPlanDeps.readNativeFiles };
      const outcome = await planTurn(
        antigravityCli,
        ["--prompt", "hi", "--access", "read", ...args.map((a) => a.replace("{base}", base))],
        { command: "run" },
        deps,
      );
      expect(outcome.kind).toBe("refusal");
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  test.each([
    ["no permissions key", '{"showThinking":true}'],
    ["null permissions", '{"permissions":null}'],
    ["empty lists", '{"permissions":{"allow":[],"ask":[],"deny":[]}}'],
  ])("plans when the settings file holds no rule: %s", async (_name, body) => {
    const outcome = await plan(["--access", "read"], text(body));
    expect(outcome.kind).toBe("plan");
  });

  test.each([
    ["a deny rule", text('{"permissions":{"deny":["read_file(/home/u/.aws)"]}}'), "declares"],
    ["an allow rule", text('{"permissions":{"allow":["command(git)"]}}'), "declares"],
    ["a non-list value", text('{"permissions":{"deny":"x"}}'), "declares"],
    ["a non-object permissions", text('{"permissions":true}'), "declares"],
    ["malformed JSON", text("{bad"), "could not be read"],
    ["a JSON array", text("[]"), "could not be read"],
    ["an unreadable file", { kind: "unreadable" } as NativeRulesFile, "could not be read"],
  ])("refuses exit 2 before spawn for %s", async (_name, file, phrase) => {
    for (const extra of [[], ["--resume", SESSION]]) {
      const outcome = await plan(["--access", "read", ...extra], file);
      expect(outcome.kind).toBe("refusal");
      if (outcome.kind !== "refusal") return;
      expect(outcome.refusal.issue).toBe("mutually-exclusive-options");
      expect(outcome.refusal.option).toBe("access");
      expect(outcome.refusal.message).toContain(phrase);
      expect(outcome.refusal.message).toContain("~/.gemini/antigravity-cli/settings.json");
    }
  });

  test.each([["--settings", "{}"], ["--settings={}"], ["-settings", "{}"], ["-settings={}"]])(
    "refuses a native %s after --",
    async (...tail) => {
      const outcome = await plan(["--access", "read", "--", ...tail], absent);
      expect(outcome.kind).toBe("refusal");
      if (outcome.kind !== "refusal") return;
      expect(outcome.refusal.issue).toBe("mutually-exclusive-options");
      expect(outcome.refusal.message).toContain("keeps only the last --settings");
    },
  );

  test("leaves write, a bare run and an unrelated tail alone, reading no file", async () => {
    const rules = text('{"permissions":{"deny":["x"]}}');
    for (const args of [
      ["--access", "write", "--", "--settings", "{}"],
      ["--", "--settings", "{}"],
      ["--access", "read", "--", "--add-dir", "/tmp"],
      ["--access", "read", "--", "--settingsx", "{}"],
    ]) {
      const seen: string[] = [];
      const file = args[1] === "read" ? absent : rules;
      const outcome = await plan(args, file, seen);
      expect(outcome.kind).toBe("plan");
      if (args[1] !== "read") expect(seen).toEqual([]);
    }
  });

  // The built CLI end to end: a rules file under the child's HOME refuses
  // with exit 2, a rejected failure and a failed done, and agy never starts.
  test("the built CLI exits 2 and spawns nothing while the settings file holds rules", () => {
    const cli = ensureDist();
    const dir = mkdtempSync(join(cliFixtureTmpdir(), "hcn-agy-access-read-"));
    try {
      const binDir = join(dir, "bin");
      const marker = join(dir, "agy-started");
      mkdirSync(binDir);
      writeFileSync(
        join(binDir, "agy"),
        `#!${process.execPath}\nrequire("node:fs").writeFileSync(${JSON.stringify(marker)}, "");\n`,
        { mode: 0o755 },
      );
      // hcn's own HOME holds no settings; the rules sit under the HOME
      // the child gets through --env, which is the file agy would load.
      const childHome = join(dir, "child-home");
      const settings = join(childHome, ".gemini", "antigravity-cli");
      mkdirSync(settings, { recursive: true });
      writeFileSync(join(settings, "settings.json"), '{"permissions":{"deny":["read_file(x)"]}}');
      const env: Record<string, string | undefined> = {
        ...process.env,
        HOME: dir,
        XDG_CONFIG_HOME: join(dir, "config"),
        HCN_CONFIG_DIR: join(dir, "hcn-config"),
        PATH: `${binDir}:${process.env.PATH ?? ""}`,
      };
      delete env.HCN_OBSERVER;
      delete env.HCN_INVOCATION_ID;
      const result = spawnSync(
        process.execPath,
        [
          cli,
          "run",
          "antigravity",
          "probe",
          "--access",
          "read",
          "--env",
          `HOME=${childHome}`,
          "--questions",
          "none",
          "--json",
        ],
        { cwd: dir, env, encoding: "utf8", timeout: 60_000 },
      );
      expect(result.status).toBe(2);
      const lines = (result.stdout ?? "")
        .split("\n")
        .filter((line) => line.startsWith("{"))
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(lines.map((line) => line.kind)).toEqual(["failure", "done"]);
      expect(lines[0]).toMatchObject({
        class: "rejected",
        issue: "mutually-exclusive-options",
        option: "access",
      });
      expect(lines[1]).toMatchObject({ exitCode: null, cause: "failed" });
      expect(existsSync(marker)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
