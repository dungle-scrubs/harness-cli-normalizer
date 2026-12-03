/**
 * The canonical cursor tool-outcome helpers (moved from content.ts, issue
 * #440 round 2): the legacy CLI result arm byte-preserved, and the SDK
 * status/value wrapper arm the installed @cursor/sdk 1.0.38 actually
 * produces - shell success AND failure both arrive as status:success
 * (exitCode is the only failure signal), while rejection, timeout and
 * spawn errors all arrive as status:error with the reason text preserved
 * in error.message but the rejection category destroyed. A denial is
 * classified only from an explicit rejected payload, never from prose.
 */
import { describe, expect, test } from "vitest";
import {
  cursorDenialEvent,
  cursorToolOutcome,
  outcomeExit,
} from "../../src/interpretation/cursor-tool-outcome.js";

describe("cursorToolOutcome (legacy CLI result arm, byte-preserved)", () => {
  test("rejected keeps its reason; error is an error; success exitCode decides isError", () => {
    expect(
      cursorToolOutcome({ result: { rejected: { reason: "no" } } }, "readToolCall"),
    ).toStrictEqual({
      kind: "rejected",
      reason: "no",
      isError: true,
    });
    expect(cursorToolOutcome({ result: { rejected: {} } }, "shellToolCall")).toStrictEqual({
      kind: "rejected",
      reason: "",
      isError: true,
    });
    expect(cursorToolOutcome({ result: { error: "boom" } }, "shellToolCall")).toStrictEqual({
      kind: "error",
      isError: true,
    });
    expect(
      cursorToolOutcome({ result: { success: { exitCode: 3 } } }, "shellToolCall"),
    ).toStrictEqual({
      kind: "success",
      isError: true,
      exitCode: 3,
    });
    expect(
      cursorToolOutcome({ result: { success: { exitCode: 0 } } }, "shellToolCall"),
    ).toStrictEqual({
      kind: "success",
      isError: false,
      exitCode: 0,
    });
    // Only the shell tool's exitCode is a command's exit status (ADR 0015).
    expect(
      cursorToolOutcome({ result: { success: { exitCode: 3 } } }, "readToolCall"),
    ).toStrictEqual({
      kind: "success",
      isError: true,
    });
    // The legacy shell special case: success with no exitCode carries no
    // isError claim at all.
    expect(cursorToolOutcome({ result: { success: {} } }, "shellToolCall")).toStrictEqual({
      kind: "success",
    });
    expect(
      cursorToolOutcome({ result: { success: { content: "x" } } }, "readToolCall"),
    ).toStrictEqual({
      kind: "success",
      isError: false,
    });
    expect(cursorToolOutcome({ result: {} }, "readToolCall")).toBeNull();
    expect(cursorToolOutcome({ result: { weird: 1 } }, "readToolCall")).toStrictEqual({
      kind: "unknown",
    });
  });
});

describe("cursorToolOutcome (SDK status/value wrapper arm)", () => {
  // The real SDK shell wrapper (seven/03.ndjson): success AND failure both
  // map to status:success with the exitCode as the only failure signal.
  const shell = (exitCode: number) => ({
    status: "success",
    value: { exitCode, signal: "", stdout: "", stderr: "", executionTime: 1 },
  });

  test("a nonzero exitCode under status success is an error; zero is not; error wrappers are errors", () => {
    expect(cursorToolOutcome({ result: shell(7) }, "shell")).toStrictEqual({
      kind: "success",
      isError: true,
      exitCode: 7,
    });
    expect(cursorToolOutcome({ result: shell(0) }, "shell")).toStrictEqual({
      kind: "success",
      isError: false,
      exitCode: 0,
    });
    expect(cursorToolOutcome({ result: shell(7) }, "task")).toStrictEqual({
      kind: "success",
      isError: true,
    });
    // A task/read-style success value carries no exitCode: not an error.
    expect(
      cursorToolOutcome({ result: { status: "success", value: { content: "x" } } }, "read"),
    ).toStrictEqual({ kind: "success", isError: false });
    expect(cursorToolOutcome({ result: { status: "weird" } }, "shell")).toStrictEqual({
      kind: "unknown",
    });
  });

  test("an error status still reports failure when diagnostic data is missing or null", () => {
    for (const result of [{ status: "error" }, { status: "error", error: null }]) {
      expect(cursorToolOutcome({ result }, "shell")).toStrictEqual({
        kind: "error",
        isError: true,
      });
    }
  });

  test("timeout, spawn-error and rejection-looking error wrappers are generic errors, never denials", () => {
    // The SDK's actual conversions (installed @cursor/sdk 1.0.38,
    // dist/cjs/748.js): timeout, rejected and spawnError shell results all
    // become {status:'error', error:{message,...}}. The reason text
    // survives in error.message, but the rejection category does not - so
    // rejection-looking text must stay a generic error, never a denial.
    const wrappers = [
      {
        status: "error",
        error: { message: "Command timed out after 5ms", command: "slow", workingDirectory: "/w" },
      },
      {
        status: "error",
        error: {
          message: "sandbox denied the command",
          command: "rm -rf /",
          workingDirectory: "/w",
        },
      },
      {
        status: "error",
        error: { message: "Command rejected", command: "x", workingDirectory: "/w" },
      },
      {
        status: "error",
        error: { message: "Failed to spawn command", command: "y", workingDirectory: "/w" },
      },
    ];
    for (const wrapper of wrappers) {
      expect(cursorToolOutcome({ result: wrapper }, "shell")).toStrictEqual({
        kind: "error",
        isError: true,
      });
    }
  });
});

describe("cursorDenialEvent (moved verbatim)", () => {
  test("the denial observation names the tool and its reason, or the absence of one", () => {
    expect(cursorDenialEvent("shell", "sandbox denied")).toStrictEqual({
      kind: "error",
      message: "cursor denied shell: sandbox denied",
      denial: { tool: "shell", reason: "sandbox denied" },
    });
    expect(cursorDenialEvent("shell", "")).toStrictEqual({
      kind: "error",
      message: "cursor denied shell (no reason given)",
      denial: { tool: "shell", reason: "" },
    });
  });
});

describe("outcomeExit: a shell success's reported status, as a tool-result field (ADR 0015)", () => {
  test("only a shell success that reported a status carries exitCode; nothing else holds the key", () => {
    const outcome = (result: unknown, tool: string) => cursorToolOutcome({ result }, tool);
    expect(outcomeExit(outcome({ success: { exitCode: 2 } }, "shellToolCall"))).toStrictEqual({
      exitCode: 2,
    });
    expect(
      outcomeExit(outcome({ status: "success", value: { exitCode: 0 } }, "shell")),
    ).toStrictEqual({ exitCode: 0 });
    for (const settled of [
      outcome({ status: "success", value: { stdout: "" } }, "shell"),
      outcome({ status: "success", value: { exitCode: 0 } }, "read"),
      outcome({ success: { exitCode: 0 } }, "readToolCall"),
      outcome({ success: {} }, "shellToolCall"),
      outcome({ error: "boom" }, "shellToolCall"),
      outcome({ rejected: { reason: "no" } }, "shellToolCall"),
      outcome({ status: "weird" }, "shell"),
      outcome({}, "shell"),
    ])
      expect(outcomeExit(settled)).toStrictEqual({});
  });
});
