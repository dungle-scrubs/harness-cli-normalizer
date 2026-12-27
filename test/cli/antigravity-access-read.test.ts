/**
 * Antigravity's read preset is an inline `--settings` deny list. agy 1.6.4
 * replaces the `permissions` of `~/.gemini/antigravity-cli/settings.json`
 * with it for the run and keeps only the last `--settings` (probed
 * 2026-12-27), so hcn refuses rather than drop rules: while the settings
 * file declares any permission rule or cannot be read, and beside a native
 * `--settings` after `--`. The settings file comes through the injected
 * readHomeFile, so no test reads the developer's home.
 */
import { describe, expect, test } from "vitest";
import { type PlanDeps, planTurn } from "../../src/cli/plan-turn.js";
import type { NativeRulesFile } from "../../src/interpretation/native-rules.js";
import { antigravityCli } from "../../src/knowledge/antigravity.js";

const DENY = '{"permissions":{"deny":["write_file(*)","command(*)","mcp(*)","execute_url(*)"]}}';
const SESSION = "11111111-2222-3333-4444-555555555555";

const depsWith = (file: NativeRulesFile, seen: string[][] = []): PlanDeps => ({
  loadUserConfig: () => null,
  loadProjectConfig: () => null,
  listKnownSkills: () => [],
  readHomeFile: (segments) => {
    seen.push([...segments]);
    return file;
  },
  resolveSkillNames: () => [],
  readPrompt: async (args) => ({
    prompt: args.promptFlag ?? args.positionalPrompt ?? "",
    source: "prompt-flag",
  }),
});

const plan = (args: readonly string[], file: NativeRulesFile, seen?: string[][]) =>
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
    const seen: string[][] = [];
    await plan(["--access", "read"], absent, seen);
    expect(seen).toEqual([[".gemini", "antigravity-cli", "settings.json"]]);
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

  test.each([["--settings", "{}"], ["--settings={}"]])(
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
    ]) {
      const seen: string[][] = [];
      const file = args[1] === "read" ? absent : rules;
      const outcome = await plan(args, file, seen);
      expect(outcome.kind).toBe("plan");
      if (args[1] !== "read") expect(seen).toEqual([]);
    }
  });
});
