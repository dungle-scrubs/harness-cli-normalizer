/**
 * openSession over the grok ACP session lane (grok agent stdio): NDJSON
 * JSON-RPC over stdio, one process, many turns. The identity probe is the
 * initialize handshake plus the session open (session/new fresh,
 * session/resume with the caller's id); the spawn model/effort ride
 * session/set_config_option written at open; a send is a session/prompt
 * request whose RESPONSE is both the send's receipt and the turn delimiter;
 * session/cancel interrupts settle on the prompt response's cancelled stop
 * reason; agent-to-client requests are answered so the agent never hangs.
 * Wire evidence: test/fixtures/grok-2.0.15/acp-session.ndjson (grok 2.0.15,
 * account at its weekly limit - the error paths are live, the success
 * shapes are ACP-schema-driven and asserted through the fakes).
 */
import { describe, expect, test } from "vitest";
import type { HarnessEvent } from "../../src/execution/events.js";
import {
  openSession,
  type SessionHandle,
  type SessionInterruptResult,
  type SessionTurn,
} from "../../src/execution/open-session.js";
import { composeEscalatedPrompt } from "../../src/interpretation/question.js";
import { grokCli } from "../../src/knowledge/grok.js";
import { FakeClock, FakeProcess, fakeSignal, fakeSpawner } from "./fakes.js";

const sid = "eb04301d-8756-4a8b-ae3e-aac0e71f7265";
const minted = "d818505a-7bc2-4c76-85f7-791daffc48e3";

const jsonrpc = (id: string | number, result: unknown) =>
  JSON.stringify({ id, result, jsonrpc: "2.0" });
const jsonrpcError = (id: string | number, code: number, message: string, data?: unknown) =>
  JSON.stringify({
    error: { code, message, ...(data === undefined ? {} : { data }) },
    id,
    jsonrpc: "2.0",
  });
const sessionUpdate = (update: unknown) =>
  JSON.stringify({
    method: "session/update",
    params: { sessionId: minted, update },
    jsonrpc: "2.0",
  });

const drainTurn = async (turn: AsyncIterable<HarnessEvent>): Promise<HarnessEvent[]> => {
  const out: HarnessEvent[] = [];
  for await (const e of turn) out.push(e);
  return out;
};

const makeDeps = (proc: FakeProcess) => {
  const spawner = fakeSpawner([proc]);
  const sig = fakeSignal();
  const clock = new FakeClock();
  const logged: Record<string, unknown>[] = [];
  return {
    spawn: spawner.spawn,
    clock,
    signal: sig.signal,
    spawner,
    sig,
    logged,
    log: (event: Record<string, unknown>) => logged.push(event),
  };
};

/** Open a grok session against a fake process: the probe (initialize +
 * session/new) is written, the session/new response carries the minted id,
 * identity is announced and read off the iterable. */
const openGrokSession = async (
  proc: FakeProcess,
  opts: { isResume?: boolean; model?: string; effort?: string; cwd?: string } = {},
) => {
  const d = makeDeps(proc);
  const session = openSession(
    grokCli,
    {
      sessionId: sid,
      ...(opts.isResume === undefined ? {} : { isResume: opts.isResume }),
      ...(opts.model === undefined ? {} : { model: opts.model }),
      ...(opts.effort === undefined ? {} : { effort: opts.effort }),
      ...(opts.cwd === undefined ? {} : { cwd: opts.cwd }),
    },
    d,
  );
  expect(d.spawner.calls[0]?.argv).toEqual(["grok", "agent", "--no-leader", "stdio"]);
  const turnsIter = session.turns[Symbol.asyncIterator]();
  proc.emitLine(jsonrpc("hcn-initialize", { protocolVersion: 1, agentCapabilities: {} }));
  proc.emitLine(jsonrpc("hcn-identity", { sessionId: minted, modes: {} }));
  // The identity event parks for the first published turn (the codex
  // precedent); a microtask lets the pump process the probe responses.
  await new Promise((r) => setTimeout(r, 0));
  return { d, session, turnsIter };
};

const readNext = async <T>(iter: AsyncIterator<T>): Promise<T | undefined> => {
  const next = await iter.next();
  return next.done ? undefined : next.value;
};

/** Poll until the condition holds (the runner's pumps are async; a single
 * tick is not always enough for a chained settings write to land). */
const waitFor = async (condition: () => boolean, ms = 200): Promise<void> => {
  for (let elapsed = 0; !condition() && elapsed < ms; elapsed += 5) {
    await new Promise((r) => setTimeout(r, 5));
  }
};

const settleSession = async (proc: FakeProcess, session: SessionHandle): Promise<void> => {
  proc.exit(0);
  await session.close().catch(() => undefined);
};

describe("openSession (grok ACP, fake process)", () => {
  test("the probe opens the session on the cwd; the spawn model and effort ride set_config_option after identity", async () => {
    const proc = new FakeProcess();
    const { session, turnsIter } = await openGrokSession(proc, {
      model: "grok-4.6",
      effort: "low",
      cwd: "/tmp/w",
    });
    session.send({ id: "early", text: "fixture" });
    expect(proc.stdinLines).toHaveLength(3);
    // stdinLines is a getter that rebuilds on every read: never snapshot it.
    const written = () => proc.stdinLines;
    expect(JSON.parse(written()[0] ?? "")).toMatchObject({
      method: "initialize",
      params: { protocolVersion: 1, clientCapabilities: {} },
    });
    expect(JSON.parse(written()[1] ?? "")).toEqual({
      jsonrpc: "2.0",
      id: "hcn-identity",
      method: "session/new",
      params: { cwd: "/tmp/w", mcpServers: [] },
    });
    // The spawn configuration follows identity, ahead of any send: the
    // model write first (one op, sequenced phases), then the effort write
    // once the model answer confirms.
    expect(JSON.parse(written()[2] ?? "")).toEqual({
      jsonrpc: "2.0",
      id: "hcn-settings:1",
      method: "session/set_config_option",
      params: { sessionId: minted, configId: "model", value: "grok-4.6" },
    });
    proc.emitLine(
      jsonrpc("hcn-settings:1", {
        configOptions: [{ id: "model", currentValue: "grok-4.6" }],
      }),
    );
    await waitFor(() => written().length > 3);
    expect(JSON.parse(written()[3] ?? "")).toEqual({
      jsonrpc: "2.0",
      id: "hcn-settings:1:e",
      method: "session/set_config_option",
      params: { sessionId: minted, configId: "reasoning_effort", value: "low" },
    });
    proc.emitLine(
      jsonrpc("hcn-settings:1:e", {
        configOptions: [{ id: "reasoning_effort", currentValue: "low" }],
      }),
    );
    await waitFor(() => written().length > 4);
    expect(JSON.parse(written()[4] ?? "")).toMatchObject({ method: "session/prompt" });
    proc.emitLine(jsonrpc("hcn-send:1", { stopReason: "end_turn" }));
    await settleSession(proc, session);
    void turnsIter;
  });

  test("a send writes session/prompt; its response settles the disposition and ends the turn", async () => {
    const proc = new FakeProcess();
    const { session, turnsIter } = await openGrokSession(proc);
    const sent = session.send({ id: "in-1", text: "fixture" });
    expect(JSON.parse(proc.stdinLines.at(-1) ?? "")).toEqual({
      jsonrpc: "2.0",
      id: "hcn-send:1",
      method: "session/prompt",
      params: {
        sessionId: minted,
        prompt: [{ type: "text", text: composeEscalatedPrompt("fixture", "ask", "session") }],
      },
    });
    // The marker IS the turn (a SessionTurn channel); the parked identity
    // flushes into it.
    const turn = (await readNext(turnsIter)) as SessionTurn;
    expect(turn).toMatchObject({ inputId: "in-1" });
    proc.emitLine(
      sessionUpdate({
        sessionUpdate: "agent_message_chunk",
        messageId: "m1",
        content: { type: "text", text: "BANJO" },
      }),
    );
    proc.emitLine(jsonrpc("hcn-send:1", { stopReason: "end_turn" }));
    const settled = await sent.settled;
    expect(settled).toEqual({ disposition: "started" });
    const events = await drainTurn(turn);
    expect(events.map((e) => e.kind)).toEqual(["identity", "token", "message", "done"]);
    expect(events[2]).toMatchObject({ kind: "message", role: "assistant", text: "BANJO" });
    expect(events[3]).toMatchObject({ kind: "done", cause: "clean" });
    await settleSession(proc, session);
  });

  test("the weekly-limit prompt error ends the turn failed with the limit classification", async () => {
    const proc = new FakeProcess();
    const { session, turnsIter } = await openGrokSession(proc);
    const sent = session.send({ id: "in-1", text: "fixture" });
    const turn = (await readNext(turnsIter)) as SessionTurn;
    expect(turn).toMatchObject({ inputId: "in-1" });
    proc.emitLine(
      jsonrpcError("hcn-send:1", -32003, "Rate limited", {
        message:
          "Weekly usage limit reached. It resets in 1 day.: Buy credits to keep going now, or upgrade your plan for more weekly usage.",
        failure: "usage_pricing_required",
      }),
    );
    const settled = await sent.settled;
    expect(settled).toEqual({ disposition: "rejected", reason: "native-rejected" });
    const events = await drainTurn(turn);
    expect(events.at(-1)).toMatchObject({ kind: "done", cause: "limit" });
    const failure = (
      events.at(-1) as {
        failure?: { class: string; code: string; message: string };
      }
    ).failure;
    // The failure class collapses the limit codes: a weekly-limit wall is
    // the usage-limit class, the code keeps the weekly distinction.
    expect(failure).toMatchObject({ class: "usage-limit", code: "weekly-limit" });
    expect(failure?.message).toContain("Weekly usage limit reached");
    await settleSession(proc, session);
  });

  test("session/cancel interrupts settle on the prompt response's cancelled stop reason", async () => {
    const proc = new FakeProcess();
    const { session, turnsIter } = await openGrokSession(proc);
    session.send({ id: "in-1", text: "fixture" });
    const turn = (await readNext(turnsIter)) as SessionTurn;
    expect(turn).toMatchObject({ inputId: "in-1" });
    const interrupt: SessionInterruptResult = session.interrupt({ id: "int-1" });
    expect(interrupt.state).toBe("requested");
    if (interrupt.state !== "requested") throw new Error("interrupt was not requested");
    // The notification carries no request id: nothing answers it.
    expect(JSON.parse(proc.stdinLines.at(-1) ?? "")).toEqual({
      jsonrpc: "2.0",
      method: "session/cancel",
      params: { sessionId: minted },
    });
    proc.emitLine(jsonrpc("hcn-send:1", { stopReason: "cancelled" }));
    const receipt = await interrupt.settled;
    expect(receipt).toEqual({ state: "interrupted" });
    const events = await drainTurn(turn);
    expect(events.at(-1)).toMatchObject({ kind: "done", cause: "clean" });
    await settleSession(proc, session);
  });

  test("an interrupt while idle settles not-active immediately", async () => {
    const proc = new FakeProcess();
    const { session, turnsIter } = await openGrokSession(proc);
    const interrupt: SessionInterruptResult = session.interrupt({ id: "int-1" });
    expect(interrupt.state).toBe("requested");
    if (interrupt.state !== "requested") throw new Error("interrupt was not requested");
    const receipt = await interrupt.settled;
    expect(receipt).toEqual({ state: "not-active" });
    await settleSession(proc, session);
    void turnsIter;
  });

  test("a settings op submitted before identity parks and submits once the minted id is known", async () => {
    const proc = new FakeProcess();
    const d = makeDeps(proc);
    const session = openSession(grokCli, { sessionId: sid }, d);
    const turnsIter = session.turns[Symbol.asyncIterator]();
    // The op arrives before the probe answers: nothing is written yet.
    const receipt = session.settings({ id: "s1", effort: "low" });
    await new Promise((r) => setTimeout(r, 0));
    expect(proc.stdinLines).toHaveLength(2); // probe only
    // Identity lands; the parked op submits behind it.
    proc.emitLine(jsonrpc("hcn-initialize", { protocolVersion: 1 }));
    proc.emitLine(jsonrpc("hcn-identity", { sessionId: minted }));
    await waitFor(() => proc.stdinLines.length > 2);
    expect(JSON.parse(proc.stdinLines[2] ?? "")).toMatchObject({
      method: "session/set_config_option",
      params: { sessionId: minted, configId: "reasoning_effort", value: "low" },
    });
    // The op is effort-only: its wire id carries the ":e" suffix.
    proc.emitLine(
      jsonrpc("hcn-settings:1:e", {
        configOptions: [{ id: "reasoning_effort", currentValue: "low" }],
      }),
    );
    const settled = await receipt;
    expect(settled).toMatchObject({ state: "applied", effort: "low" });
    void turnsIter;
    await settleSession(proc, session);
  });

  test("agent requests are answered: permission cancelled, unknown method -32601", async () => {
    const proc = new FakeProcess();
    const { session, turnsIter } = await openGrokSession(proc);
    const before = proc.stdinLines.length;
    proc.emitLine(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 5,
        method: "session/request_permission",
        params: {
          sessionId: minted,
          toolCall: { toolCallId: "call_001" },
          options: [{ optionId: "allow-once", name: "Allow once", kind: "allow_once" }],
        },
      }),
    );
    proc.emitLine(
      JSON.stringify({ jsonrpc: "2.0", id: 9, method: "fs/read_text_file", params: {} }),
    );
    await new Promise((r) => setTimeout(r, 0));
    const written = proc.stdinLines.slice(before); // already a fresh array
    expect(JSON.parse(written[0] ?? "")).toEqual({
      jsonrpc: "2.0",
      id: 5,
      result: { outcome: { outcome: "cancelled" } },
    });
    expect(JSON.parse(written[1] ?? "")).toEqual({
      jsonrpc: "2.0",
      id: 9,
      error: { code: -32601, message: "Method not found" },
    });
    await settleSession(proc, session);
    void turnsIter;
  });

  test("two prompts sent before identity retain their separate turn ids and replies", async () => {
    const proc = new FakeProcess();
    const session = openSession(grokCli, { sessionId: sid }, makeDeps(proc));
    const turns = session.turns[Symbol.asyncIterator]();
    session.send({ id: "first", text: "one" });
    session.send({ id: "second", text: "two" });
    proc.emitLine(jsonrpc("hcn-initialize", { protocolVersion: 1 }));
    proc.emitLine(jsonrpc("hcn-identity", { sessionId: minted }));
    await waitFor(() => proc.stdinLines.length >= 3);
    expect(proc.stdinLines).toHaveLength(3);
    for (const [index, key] of ["first", "second"].entries()) {
      await waitFor(() => proc.stdinLines.length === index + 3);
      expect(JSON.parse(proc.stdinLines[index + 2] ?? "")).toMatchObject({
        id: `hcn-send:${index + 1}`,
      });
      proc.emitLine(
        sessionUpdate({
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: key },
        }),
      );
      proc.emitLine(jsonrpc(`hcn-send:${index + 1}`, { stopReason: "end_turn" }));
    }
    await new Promise((r) => setTimeout(r, 0));
    proc.exit(0);
    for (const key of ["first", "second"]) {
      const turn = (await readNext(turns)) as SessionTurn;
      expect(turn?.inputId).toBe(key);
      expect(await drainTurn(turn)).toContainEqual({
        kind: "message",
        role: "assistant",
        text: key,
      });
    }
    await session.close();
  });

  test("busy sends wait for the active response and ignore early and duplicate replies", async () => {
    const proc = new FakeProcess();
    const { d, session, turnsIter } = await openGrokSession(proc);
    const first = session.send({ id: "a", text: "one" });
    const second = session.send({ id: "b", text: "two" });
    const third = session.send({ id: "c", text: "three" });
    expect(proc.stdinLines).toHaveLength(3);
    proc.emitLine(jsonrpc("hcn-send:2", { stopReason: "end_turn" }));
    proc.emitLine(jsonrpcError("hcn-send:3", -1, "early"));
    proc.emitLine(jsonrpcError("unrecognized", -1, "untrusted error text"));
    proc.emitLine(
      sessionUpdate({
        sessionUpdate: "agent_message_chunk",
        content: { type: "text", text: "first" },
      }),
    );
    proc.emitLine(jsonrpc("hcn-send:1", { stopReason: "end_turn" }));
    expect(await first.settled).toEqual({ disposition: "started" });
    expect(d.logged.filter((e) => e.event === "unexpected_response")).toEqual([
      { event: "unexpected_response", sessionId: sid, kind: "command-failed", token: "3" },
      { event: "unexpected_response", sessionId: sid, kind: "command-failed" },
    ]);
    const turn = (await readNext(turnsIter)) as SessionTurn;
    expect(await drainTurn(turn)).toContainEqual({
      kind: "message",
      role: "assistant",
      text: "first",
    });
    await waitFor(() => proc.stdinLines.length >= 4);
    expect(proc.stdinLines).toHaveLength(4);
    proc.emitLine(jsonrpc("hcn-send:1", { stopReason: "end_turn" }));
    proc.emitLine(jsonrpcError("hcn-send:2", -1, "rejected"));
    expect(await second.settled).toEqual({ disposition: "rejected", reason: "native-rejected" });
    await waitFor(() => proc.stdinLines.length >= 5);
    expect(JSON.parse(proc.stdinLines[4] ?? "")).toMatchObject({ id: "hcn-send:3" });
    proc.emitLine(jsonrpc("hcn-send:3", { stopReason: "end_turn" }));
    expect(await third.settled).toEqual({ disposition: "started" });
    await settleSession(proc, session);
  });

  test("interrupt before identity drops all buffered sends without cancelling the caller handle", async () => {
    const proc = new FakeProcess();
    const d = makeDeps(proc);
    const session = openSession(grokCli, { sessionId: sid }, d);
    const sends = ["a", "b"].map((id) => session.send({ id, text: id }));
    const interrupt = session.interrupt({ id: "stop" });
    expect(interrupt).toEqual({ state: "rejected", reason: "unsupported" });
    const metadata = {
      sessionId: sid,
      id: "stop",
      token: "3",
      state: "rejected",
      reason: "unsupported",
    };
    expect(d.logged.filter((e) => e.id === "stop")).toEqual([
      { event: "interrupt", ...metadata },
      { event: "interrupt_settled", ...metadata, interruptedSends: 2 },
    ]);
    for (const send of sends)
      expect(await send.settled).toEqual({ disposition: "rejected", reason: "interrupted" });
    proc.emitLine(jsonrpc("hcn-initialize", { protocolVersion: 1 }));
    proc.emitLine(jsonrpc("hcn-identity", { sessionId: minted }));
    session.send({ id: "later", text: "later" });
    await waitFor(() => proc.stdinLines.length >= 3);
    expect(proc.stdinLines).toHaveLength(3);
    expect(JSON.parse(proc.stdinLines[2] ?? "")).toMatchObject({
      id: "hcn-send:4",
      params: { sessionId: minted },
    });
    proc.emitLine(jsonrpc("hcn-send:4", { stopReason: "end_turn" }));
    await settleSession(proc, session);
  });

  test("session memory off overrides the child environment only when requested", async () => {
    for (const memory of [false, true, undefined]) {
      const proc = new FakeProcess();
      const d = makeDeps(proc);
      const session = openSession(grokCli, { sessionId: sid, memory }, d);
      expect(d.spawner.calls[0]?.opts.env).toEqual(
        memory === false ? { GROK_MEMORY: "0" } : undefined,
      );
      await settleSession(proc, session);
    }
  });

  test("a successful resume confirms the requested id without echoing it", async () => {
    const proc = new FakeProcess();
    const session = openSession(grokCli, { sessionId: sid, isResume: true }, makeDeps(proc));
    session.send({ id: "early", text: "fixture" });
    proc.emitLine(jsonrpc("hcn-initialize", { protocolVersion: 1 }));
    proc.emitLine(jsonrpc("hcn-identity", { configOptions: [] }));
    await waitFor(() => proc.stdinLines.length > 2);
    expect(JSON.parse(proc.stdinLines[2] ?? "")).toMatchObject({
      method: "session/prompt",
      params: { sessionId: sid },
    });
    proc.emitLine(jsonrpc("hcn-send:1", { stopReason: "end_turn" }));
    await settleSession(proc, session);
  });

  test("settings report the effective effort and reject missing confirmation", async () => {
    const proc = new FakeProcess();
    const { session } = await openGrokSession(proc);
    const first = session.settings({ id: "one", effort: "high" });
    proc.emitLine(
      jsonrpc("hcn-settings:1:e", {
        configOptions: [{ id: "reasoning_effort", currentValue: "low" }],
      }),
    );
    expect(await first).toEqual({ state: "rejected", reason: "native-rejected", effort: "low" });
    const second = session.settings({ id: "two", effort: "high" });
    proc.emitLine(jsonrpc("hcn-settings:2:e", { configOptions: [] }));
    expect(await second).toMatchObject({ state: "rejected" });
    await settleSession(proc, session);
  });

  test("a refused session open (unknown resume id) fails the session, never hangs", async () => {
    const proc = new FakeProcess();
    const d = makeDeps(proc);
    const logged: Record<string, unknown>[] = [];
    const session = openSession(
      grokCli,
      { sessionId: sid, isResume: true },
      { ...d, log: (e) => logged.push(e) },
    );
    void session.turns[Symbol.asyncIterator]();
    // The probe is initialize + session/resume with the caller's id.
    expect(JSON.parse(proc.stdinLines[1] ?? "")).toMatchObject({
      method: "session/resume",
      params: { sessionId: sid },
    });
    proc.emitLine(jsonrpc("hcn-initialize", { protocolVersion: 1 }));
    proc.emitLine(
      jsonrpcError("hcn-identity", -32603, "Path not found.", {
        detail: "No such file or directory (os error 2)",
        code: "FS_NOT_FOUND",
      }),
    );
    await new Promise((r) => setTimeout(r, 10));
    expect(proc.stdinEnded).toBe(true);
    proc.exit(0);
    await new Promise((r) => setTimeout(r, 10));
    const close = logged.find((e) => e.event === "session_close");
    expect(close).toMatchObject({ cause: "failed", exitCode: 0 });
    const failure = (close as { failure?: { class: string; message: string } })?.failure;
    expect(failure?.class).toBe("native");
    expect(failure?.message).toContain("Path not found.");
  });

  test("a rejected spawn-config op fails the session with the reason it could not set", async () => {
    const proc = new FakeProcess();
    const logged: Record<string, unknown>[] = [];
    const d = makeDeps(proc);
    const session = openSession(
      grokCli,
      { sessionId: sid, model: "grok-4.6" },
      { ...d, log: (e) => logged.push(e) },
    );
    const turnsIter = session.turns[Symbol.asyncIterator]();
    proc.emitLine(jsonrpc("hcn-initialize", { protocolVersion: 1 }));
    proc.emitLine(jsonrpc("hcn-identity", { sessionId: minted }));
    proc.emitLine(
      jsonrpcError("hcn-settings:1", -32602, "Invalid params", {
        message: "unknown model id",
      }),
    );
    await new Promise((r) => setTimeout(r, 10));
    expect(proc.stdinEnded).toBe(true);
    proc.exit(0);
    await new Promise((r) => setTimeout(r, 10));
    const close = logged.find((e) => e.event === "session_close");
    expect(close).toMatchObject({ cause: "failed", exitCode: 0 });
    const failure = (close as { failure?: { class: string; message: string } })?.failure;
    expect(failure?.message).toContain("session configuration failed");
    void turnsIter;
  });
});
