/**
 * RFC-05 Phase 3: the plan-turn effort resolve step. Whenever arg-tier
 * --effort is present on a cursor launch or resume, or a model from any
 * tier is present without effort, the model resolves through
 * resolveEffortSlug and opts.model is replaced with the slug before
 * buildSpawnArgv. On the SDK backend (issue #440) the resolved selector
 * rides the worker's open line instead of a --model flag, and a bare
 * stem passes through as the catalog base id. On launch the supplying
 * provenance entry is rewritten to the slug (tier untouched), or an
 * arg-tier model entry is appended when none exists; on resume
 * provenance stays absent.
 */
import { describe, expect, test } from "vitest";
import { type PlanDeps, planTurn } from "../../src/cli/plan-turn.js";
import { resolveEffectiveOptions } from "../../src/interpretation/resolve-options.js";
import { cursorCli } from "../../src/knowledge/cursor.js";

const deps: PlanDeps = {
  loadUserConfig: () => null,
  loadProjectConfig: () => null,
  listKnownSkills: () => [],
  readNativeFiles: (_cwd, paths) => paths.map(() => ({ kind: "absent" as const })),
  resolveSkillNames: (names) => [...names],
  readPrompt: async (args) => ({
    prompt: args.promptFlag ?? args.positionalPrompt ?? "",
    source: args.promptFlag !== undefined ? "prompt-flag" : "positional",
  }),
};

describe("planTurn cursor effort resolve step", () => {
  test("launch: arg stem plus arg effort renders the resolved slug and appends an arg-tier model entry", async () => {
    const outcome = await planTurn(
      cursorCli,
      ["--prompt", "hi", "--model", "gpt-5.2", "--effort", "high"],
      { command: "run" },
      deps,
    );
    expect(outcome.kind).toBe("plan");
    if (outcome.kind !== "plan") return;
    // Issue #440: the SDK backend renders no --model flag - the resolved
    // slug rides the worker's open line via options.model.
    expect(outcome.plan.argv).toEqual(["hcn-cursor-sdk-worker"]);
    expect(outcome.plan.options.model).toBe("gpt-5.2-high");
    expect(outcome.plan.provenance).toContainEqual({
      key: "model",
      value: "gpt-5.2-high",
      tier: "arg",
    });
  });

  test("launch: arg effort against a config-tier model rewrites that entry, tier untouched", async () => {
    const withModel: PlanDeps = {
      ...deps,
      loadUserConfig: () => ({ config: { model: "gpt-5.2" } }),
    };
    const outcome = await planTurn(
      cursorCli,
      ["--prompt", "hi", "--effort", "high"],
      { command: "run" },
      withModel,
    );
    expect(outcome.kind).toBe("plan");
    if (outcome.kind !== "plan") return;
    expect(outcome.plan.options.model).toBe("gpt-5.2-high");
    expect(outcome.plan.provenance).toContainEqual({
      key: "model",
      value: "gpt-5.2-high",
      tier: "user-config",
    });
  });

  test("resume: model plus effort resolves with no provenance", async () => {
    const outcome = await planTurn(
      cursorCli,
      [
        "--prompt",
        "hi",
        "--resume",
        "agent-0199a4c5-1111-4222-8333-444455556666",
        "--model",
        "gpt-5.2",
        "--effort",
        "high",
      ],
      { command: "run" },
      deps,
    );
    expect(outcome.kind).toBe("plan");
    if (outcome.kind !== "plan") return;
    expect(outcome.plan.options.model).toBe("gpt-5.2-high");
    expect(outcome.plan.provenance).toEqual([]);
  });

  test("resume: effort with no model refuses unknown-effort", async () => {
    const outcome = await planTurn(
      cursorCli,
      [
        "--prompt",
        "hi",
        "--resume",
        "agent-0199a4c5-1111-4222-8333-444455556666",
        "--effort",
        "high",
      ],
      { command: "run" },
      deps,
    );
    expect(outcome).toMatchObject({ kind: "refusal", refusal: { issue: "unknown-effort" } });
  });

  test("launch: a thinking stem plus effort resolves through its own row", async () => {
    const outcome = await planTurn(
      cursorCli,
      ["--prompt", "hi", "--model", "claude-opus-4-8-thinking", "--effort", "low"],
      { command: "run" },
      deps,
    );
    expect(outcome.kind).toBe("plan");
    if (outcome.kind !== "plan") return;
    expect(outcome.plan.options.model).toBe("claude-opus-4-8-thinking-low");
  });

  test("launch: a bare stem with no effort runs as the catalog base id (issue #440)", async () => {
    // M2 kept the resolver running without --effort so a bare stem
    // refused with its row. The SDK backend runs the stem as the catalog
    // base id at its native defaults, so the plan now passes it through
    // and the worker resolves it against Cursor.models.list().
    const outcome = await planTurn(
      cursorCli,
      ["--prompt", "hi", "--model", "claude-opus-4-8"],
      {
        command: "run",
      },
      deps,
    );
    expect(outcome.kind).toBe("plan");
    if (outcome.kind !== "plan") return;
    expect(outcome.plan.options.model).toBe("claude-opus-4-8");
    expect(outcome.plan.provenance.some((p) => p.key === "model")).toBe(false);
  });

  test("launch: a full slug with no effort leaves argv and provenance unchanged", async () => {
    // N5: the resolve step also runs when a model is present without
    // effort, but a slug that already pins effort passes through
    // untouched: no rewritten model, no appended provenance entry.
    const outcome = await planTurn(
      cursorCli,
      ["--prompt", "hi", "--model", "claude-opus-4-8-high"],
      { command: "run" },
      deps,
    );
    expect(outcome.kind).toBe("plan");
    if (outcome.kind !== "plan") return;
    expect(outcome.plan.options.model).toBe("claude-opus-4-8-high");
    expect(outcome.plan.provenance.some((p) => p.key === "model")).toBe(false);
  });

  test("launch: a variant slug plus conflicting effort refuses invalid-option-value", async () => {
    const outcome = await planTurn(
      cursorCli,
      ["--prompt", "hi", "--model", "gpt-5.2-high", "--effort", "low"],
      { command: "run" },
      deps,
    );
    expect(outcome).toMatchObject({ kind: "refusal", refusal: { issue: "invalid-option-value" } });
  });

  test("launch: arg effort against a config-tier bare-only model refuses unknown-effort", async () => {
    const withBareModel: PlanDeps = {
      ...deps,
      loadUserConfig: () => ({ config: { model: "auto" } }),
    };
    const outcome = await planTurn(
      cursorCli,
      ["--prompt", "hi", "--effort", "high"],
      { command: "run" },
      withBareModel,
    );
    expect(outcome).toMatchObject({ kind: "refusal", refusal: { issue: "unknown-effort" } });
    if (outcome.kind !== "refusal") return;
    expect(outcome.refusal.supported).toEqual([]);
  });

  test("explicit --sandbox refuses unsupported-option on launch and resume", async () => {
    const launch = await planTurn(
      cursorCli,
      ["--prompt", "hi", "--sandbox", "read-only"],
      { command: "run" },
      deps,
    );
    expect(launch).toMatchObject({ kind: "refusal", refusal: { issue: "unsupported-option" } });
    const resume = await planTurn(
      cursorCli,
      [
        "--prompt",
        "hi",
        "--resume",
        "agent-0199a4c5-1111-4222-8333-444455556666",
        "--sandbox",
        "read-only",
      ],
      { command: "run" },
      deps,
    );
    expect(resume).toMatchObject({ kind: "refusal", refusal: { issue: "unsupported-option" } });
  });

  test("profile-tier sandbox diverges instead of refusing", () => {
    const r = resolveEffectiveOptions(cursorCli, { prompt: "hi" }, {});
    expect(r.unrenderable).toContainEqual({ key: "sandbox", tier: "profile" });
    expect(r.options.sandbox).toBeUndefined();
  });

  test.each(["read", "write"] as const)(
    "config-tier access %s renders from either config tier",
    async (access) => {
      for (const configDeps of [
        { ...deps, loadProjectConfig: () => ({ config: { access } }) },
        { ...deps, loadUserConfig: () => ({ config: { access } }) },
      ]) {
        const outcome = await planTurn(
          cursorCli,
          ["--prompt", "hi"],
          { command: "run" },
          configDeps,
        );
        expect(outcome.kind).toBe("plan");
        if (outcome.kind !== "plan") return;
        // Issue #440: access renders onto the worker's open line as the
        // SDK restriction (options.access), never as CLI flags.
        expect(outcome.plan.options.access).toBe(access);
        expect(outcome.plan.argv).toEqual(["hcn-cursor-sdk-worker"]);
        expect(outcome.plan.provenance).toContainEqual(
          expect.objectContaining({ key: "access", value: access }),
        );
      }
    },
  );

  test.each(["read", "write"] as const)(
    "explicit access %s renders on launch and resume",
    async (access) => {
      for (const resume of [[], ["--resume", "agent-0199a4c5-1111-4222-8333-444455556666"]]) {
        const outcome = await planTurn(
          cursorCli,
          ["--prompt", "hi", "--access", access, ...resume],
          { command: "run" },
          deps,
        );
        expect(outcome.kind).toBe("plan");
        if (outcome.kind !== "plan") return;
        expect(outcome.plan.options.access).toBe(access);
        expect(outcome.plan.argv).toEqual(["hcn-cursor-sdk-worker"]);
      }
    },
  );
});
