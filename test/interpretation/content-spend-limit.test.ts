/**
 * #519: a spend-limit 429 counts as a usage limit. Claude 2.1.333+'s release
 * notes document the 429 for a user's reached spend limit carrying
 * error.details.error_code spend_limit_reached, and the failed result record
 * surfaces that code as api_error_code; the claude reader turns it into a
 * usage-limit content event, like rate_limit_event before it (RFC-02 change
 * 12). Evidence: claude 2.1.336, the live binary with a fresh empty
 * CLAUDE_CONFIG_DIR and a dummy key against a loopback mock that answered
 * every /v1/messages with the documented 429 body, 2026-12-04; the excerpt
 * in test/fixtures/harnesses/claude-spend-limit.ndjson is that capture's
 * init, api_retry, synthetic assistant and result records, byte-identical
 * (the init is the fresh-config one: bundled skills and builtin plugins
 * only, no operator configuration). The
 * mock's message text is synthetic; the classification reads only the
 * documented api_error_code field, never the prose, because the real
 * gateway's message text has not been observed.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { decodeParsed, freshDecodeState } from "../../src/execution/decode.js";
import type { HarnessEvent } from "../../src/execution/events.js";
import {
  failureFromLimit,
  failureFromTerminalError,
  reduceFailures,
} from "../../src/execution/failure.js";
import { contentEventsOf } from "../../src/interpretation/content.js";
import { claudeCode } from "../../src/knowledge/claude-code.js";

const FIXTURES = join(import.meta.dirname, "..", "fixtures");

const records = (file: string): Record<string, unknown>[] =>
  readFileSync(join(FIXTURES, file), "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>);

const captured = records("harnesses/claude-spend-limit.ndjson");
const capturedResult = captured.find((r) => r.type === "result");
if (capturedResult === undefined) throw new Error("no result record in the capture");

describe("claude spend-limit 429 in the content reader", () => {
  test("the captured result record carries the documented api_error_code", () => {
    // The capture's own facts, so a claude change that drops or renames the
    // field fails here rather than silently reverting the classification.
    expect(capturedResult.api_error_code).toBe("spend_limit_reached");
    expect(capturedResult.api_error_status).toBe(429);
    expect(capturedResult.is_error).toBe(true);
  });

  test("a spend-limit result is a usage-limit event, followed by the native terminal error", () => {
    const events = contentEventsOf("claude", capturedResult);
    expect(events[0]).toEqual({
      kind: "limit",
      code: "usage-limit",
      detail: "api_error_code=spend_limit_reached",
    });
    const error = events.find(
      (event): event is { kind: "error"; message: string; terminal?: boolean } =>
        event.kind === "error",
    );
    expect(error?.terminal).toBe(true);
    expect(error?.message).toContain("API Error: Request rejected (429)");
  });

  test("the capture's api_retry records stay droppable progress, never failures", () => {
    const retries = captured.filter((r) => r.type === "system" && r.subtype === "api_retry");
    expect(retries.length).toBeGreaterThan(0);
    for (const record of retries) {
      for (const event of contentEventsOf("claude", record)) {
        expect(event.kind).toBe("progress");
      }
    }
  });

  test("the stream decoder yields the usage-limit failure, and it outranks the terminal error's task failure", () => {
    const state = freshDecodeState("claude");
    const events = decodeParsed(claudeCode, capturedResult, state, "sonnet");
    const failures = events.filter(
      (event): event is Extract<HarnessEvent, { kind: "failure" }> => event.kind === "failure",
    );
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({
      class: "usage-limit",
      code: "usage-limit",
      retryable: true,
    });
    const error = events.find(
      (event): event is Extract<HarnessEvent, { kind: "error" }> => event.kind === "error",
    );
    expect(error?.terminal).toBe(true);
    // The runner pushes both failures; the reducer keeps the limit wall.
    const reduced = reduceFailures([
      failureFromLimit("usage-limit", "api_error_code=spend_limit_reached"),
      failureFromTerminalError(claudeCode, error?.message ?? ""),
    ]);
    expect(reduced?.class).toBe("usage-limit");
  });

  test("only the documented code reads as a limit; the field alone decides nothing else", () => {
    const variant = { ...capturedResult, api_error_code: "some_future_code" };
    expect(contentEventsOf("claude", variant).some((event) => event.kind === "limit")).toBe(false);
    // A success-shaped record carrying the code still states the wall.
    const unflagged = { ...capturedResult, is_error: false };
    expect(contentEventsOf("claude", unflagged)[0]).toMatchObject({
      kind: "limit",
      code: "usage-limit",
    });
  });
});
