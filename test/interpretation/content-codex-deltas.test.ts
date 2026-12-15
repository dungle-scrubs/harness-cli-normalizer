/**
 * Codex session text deltas (issue #591).
 *
 * codex app-server sends `item/agentMessage/delta` while it writes a reply,
 * then `item/completed` with the whole agentMessage. The session lane
 * forwards each delta as a token and the completed item as one message.
 *
 * Input provenance: the replay reads the committed app-server capture
 * test/fixtures/codex-0.159.2/session/appserver-session.ndjson verbatim; the
 * boundary cases name the reader contract they pin. The live check on
 * 0.177.3 is recorded in .evidence/codex-session-deltas/verification.md.
 */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { contentEventsOf } from "../../src/interpretation/content.js";
import { nativeApprovalContent } from "../../src/interpretation/native-approval-content.js";
import { codexCli } from "../../src/knowledge/codex.js";

const CAPTURE = new URL(
  "../fixtures/codex-0.159.2/session/appserver-session.ndjson",
  import.meta.url,
);

/** The notifications codex sent, in order, as the session lane reads them. */
function received(): Record<string, unknown>[] {
  return readFileSync(CAPTURE, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as { kind: string; line: Record<string, unknown> })
    .filter((record) => record.kind === "a:recv" && typeof record.line.method === "string")
    .map((record) => record.line);
}

describe("codex session text deltas", () => {
  test("each agentMessage arrives as its deltas, then the whole text once", () => {
    const notifications = received();
    const deltas = notifications.filter((n) => n.method === "item/agentMessage/delta");
    expect(deltas.length).toBeGreaterThan(0);
    const events = notifications.flatMap((n) => contentEventsOf("codex", n));
    const text = events.filter((e) => e.kind === "token" || e.kind === "message");
    // Split the stream at each message: what streamed before it is its text.
    let streamed = "";
    let messages = 0;
    for (const event of text) {
      if (event.kind === "token") {
        streamed += event.text;
        continue;
      }
      if (event.kind !== "message") continue;
      messages++;
      expect(streamed.length).toBeGreaterThan(0);
      expect(streamed).toBe(event.text);
      streamed = "";
    }
    expect(messages).toBeGreaterThan(0);
    expect(streamed).toBe("");
    // One token per non-empty delta, in order, each with the delta's exact text.
    const sent = deltas
      .map((n) => (n.params as { delta?: unknown }).delta)
      .filter((delta) => delta !== "");
    const tokens = events.flatMap((e) => (e.kind === "token" ? [e.text] : []));
    expect(tokens).toEqual(sent);
  });

  test("only the delta method yields tokens", () => {
    // exec --json has no delta record; a type shaped like one is not read as text.
    expect(contentEventsOf("codex", { type: "agent_message.delta", delta: "x" })).toEqual([]);
    // A delta field on another method is not reply text.
    expect(
      contentEventsOf("codex", {
        method: "item/reasoning/textDelta",
        params: { itemId: "rs_1", delta: "x" },
      }).filter((e) => e.kind === "token"),
    ).toEqual([]);
  });

  test("a delta with no text, or no params, adds nothing", () => {
    const params = { threadId: "t", turnId: "u", itemId: "msg_1" };
    expect(
      contentEventsOf("codex", {
        method: "item/agentMessage/delta",
        params: { ...params, delta: "" },
      }),
    ).toEqual([]);
    expect(
      contentEventsOf("codex", {
        method: "item/agentMessage/delta",
        params: { ...params, delta: 7 },
      }),
    ).toEqual([]);
    expect(contentEventsOf("codex", { method: "item/agentMessage/delta" })).toEqual([]);
  });

  test("a delta keeps its text exactly, whitespace included", () => {
    expect(
      contentEventsOf("codex", {
        method: "item/agentMessage/delta",
        params: { itemId: "msg_1", delta: "  \n" },
      }),
    ).toEqual([{ kind: "token", text: "  \n" }]);
  });

  test("the native-approval lane forwards each delta once", () => {
    expect(
      nativeApprovalContent("item/agentMessage/delta", { itemId: "msg_1", delta: "Wor" }),
    ).toEqual([{ kind: "token", text: "Wor" }]);
    expect(
      nativeApprovalContent("item/agentMessage/delta", { itemId: "msg_1", delta: "" }),
    ).toEqual([]);
  });

  test("the descriptor claims token streaming for sessions and message for runs", () => {
    expect(codexCli.capabilities.streamingByMode["headless-session"]).toBe("token");
    expect(codexCli.capabilities.streamingByMode["headless-turn"]).toBe("message");
    expect(codexCli.capabilities.streamingByMode.interactive).toBe("none");
  });
});
