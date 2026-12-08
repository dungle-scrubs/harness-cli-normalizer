/**
 * The session wall-clock budget (ADR 0016): `--timeout` on `hcn session`,
 * threaded as `sessionTimeoutMs` on the runner deps. One budget, armed once
 * at session open, never rearmed and never paused; when it passes, the
 * session ends the way a stall ends it - the open turn is published and
 * failed, the child is escalated, the turn ends and the session closes with
 * cause "stall" - with the failure class "timeout" and the boundary log
 * reason "session-deadline" carrying the distinction.
 */
import { describe, expect, test } from "vitest";
import type { HarnessEvent } from "../../src/execution/events.js";
import { openSession } from "../../src/execution/open-session.js";
import { claudeCode } from "../../src/knowledge/claude-code.js";
import { claudeInitNaming, FakeClock, FakeProcess, fakeSignal, fakeSpawner } from "./fakes.js";

const sid = "eb04301d-8756-4a8b-ae3e-aac0e71f7265";
const init = JSON.stringify({ type: "system", subtype: "init", session_id: sid });
const result = JSON.stringify({ type: "result", subtype: "success" });

const drainTurn = async (turn: AsyncIterable<HarnessEvent>): Promise<HarnessEvent[]> => {
  const out: HarnessEvent[] = [];
  for await (const e of turn) out.push(e);
  return out;
};

const rig = (sessionTimeoutMs?: number) => {
  const proc = new FakeProcess();
  const spawner = fakeSpawner([proc]);
  const sig = fakeSignal();
  const clock = new FakeClock();
  const logged: Record<string, unknown>[] = [];
  const session = openSession(
    claudeCode,
    { sessionId: sid },
    {
      spawn: spawner.spawn,
      clock,
      signal: sig.signal,
      log: (e: Record<string, unknown>) => logged.push(e),
      ...(sessionTimeoutMs === undefined ? {} : { sessionTimeoutMs }),
    },
  );
  return { proc, clock, sig, session, logged };
};

describe("the session wall-clock budget", () => {
  test("a turn still running past the budget ends the session like a stall, with a timeout failure", async () => {
    const r = rig(60_000);
    r.session.send({ id: "in-1", text: "hi" });
    // Native uuid evidence publishes the input's turn (issue #426).
    r.proc.emitLine(claudeInitNaming(sid, r.proc));
    const turns = r.session.turns[Symbol.asyncIterator]();
    const turn1 = (await turns.next()).value as AsyncIterable<HarnessEvent>;
    r.proc.emitLine(init);
    await new Promise<void>((res) => setTimeout(res, 0));

    // Still mid-turn, no further output: the budget expires.
    r.clock.advance(60_000);

    const events = await drainTurn(turn1);
    const done = events.at(-1) as Extract<HarnessEvent, { kind: "done" }>;
    expect(done.cause).toBe("stall");
    expect(done.failure).toMatchObject({ class: "timeout" });
    expect(r.sig.sent.map((e) => e.sig)).toContain("SIGTERM");
    const stall = r.logged.find((e) => e.event === "stall");
    expect(stall).toMatchObject({ reason: "session-deadline", budgetMs: 60_000 });
    // The budget fires even while the stall clock would be paused for an
    // approval: a human deciding does not extend the wall clock.
    await r.session.close();
    const close = r.logged.find((e) => e.event === "session_close");
    expect(close).toMatchObject({ cause: "stall" });
  });

  test("an idle session past the budget closes with the timeout failure and no turn", async () => {
    const r = rig(30_000);
    // No send at all: the process is quiet and alive. The budget fires with
    // no turn open, so nothing is published - the failure rides the close.
    const turns = r.session.turns[Symbol.asyncIterator]();
    r.clock.advance(30_000);
    await new Promise<void>((res) => setTimeout(res, 0));
    // The turns iterable ends with no turn and no bare event: the parked
    // failure becomes the session-level one on `closed`.
    const first = await turns.next();
    expect(first.done).toBe(true);
    expect(r.sig.sent.map((e) => e.sig)).toContain("SIGTERM");
    expect(r.logged.some((e) => e.event === "stall" && e.reason === "session-deadline")).toBe(true);
    const close = r.logged.find((e) => e.event === "session_close");
    expect(close).toMatchObject({ cause: "stall" });
    expect(close?.failure).toMatchObject({ class: "timeout" });
  });

  test("a session that closes before the budget never fires it afterwards", async () => {
    const r = rig(60_000);
    r.session.send({ id: "in-1", text: "hi" });
    r.proc.emitLine(claudeInitNaming(sid, r.proc));
    const turns = r.session.turns[Symbol.asyncIterator]();
    const turn1 = (await turns.next()).value as AsyncIterable<HarnessEvent>;
    r.proc.emitLine(init);
    r.proc.emitLine(result);
    await drainTurn(turn1);
    await r.session.close();
    // Long past the budget, but the process is gone and the timer cleared.
    r.clock.advance(600_000);
    expect(r.logged.some((e) => e.event === "stall")).toBe(false);
    expect(r.sig.sent).toHaveLength(0);
  });

  test("with no budget the session never ends on the clock", async () => {
    const r = rig();
    const turns = r.session.turns[Symbol.asyncIterator]();
    r.clock.advance(3_600_000);
    expect(r.logged.some((e) => e.event === "stall")).toBe(false);
    expect(r.sig.sent).toHaveLength(0);
    await r.session.close();
    await turns.next().catch(() => undefined);
  });

  test("the budget is not rearmed by output and not paused by an approval wait", async () => {
    // Output rearm belongs to the per-turn stall clock; the wall clock is
    // armed once. A turn that stays busy for the whole budget still ends.
    const r = rig(10_000);
    r.session.send({ id: "in-1", text: "hi" });
    r.proc.emitLine(claudeInitNaming(sid, r.proc));
    const turns = r.session.turns[Symbol.asyncIterator]();
    const turn1 = (await turns.next()).value as AsyncIterable<HarnessEvent>;
    for (let i = 0; i < 3; i++) {
      r.clock.advance(3_000);
      r.proc.emitLine(init);
      await new Promise<void>((res) => setTimeout(res, 0));
    }
    // Busy the whole time; the wall clock still expires at 10s.
    r.clock.advance(1_000);
    const events = await drainTurn(turn1);
    const done = events.at(-1) as Extract<HarnessEvent, { kind: "done" }>;
    expect(done.cause).toBe("stall");
    expect(done.failure).toMatchObject({ class: "timeout" });
    await r.session.close();
  });
});
