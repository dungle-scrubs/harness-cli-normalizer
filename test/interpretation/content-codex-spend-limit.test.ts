/** Native Codex 0.174.0 output from synthetic HTTP 429 responses.
 * See .evidence/codex-followups/spend-limit/probe.mjs for the isolated probe. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { decodeParsed, freshDecodeState } from "../../src/execution/decode.js";
import { failureFromTerminalError } from "../../src/execution/failure.js";
import { contentEventsOf } from "../../src/interpretation/content.js";
import { detectLimitInLine } from "../../src/interpretation/limits.js";
import { claudeCode } from "../../src/knowledge/claude-code.js";
import { codexCli } from "../../src/knowledge/codex.js";

const records = (name: string): unknown[] =>
  readFileSync(join(import.meta.dirname, "../fixtures/harnesses", `${name}.ndjson`), "utf8")
    .trim()
    .split("\n")
    .map((line): unknown => JSON.parse(line));

const codes = [
  "apiKeySpendLimitExceeded",
  "projectSpendLimitExceeded",
  "organizationSpendLimitExceeded",
];

describe("Codex API spend limits (#520)", () => {
  test.each(records("codex-spend-limit"))(
    "exec terminal error classifies as usage-limit: %j",
    (record) => {
      const events = contentEventsOf("codex", record);
      const error = events.find((event) => event.kind === "error");
      expect(error).toMatchObject({ kind: "error", terminal: true });
      if (error?.kind !== "error") throw new Error("Missing captured terminal error");
      expect(failureFromTerminalError(codexCli, error.message)).toMatchObject({
        class: "usage-limit",
        code: "usage-limit",
        retryable: true,
      });
    },
  );

  test.each(records("codex-spend-limit-session"))(
    "session retains native error and emits usage-limit: %j",
    (record) => {
      const events = contentEventsOf("codex", record);
      expect(events[0]).toMatchObject({ kind: "limit", code: "usage-limit" });
      expect(events[1]).toMatchObject({ kind: "error", terminal: true });
    },
  );

  test.each(codes)("session code %s classifies independently of message text", (code) => {
    const error = { codexErrorInfo: code, message: "Request denied" };
    for (const record of [
      { method: "error", params: { error, willRetry: false } },
      { method: "turn/completed", params: { turn: { status: "failed", error } } },
    ]) {
      expect(contentEventsOf("codex", record)).toEqual([
        { kind: "limit", code: "usage-limit", detail: `codexErrorInfo=${code}` },
        { kind: "error", message: "Request denied", terminal: true },
      ]);
    }
  });

  test("unknown codes and retrying errors do not invent a spend wall", () => {
    for (const [code, willRetry] of [
      ["futureCode", false],
      [codes[0], true],
    ]) {
      expect(
        contentEventsOf("codex", {
          method: "error",
          params: { error: { codexErrorInfo: code, message: "Request denied" }, willRetry },
        }),
      ).toEqual([{ kind: "error", message: "Request denied", terminal: !willRetry }]);
    }
  });

  test.each([...records("codex-spend-limit"), ...records("codex-spend-limit-session")])(
    "the decoder streams both the limit observation and failure: %j",
    (record) => {
      const events = decodeParsed(codexCli, record, freshDecodeState("codex"), "gpt-6.1-sol");
      expect(events).toContainEqual({
        kind: "limit",
        code: "usage-limit",
        message: "limit wall detected (usage-limit)",
      });
      expect(events).toContainEqual(
        expect.objectContaining({
          kind: "failure",
          class: "usage-limit",
          code: "usage-limit",
          retryable: true,
        }),
      );
      expect(events).toContainEqual(expect.objectContaining({ kind: "error", terminal: true }));
    },
  );

  test("text matcher is Codex-only and covers exactly the native scopes", () => {
    const message = "Your API key has reached its spend limit.";
    expect(detectLimitInLine(claudeCode, message)).toBeNull();
    expect(detectLimitInLine(codexCli, `${message} HTTP 429`)).toBe("usage-limit");
    for (const scope of ["account", "workspace", "user"]) {
      expect(
        detectLimitInLine(codexCli, `Your API ${scope} has reached its spend limit.`),
      ).toBeNull();
    }
    expect(
      contentEventsOf("codex", {
        type: "item.completed",
        item: { type: "agent_message", text: message },
      }),
    ).toEqual([{ kind: "message", role: "assistant", text: message }]);
  });
});
