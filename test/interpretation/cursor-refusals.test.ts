/**
 * RFC-05 Phase 4: cursor refusal pins at the argv seam. Tools selection
 * refuses (flags are null like codex/muse) with the cursor access hint; the
 * SDK session builds the worker argv (#440) and the no-session-mode refusal
 * belongs to muse. Sandbox launch/resume refusal plus profile-tier divergence
 * live in plan-turn-cursor; passthrough placement (prompt-joins refusal
 * included) lives in argv-passthrough-placement.
 *
 * Review of #440: an SDK-backed session refuses every dimension it cannot
 * express - through the same shared validators a native session uses, before
 * the worker marker renders - so the refusal shape matches codex, the
 * harness with no session permission dimension at all.
 */
import { describe, expect, test } from "vitest";
import { buildLaunchArgv, buildSessionArgv } from "../../src/interpretation/argv.js";
import { ArgvRefusalError } from "../../src/interpretation/refusal.js";
import { cursorCli } from "../../src/knowledge/cursor.js";
import { museCode } from "../../src/knowledge/muse.js";

const refusalOf = (work: () => unknown): ArgvRefusalError => {
  try {
    work();
  } catch (err) {
    if (err instanceof ArgvRefusalError) return err;
    throw err;
  }
  throw new Error("expected an ArgvRefusalError");
};

describe("cursor refusals", () => {
  test("--tools refuses with the access hint, not the codex fallback", () => {
    const err = refusalOf(() => buildLaunchArgv(cursorCli, { prompt: "hi", tools: ["read"] }));
    expect(err.issue).toBe("unsupported-option");
    expect(err.option).toBe("tools");
    expect(err.hint).toContain("--access read");
  });

  test("--exclude-tools refuses with the same hint", () => {
    const err = refusalOf(() =>
      buildLaunchArgv(cursorCli, { prompt: "hi", excludeTools: ["shell"] }),
    );
    expect(err.issue).toBe("unsupported-option");
    expect(err.option).toBe("excludeTools");
    expect(err.hint).toContain("--access read");
  });

  test("session open builds the worker argv; the no-session-mode refusal moved to muse (cursor gained an SDK session, #440)", () => {
    const argv = buildSessionArgv(cursorCli, {
      sessionId: "agent-0199a4c5-1111-4222-8333-444455556666",
      isResume: true,
    });
    expect(argv).toEqual(["hcn-cursor-sdk-worker"]);
    const err = refusalOf(() =>
      buildSessionArgv(museCode, { sessionId: "0199a4c5-1111-2222-3333-444455556666" }),
    );
    expect(err.issue).toBe("no-session-mode");
    expect(err.harness).toBe("muse");
  });

  test("explicit sandbox still refuses, even though access read selects ask mode", () => {
    const err = refusalOf(() =>
      buildLaunchArgv(cursorCli, { prompt: "hi", sandbox: "workspace-write" }),
    );
    expect(err.issue).toBe("unsupported-option");
    expect(err.option).toBe("sandbox");
    expect(err.supported).toEqual(["effort", "access"]);
  });

  test("session permission options refuse through the shared session refusal (#440 review)", () => {
    // Every dimension a native session renders through
    // renderSessionPermissions; cursor's SDK session has no such dimension,
    // so each refuses with the same shape codex refuses with (issue, option,
    // supported harnesses, detail) - before the worker marker can render.
    // Issue #580: the supported list follows the refused option, so it
    // names only the harnesses that render that option on a session.
    for (const [label, options, supported] of [
      ["access", { access: "read" }, ["claude", "pi"]],
      ["tools", { tools: ["read"] }, ["claude", "pi"]],
      ["excludeTools", { excludeTools: ["shell"] }, ["claude", "pi"]],
      ["autonomy", { autonomy: true }, ["claude"]],
      ["discovery.tools", { discovery: { tools: false } }, ["pi"]],
    ] as const) {
      const err = refusalOf(() =>
        buildSessionArgv(cursorCli, {
          sessionId: "agent-0199a4c5-1111-4222-8333-444455556666",
          ...options,
        }),
      );
      expect(err.issue, label).toBe("unsupported-option");
      expect(err.option, label).toBe(label);
      expect(err.supported, label).toEqual([...supported]);
      expect(err.message, label).toContain("the session spawn carries no permission dimension");
    }
  });

  test("a session skills selection refuses through the shared skills owner (#440 review)", () => {
    const err = refusalOf(() =>
      buildSessionArgv(cursorCli, {
        sessionId: "agent-0199a4c5-1111-4222-8333-444455556666",
        skills: { picks: ["/root/wayfinder"], known: ["wayfinder"] },
      }),
    );
    expect(err.issue).toBe("unsupported-option");
    expect(err.option).toBe("skills");
  });

  test("nativeApprovals refuses on the session with no declared channel (#440 review)", () => {
    const err = refusalOf(() =>
      buildSessionArgv(cursorCli, {
        sessionId: "agent-0199a4c5-1111-4222-8333-444455556666",
        nativeApprovals: true,
      }),
    );
    expect(err.issue).toBe("unsupported-option");
    expect(err.option).toBe("nativeApprovals");
    expect(err.message).toContain("declares no session permission channel");
  });

  test("a session setting-source selection validates against the SDK fact's values (#457/#521)", () => {
    // `user` alone is a valid cursor scope, so the session grammar accepts
    // it (the open line carries the selection; argv renders none of it).
    expect(
      buildSessionArgv(cursorCli, {
        sessionId: "agent-0199a4c5-1111-4222-8333-444455556666",
        settingSources: ["user"],
      }),
    ).toEqual(["hcn-cursor-sdk-worker"]);
    // A value outside the fact's closed selection still refuses, the same
    // shared validator every harness runs.
    const err = refusalOf(() =>
      buildSessionArgv(cursorCli, {
        sessionId: "agent-0199a4c5-1111-4222-8333-444455556666",
        settingSources: ["local"],
      }),
    );
    expect(err.issue).toBe("invalid-option-value");
    expect(err.option).toBe("settingSources");
    expect(err.message).toContain("project");
  });
});
