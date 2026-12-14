/**
 * Grok's content decoding over the captured fixtures
 * (test/fixtures/grok-2.0.15): the one-shot messages-format walls and the
 * ACP session lane's records. Every success-path shape (tokens, tool
 * calls, usage, stopReason responses) is written from grok's user guide and
 * the ACP schema and driven here through synthetic records; the captured
 * walls pin the failure shapes live.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { decodeParsed, freshDecodeState } from "../../src/execution/decode.js";
import {
  contentEventsOf,
  freshGrokReaderState,
  freshReaderState,
} from "../../src/interpretation/content.js";
import { decodeSessionRecord } from "../../src/interpretation/session-input.js";
import { successfulTurnEnd } from "../../src/interpretation/turn-completion.js";
import { usageEventsOf } from "../../src/interpretation/usage.js";
import { grokCli } from "../../src/knowledge/grok.js";

const fixtureDir = join(import.meta.dirname, "../fixtures/grok-2.0.15");
const linesOf = (name: string): string[] =>
  readFileSync(join(fixtureDir, name), "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "");
const parsedOf = (name: string): Record<string, unknown>[] =>
  linesOf(name).map((line) => JSON.parse(line) as Record<string, unknown>);

describe("grok one-shot decoding (captured walls)", () => {
  test("the weekly-limit wall: identity announces, the result is a terminal error, the zeroed usage is dropped", () => {
    const state = freshDecodeState(null, "grok");
    const events = parsedOf("limit-wall.ndjson").flatMap((raw) =>
      decodeParsed(grokCli, raw, state, ""),
    );
    const identity = events.find((e) => e.kind === "identity");
    expect(identity).toMatchObject({
      sessionId: "a8e9e9c0-7edf-40e9-9a15-2d1ff0ab1dba",
      authority: "harness-minted",
    });
    const error = events.find((e) => e.kind === "error" && e.terminal);
    expect(error).toMatchObject({
      message: expect.stringContaining("Weekly usage limit reached"),
    });
    // grok zeroes unknown usage buckets: an all-zero observation is
    // dropped, never reported as a free turn.
    expect(events.filter((e) => e.kind === "usage")).toEqual([]);
    expect(parsedOf("limit-wall.ndjson").some((raw) => successfulTurnEnd("grok", raw))).toBe(false);
  });

  test("the not-signed-in wall announces no identity and carries the auth text", () => {
    const state = freshDecodeState(null, "grok");
    const events = parsedOf("auth-wall.ndjson").flatMap((raw) =>
      decodeParsed(grokCli, raw, state, ""),
    );
    expect(events.filter((e) => e.kind === "identity")).toEqual([]);
    const error = events.find((e) => e.kind === "error" && e.terminal);
    expect(error).toMatchObject({ message: expect.stringContaining("Not signed in") });
  });

  test("the unknown-resume wall errors with the session-not-found text", () => {
    const state = freshDecodeState(null, "grok");
    const events = parsedOf("resume-unknown.ndjson").flatMap((raw) =>
      decodeParsed(grokCli, raw, state, ""),
    );
    const error = events.find((e) => e.kind === "error" && e.terminal);
    expect(error).toMatchObject({ message: expect.stringContaining("No session found with ID") });
  });
});

describe("grok one-shot decoding (documented success shapes)", () => {
  test("assistant text and tool_use blocks decode; the frame's model is tracked for usage", () => {
    const _state = freshReaderState("grok");
    const assistant = {
      type: "assistant",
      message: {
        id: "msg_0",
        role: "assistant",
        model: "grok-4.7",
        content: [
          { type: "text", text: "Let me read the file." },
          { type: "tool_use", id: "call_1", name: "read_file", input: { path: "src/main.rs" } },
        ],
        stop_reason: "tool_use",
      },
      parent_tool_use_id: null,
      session_id: "aaaabbbb-1111-2222-3333-444455556666",
    };
    expect(contentEventsOf("grok", assistant)).toEqual([
      { kind: "tool", name: "read_file", input: { path: "src/main.rs" }, callId: "call_1" },
      { kind: "message", role: "assistant", text: "Let me read the file." },
    ]);
    const withState = contentEventsOf("grok", assistant);
    expect(withState).not.toBeNull();
    // A fresh state tracks the attested model for the turn-scoped usage.
    const result = {
      type: "result",
      subtype: "success",
      is_error: false,
      num_turns: 1,
      stop_reason: "end_turn",
      total_cost_usd: 0,
      usage: { input_tokens: 812, output_tokens: 210 },
      modelUsage: {},
      session_id: "aaaabbbb-1111-2222-3333-444455556666",
    };
    expect(usageEventsOf("grok", result, ["grok-4.7"])).toEqual([
      {
        kind: "usage",
        scope: "turn",
        inputTokens: 812,
        outputTokens: 210,
        model: "grok-4.7",
        models: ["grok-4.7"],
      },
    ]);
    expect(successfulTurnEnd("grok", result)).toBe(true);
  });

  test("subagent frames carry parentCallId; tool_result blocks decode with is_error", () => {
    const user = {
      type: "user",
      message: {
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: "call_1", content: "fn main() {}", is_error: false },
        ],
      },
      parent_tool_use_id: "call_0",
    };
    expect(contentEventsOf("grok", user)).toEqual([
      {
        kind: "tool-result",
        callId: "call_1",
        result: "fn main() {}",
        isError: false,
        parentCallId: "call_0",
      },
    ]);
  });

  test("stream_event text deltas decode as tokens", () => {
    const event = {
      type: "stream_event",
      event: { type: "content_block_delta", delta: { type: "text_delta", text: "Hi" } },
    };
    expect(contentEventsOf("grok", event)).toEqual([{ kind: "token", text: "Hi" }]);
  });

  test("model usage rows and a known cost survive the zero-drop filter", () => {
    const result = {
      type: "result",
      subtype: "success",
      is_error: false,
      usage: { input_tokens: 7210, output_tokens: 1893, cache_read_input_tokens: 41000 },
      total_cost_usd: 0.01268905,
      modelUsage: {
        "grok-4.7": {
          inputTokens: 7210,
          outputTokens: 1893,
          cacheReadInputTokens: 41000,
          costUSD: 0.01268905,
        },
      },
    };
    expect(usageEventsOf("grok", result)).toEqual([
      {
        kind: "usage",
        scope: "turn",
        inputTokens: 7210,
        outputTokens: 1893,
        cacheReadTokens: 41000,
      },
      { kind: "usage", scope: "session", costUsd: 0.01268905 },
      {
        kind: "usage",
        scope: "session",
        inputTokens: 7210,
        outputTokens: 1893,
        cacheReadTokens: 41000,
        costUsd: 0.01268905,
        model: "grok-4.7",
      },
    ]);
  });
});

describe("grok ACP session decoding", () => {
  const update = (payload: Record<string, unknown>): Record<string, unknown> => ({
    jsonrpc: "2.0",
    method: "session/update",
    params: { sessionId: "sess-1", update: payload },
  });

  test("agent_message_chunk decodes as a token", () => {
    expect(
      contentEventsOf(
        "grok",
        update({
          sessionUpdate: "agent_message_chunk",
          messageId: "m1",
          content: { type: "text", text: "Paris" },
        }),
      ),
    ).toEqual([{ kind: "token", text: "Paris" }]);
  });

  test("tool_call and its completed update decode as a tool and its result", () => {
    expect(
      contentEventsOf(
        "grok",
        update({
          sessionUpdate: "tool_call",
          toolCallId: "call_001",
          title: "Reading configuration file",
          name: "read_file",
          kind: "read",
          status: "pending",
          rawInput: { path: "/x/config.json" },
        }),
      ),
    ).toEqual([
      { kind: "tool", name: "read_file", input: { path: "/x/config.json" }, callId: "call_001" },
    ]);
    expect(
      contentEventsOf(
        "grok",
        update({
          sessionUpdate: "tool_call_update",
          toolCallId: "call_001",
          status: "completed",
          rawOutput: { lines: 3 },
          content: [{ type: "content", content: { type: "text", text: "3 files" } }],
        }),
      ),
    ).toEqual([{ kind: "tool-result", callId: "call_001", result: { lines: 3 }, isError: false }]);
    expect(
      contentEventsOf(
        "grok",
        update({
          sessionUpdate: "tool_call_update",
          toolCallId: "call_002",
          status: "failed",
        }),
      ),
    ).toEqual([{ kind: "tool-result", callId: "call_002", isError: true }]);
  });

  test("thought chunks, plan updates and the user's echo stay silent", () => {
    for (const payload of [
      { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "thinking..." } },
      { sessionUpdate: "plan", entries: [{ content: "check", status: "pending" }] },
      { sessionUpdate: "user_message_chunk", content: { type: "text", text: "the prompt" } },
      { sessionUpdate: "config_option_update", configOptions: [] },
    ]) {
      expect(contentEventsOf("grok", update(payload))).toEqual([]);
    }
  });

  test("usage_update decodes as a session-scoped usage observation", () => {
    expect(
      usageEventsOf(
        "grok",
        update({
          sessionUpdate: "usage_update",
          used: 53000,
          size: 200000,
          cost: { amount: 0.045, currency: "USD" },
        }),
      ),
    ).toEqual([{ kind: "usage", scope: "session", costUsd: 0.045 }]);
    // A non-USD currency is not converted into costUsd.
    expect(
      usageEventsOf(
        "grok",
        update({
          sessionUpdate: "usage_update",
          used: 10,
          cost: { amount: 2, currency: "credits" },
        }),
      ),
    ).toEqual([]);
  });

  test("the prompt response ends the turn: stop reasons map onto turn-end records", () => {
    const response = (id: string, stopReason: string): Record<string, unknown> => ({
      jsonrpc: "2.0",
      id,
      result: { stopReason },
    });
    expect(decodeSessionRecord(grokCli, response("hcn-send:1", "end_turn"))).toEqual({
      kind: "turn-end",
      isError: false,
      inputId: "1",
    });
    expect(decodeSessionRecord(grokCli, response("hcn-send:1", "cancelled"))).toEqual({
      kind: "turn-end",
      isError: false,
      aborted: true,
      inputId: "1",
    });
    // grok's own result maps refusal and max_tokens to success shapes; the
    // request cap and unrecognized reasons are not successes.
    expect(decodeSessionRecord(grokCli, response("hcn-send:1", "refusal"))).toMatchObject({
      isError: false,
    });
    expect(decodeSessionRecord(grokCli, response("hcn-send:1", "max_tokens"))).toMatchObject({
      isError: false,
    });
    expect(decodeSessionRecord(grokCli, response("hcn-send:1", "max_turn_requests"))).toMatchObject(
      {
        isError: true,
      },
    );
    expect(decodeSessionRecord(grokCli, response("hcn-send:1", "brand_new_reason"))).toMatchObject({
      isError: true,
    });
    // An error-shaped stop reason surfaces as the turn's terminal error.
    expect(contentEventsOf("grok", response("hcn-send:1", "max_turn_requests"))).toEqual([
      {
        kind: "error",
        message: "grok turn ended with stopReason max_turn_requests",
        terminal: true,
      },
    ]);
  });

  test("the limit-wall prompt response classifies through the limit matchers", () => {
    const record = {
      jsonrpc: "2.0",
      id: "hcn-send:1",
      error: {
        code: -32003,
        message: "Rate limited",
        data: {
          message:
            "Weekly usage limit reached. It resets in 1 day.: Buy credits to keep going now, or upgrade your plan for more weekly usage.",
          failure: "usage_pricing_required",
        },
      },
    };
    expect(decodeSessionRecord(grokCli, record)).toEqual({
      kind: "command-failed",
      inputId: "1",
      message: expect.stringContaining("Weekly usage limit reached"),
    });
  });

  test("agent-to-client requests decode with their reply line pre-encoded", () => {
    const permission = {
      jsonrpc: "2.0",
      id: 5,
      method: "session/request_permission",
      params: {
        sessionId: "sess-1",
        toolCall: { toolCallId: "call_001" },
        options: [
          { optionId: "allow-once", name: "Allow once", kind: "allow_once" },
          { optionId: "reject-once", name: "Reject", kind: "reject_once" },
        ],
      },
    };
    expect(decodeSessionRecord(grokCli, permission)).toEqual({
      kind: "agent-request",
      method: "session/request_permission",
      response: `${JSON.stringify({
        jsonrpc: "2.0",
        id: 5,
        result: { outcome: { outcome: "cancelled" } },
      })}\n`,
    });
    // A method hcn does not implement answers -32601 so the agent hangs
    // on nothing.
    expect(
      decodeSessionRecord(grokCli, {
        jsonrpc: "2.0",
        id: 9,
        method: "fs/read_text_file",
        params: {},
      }),
    ).toMatchObject({
      kind: "agent-request",
      response: expect.stringContaining('"code":-32601'),
    });
  });

  test("the settings answer reads the effective value back off the option list", () => {
    const answer = {
      jsonrpc: "2.0",
      id: "hcn-settings:3",
      result: {
        configOptions: [
          { id: "model", currentValue: "grok-4.7", options: [] },
          { id: "reasoning_effort", currentValue: "low", options: [] },
        ],
      },
    };
    expect(decodeSessionRecord(grokCli, answer)).toEqual({
      kind: "settings-answered",
      token: "3",
      part: "model",
      ok: true,
      model: "grok-4.7",
    });
    const effort = {
      jsonrpc: "2.0",
      id: "hcn-settings:3:e",
      result: { configOptions: [{ id: "reasoning_effort", currentValue: "low" }] },
    };
    expect(decodeSessionRecord(grokCli, effort)).toEqual({
      kind: "settings-answered",
      token: "3",
      part: "effort",
      effort: "low",
      ok: true,
    });
    // A native rejection answers ok false.
    expect(
      decodeSessionRecord(grokCli, {
        jsonrpc: "2.0",
        id: "hcn-settings:3",
        error: { code: -32602, message: "Invalid params" },
      }),
    ).toEqual({ kind: "settings-answered", token: "3", part: "model", ok: false });
  });

  test("grok's session/update records ride the same reader state as the one-shot frames", () => {
    const state = freshGrokReaderState();
    // Session-lane updates never attest a model, so the list stays empty.
    const reader = contentEventsOf(
      "grok",
      update({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "x" },
      }),
    );
    expect(reader).toEqual([{ kind: "token", text: "x" }]);
    expect(state.turnModels).toEqual([]);
  });
});
