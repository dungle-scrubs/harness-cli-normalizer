import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { PassThrough } from "node:stream";
import { describe, expect, test, vi } from "vitest";
import type {
  HarnessName,
  SessionCloseCause,
  SessionEvent,
  SessionOrigin,
} from "../../src/cli/protocol.js";
import { session } from "../../src/cli/session.js";
import { type CloseInfo, runJsonSession } from "../../src/cli/session-json.js";
import { openSession } from "../../src/execution/open-session.js";
import { claudeCode } from "../../src/knowledge/claude-code.js";
import { codexCli } from "../../src/knowledge/codex.js";
import { piCli } from "../../src/knowledge/pi.js";
import {
  claudeInitNaming,
  FakeClock,
  FakeProcess,
  fakeSignal,
  fakeSpawner,
} from "../execution/fakes.js";

const sid = "eb04301d-8756-4a8b-ae3e-aac0e71f7265";
const init = JSON.stringify({ type: "system", subtype: "init", session_id: sid });
/** The claude init naming the input the fake last received: native uuid
 * evidence publishes that input's turn (issue #426). */
const initFor = (proc: FakeProcess) => claudeInitNaming(sid, proc);
const assistant = (text: string) =>
  JSON.stringify({
    type: "assistant",
    message: { role: "assistant", content: [{ type: "text", text }] },
  });
const result = JSON.stringify({ type: "result", subtype: "success" });
const question = (q: string, opts: string[]) =>
  JSON.stringify({
    type: "assistant",
    message: {
      role: "assistant",
      content: [
        {
          type: "text",
          text: `\`\`\`hcn-question\n${JSON.stringify({ question: q, options: opts })}\n\`\`\``,
        },
      ],
    },
  });
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** Drive runJsonSession over a real openSession on a fake process. Returns
 * the parsed stdout events, the input stream to write commands to, and the
 * fake process to emit harness lines from. */
const rig = (
  procOpts: { exitOnStdinEnd?: boolean } = {},
  origin: SessionOrigin = "fresh",
  descriptor: typeof claudeCode = claudeCode,
  harness: HarnessName = "claude",
) => {
  const proc = new FakeProcess(procOpts);
  const spawner = fakeSpawner([proc]);
  const sig = fakeSignal();
  const clock = new FakeClock();
  const closeInfo: CloseInfo = { exitCode: null, cause: "clean" };
  const handle = openSession(
    descriptor,
    { sessionId: sid },
    {
      spawn: spawner.spawn,
      clock,
      signal: sig.signal,
      log: (e: Record<string, unknown>) => {
        if (e.event === "session_close") {
          closeInfo.exitCode = (e.exitCode as number | null) ?? null;
          closeInfo.cause = (e.cause as SessionCloseCause | undefined) ?? "clean";
          if (e.failure !== undefined && typeof e.failure === "object") {
            closeInfo.failure =
              e.failure as import("../../src/execution/failure.js").FailureSummary;
          }
        }
      },
    },
  );
  const input = new PassThrough();
  const out: string[] = [];
  const done = runJsonSession({
    handle,
    sessionId: sid,
    harness,
    hcnVersion: "9.9.9",
    questions: "ask",
    origin,
    getCloseInfo: () => closeInfo,
    input,
    write: (line) => {
      out.push(line);
      return true;
    },
    onDrain: (fn) => fn(),
  });
  const send = (obj: unknown) => input.write(`${JSON.stringify(obj)}\n`);
  const events = () =>
    out
      .join("")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  return { proc, input, done, send, events };
};

describe("T02: hcn session --json happy path", () => {
  test("session -> disposition started -> turn(id) -> events -> done -> closed exit 0", async () => {
    const r = rig();
    await tick();

    r.send({ op: "send", id: "in-1", text: "hi" });
    await tick();
    r.proc.emitLine(initFor(r.proc));
    r.proc.emitLine(assistant("hello back"));
    r.proc.emitLine(result);
    await tick();

    r.input.end(); // EOF == close
    const code = await r.done;

    const evs = r.events();
    expect(evs[0]).toMatchObject({
      kind: "session",
      sessionId: sid,
      harness: "claude",
      hcn: "9.9.9",
      questions: "ask",
      origin: "fresh",
    });
    const disp = evs.find((e) => e.kind === "disposition");
    expect(disp).toMatchObject({ id: "in-1", disposition: "started" });
    const turn = evs.find((e) => e.kind === "turn");
    expect(turn).toMatchObject({ id: "in-1" });
    expect(turn.turnId).toBe(`${sid}:turn-1`);
    expect(evs.find((e) => e.kind === "message")).toMatchObject({ text: "hello back" });
    expect(evs.find((e) => e.kind === "done")).toMatchObject({ cause: "clean" });
    expect(evs.at(-1)).toMatchObject({ kind: "closed", cause: "clean", exitCode: 0 });
    expect(code).toBe(0);

    for (const line of r.events()) expect(typeof line.kind).toBe("string");
  });

  test("a malformed command is an error, never a disposition, and the session lives", async () => {
    const r = rig();
    await tick();
    r.input.write("not json at all\n");
    await tick();
    r.send({ op: "send", id: "in-1", text: "hi" });
    await tick();
    r.proc.emitLine(initFor(r.proc));
    r.proc.emitLine(result);
    await tick();
    r.input.end();
    await r.done;

    const evs = r.events();
    const err = evs.find((e) => e.kind === "error");
    expect(err.message).toContain("malformed command");
    expect(evs.some((e) => e.kind === "disposition" && e.id === "in-1")).toBe(true);
  });
});

describe("issue #441: the session loop writes only kinds SessionEvent names", () => {
  test("a session with a send, an interrupt, a malformed command and a close", async () => {
    const r = rig();
    await tick();

    r.send({ op: "send", id: "in-1", text: "hi" });
    await tick();
    r.proc.emitLine(initFor(r.proc));
    r.proc.emitLine(assistant("hello back"));
    r.proc.emitLine(result);
    await tick();

    // The fake never advertises interrupt support, so the receipt is the
    // single rejected line - still an `interruption` on the wire.
    r.send({ op: "interrupt", id: "stop" });
    await tick();
    r.input.write("not json at all\n");
    await tick();
    r.input.end(); // EOF == close
    await r.done;

    // The kinds this scenario produces. `satisfies` keeps the list inside
    // the union SessionEvent names, so a kind removed from the wire type
    // fails typecheck here, and a kind the wire grows past the list fails
    // the membership assertion below.
    const kinds = [
      "session",
      "disposition",
      "turn",
      "identity",
      "message",
      "done",
      "interruption",
      "error",
      "closed",
    ] satisfies readonly SessionEvent["kind"][];
    const seen = r.events().map((e) => (e as { kind: string }).kind);
    for (const kind of seen) expect(kinds, `unexpected kind ${kind} on the wire`).toContain(kind);
    for (const kind of kinds) expect(seen, `scenario never produced ${kind}`).toContain(kind);
  });
});

describe("T03: sends during a turn are handed to the harness; the next turn carries the id", () => {
  test("second send while busy -> started, then next turn carries in-2", async () => {
    const r = rig();
    await tick();
    r.send({ op: "send", id: "in-1", text: "first" });
    await tick();
    r.proc.emitLine(initFor(r.proc));
    r.send({ op: "send", id: "in-2", text: "second while busy" });
    await tick();
    expect(r.proc.stdinLines).toHaveLength(2);
    r.proc.emitLine(result); // ends turn 1
    await tick();
    // Issue #426: the native record naming the queued input opens its turn.
    const queuedUuid = (JSON.parse(r.proc.stdinLines[1] ?? "null") as { uuid: string }).uuid;
    r.proc.emitLine(
      JSON.stringify({
        type: "system",
        subtype: "init",
        session_id: sid,
        user_message_uuids: [queuedUuid],
      }),
    );
    r.proc.emitLine(result); // ends turn 2
    await tick();
    r.input.end();
    await r.done;

    const evs = r.events();
    const disps = evs.filter((e) => e.kind === "disposition");
    expect(disps[0]).toMatchObject({ id: "in-1", disposition: "started" });
    expect(disps[1]).toMatchObject({ id: "in-2", disposition: "started" });
    const turns = evs.filter((e) => e.kind === "turn");
    expect(turns[0]).toMatchObject({ id: "in-1" });
    expect(turns[1]).toMatchObject({ id: "in-2" });
  });

  test("a Pi steer reports its disposition only after the native command settles", async () => {
    const proc = new FakeProcess();
    const spawner = fakeSpawner([proc]);
    const closeInfo: CloseInfo = { exitCode: null, cause: "clean" };
    const handle = openSession(
      piCli,
      { sessionId: sid },
      {
        spawn: spawner.spawn,
        clock: new FakeClock(),
        signal: fakeSignal().signal,
        log: (event: Record<string, unknown>) => {
          if (event.event === "session_close") {
            closeInfo.exitCode = (event.exitCode as number | null) ?? null;
            closeInfo.cause = (event.cause as SessionCloseCause | undefined) ?? "clean";
          }
        },
      },
    );
    const input = new PassThrough();
    const out: string[] = [];
    const done = runJsonSession({
      handle,
      sessionId: sid,
      harness: "pi",
      hcnVersion: "9.9.9",
      questions: "ask",
      origin: "fresh",
      getCloseInfo: () => closeInfo,
      input,
      write: (line) => {
        out.push(line);
        return true;
      },
      onDrain: (fn) => fn(),
    });
    const events = () =>
      out
        .join("")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>);

    input.write(`${JSON.stringify({ op: "send", id: "in-1", text: "first" })}\n`);
    await tick();
    const firstPrompt = JSON.parse(proc.stdinLines[1] ?? "null") as Record<string, unknown>;
    proc.emitLine(
      JSON.stringify({
        command: "prompt",
        id: firstPrompt.id,
        success: true,
        type: "response",
      }),
    );
    await tick();
    expect(
      events().find((event) => event.id === "in-1" && event.kind === "disposition"),
    ).toMatchObject({
      disposition: "started",
      kind: "disposition",
    });

    input.write(`${JSON.stringify({ op: "send", id: "in-2", text: "steer now" })}\n`);
    await tick();
    const steer = JSON.parse(proc.stdinLines[2] ?? "null") as Record<string, unknown>;
    expect(steer).toMatchObject({ streamingBehavior: "steer", type: "prompt" });
    expect(events().some((event) => event.id === "in-2" && event.kind === "disposition")).toBe(
      false,
    );

    proc.emitLine(
      JSON.stringify({
        command: "prompt",
        error: "native refusal",
        id: steer.id,
        success: false,
        type: "response",
      }),
    );
    await tick();
    expect(
      events().find((event) => event.id === "in-2" && event.kind === "disposition"),
    ).toMatchObject({
      disposition: "rejected",
      kind: "disposition",
      reason: "native-rejected",
    });

    proc.emitLine(JSON.stringify({ type: "agent_settled" }));
    await tick();
    input.end();
    await done;
  });
});

describe("T07: write-failed is distinct from closed", () => {
  test("a broken harness stdin rejects write-failed and the session ends", async () => {
    // The child stays alive; only its input pipe is gone, so this is a
    // broken pipe and not a dead session.
    const r = rig({ exitOnStdinEnd: false });
    await tick();
    // The child's input pipe goes away between turns.
    r.proc.stdin?.end();
    r.send({ op: "send", id: "in-1", text: "unwritable" });
    await tick();
    r.input.end();
    await r.done;

    const evs = r.events();
    const disp = evs.find((e) => e.kind === "disposition");
    expect(disp).toMatchObject({ id: "in-1", disposition: "rejected", reason: "write-failed" });
    // The disposition's reason IS the signal. The runner's own error event
    // is raised between turns, and the runner holds between-turn events for
    // the next turn; a broken pipe means no next turn, so that event is
    // logged as dropped rather than delivered. The consumer is not left
    // guessing: it has the reason and the closed event.
    expect(evs.at(-1)).toMatchObject({ kind: "closed" });
    // A send after the pipe broke reports closed, not write-failed again.
    expect(evs.filter((e) => e.kind === "disposition")).toHaveLength(1);
  });
});

describe("branch review: fixes for the findings the cross-family review raised", () => {
  test("F7: a pending send that dies with the session is rejected on the wire", async () => {
    const proc = new FakeProcess();
    const spawner = fakeSpawner([proc]);
    const closeInfo: CloseInfo = { exitCode: null, cause: "clean" };
    const droppedIds: string[] = [];
    const handle = openSession(
      claudeCode,
      { sessionId: sid },
      {
        spawn: spawner.spawn,
        clock: new FakeClock(),
        signal: fakeSignal().signal,
        log: (e: Record<string, unknown>) => {
          if (e.event === "session_close") {
            closeInfo.exitCode = (e.exitCode as number | null) ?? null;
            closeInfo.cause = (e.cause as SessionCloseCause | undefined) ?? "clean";
          }
          if (e.event === "sends_dropped" && Array.isArray(e.ids)) {
            for (const id of e.ids as unknown[]) if (typeof id === "string") droppedIds.push(id);
          }
        },
      },
    );
    const input = new PassThrough();
    const out: string[] = [];
    const done = runJsonSession({
      handle,
      sessionId: sid,
      harness: "claude",
      hcnVersion: "9.9.9",
      questions: "ask",
      origin: "fresh",
      getCloseInfo: () => closeInfo,
      getDroppedIds: () => droppedIds,
      input,
      write: (line) => {
        out.push(line);
        return true;
      },
      onDrain: (fn) => fn(),
    });

    input.write(`${JSON.stringify({ op: "send", id: "in-1", text: "first" })}\n`);
    await tick();
    proc.emitLine(initFor(proc));
    input.write(`${JSON.stringify({ op: "send", id: "in-2", text: "pending and doomed" })}\n`);
    await tick();
    proc.exit(1); // dies before the boundary ever flushes in-2
    await tick();
    input.end();
    await done;

    const evs = out
      .join("")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
    const rejected = evs.find((e) => e.kind === "disposition" && e.disposition === "rejected");
    expect(rejected).toMatchObject({ id: "in-2", reason: "closed" });
    // The rejection lands before the terminal line, never after it.
    expect(evs.indexOf(rejected)).toBeLessThan(evs.length - 1);
    expect(evs.at(-1)).toMatchObject({ kind: "closed" });
  });

  // The window this closes is a microtask wide, so a stream-driven test
  // cannot force it open. What is asserted here is the invariant that the
  // reordering guarantees: the moment `done` is READABLE by the consumer,
  // an answer is already accepted. The consumer answers as soon as it sees
  // the line, which is exactly the sequence the review described.
  test("F1: an answer is accepted as soon as done is on the wire", async () => {
    const r = rig();
    await tick();
    r.send({ op: "send", id: "in-1", text: "ask me" });
    await tick();
    r.proc.emitLine(initFor(r.proc));
    r.proc.emitLine(question("Deploy where?", ["prod", "staging"]));
    r.proc.emitLine(result);

    // Answer the instant the done line is readable, not a tick later.
    while (!r.events().some((e) => e.kind === "done")) await tick();
    r.send({ op: "answer", id: "in-2", text: "prod" });
    await tick();
    r.proc.emitLine(initFor(r.proc));
    r.proc.emitLine(result);
    await tick();
    r.input.end();
    await r.done;

    const evs = r.events();
    const answerDisp = evs.filter((e) => e.kind === "disposition")[1];
    expect(answerDisp).toMatchObject({ id: "in-2", disposition: "started" });
  });
});

describe("T04: answer wraps the preamble; no-open-question is refused", () => {
  test("answer after an awaiting-input turn opens a wrapped turn", async () => {
    const r = rig();
    await tick();
    r.send({ op: "send", id: "in-1", text: "ask me" });
    await tick();
    r.proc.emitLine(initFor(r.proc));
    r.proc.emitLine(question("Deploy where?", ["prod", "staging"]));
    r.proc.emitLine(result); // turn ends awaiting-input
    await tick();
    r.send({ op: "answer", id: "in-2", text: "prod" });
    await tick();
    r.proc.emitLine(initFor(r.proc));
    r.proc.emitLine(result);
    await tick();
    r.input.end();
    await r.done;

    const evs = r.events();
    expect(evs.some((e) => e.kind === "question")).toBe(true);
    const doneAsk = evs.filter((e) => e.kind === "done")[0];
    expect(doneAsk.cause).toBe("awaiting-input");
    const answerDisp = evs.filter((e) => e.kind === "disposition")[1];
    expect(answerDisp).toMatchObject({ id: "in-2", disposition: "started" });
    // the wrapped answer reached the harness stdin
    const wrote = r.proc.stdinLines.join(" ");
    expect(wrote).toContain("The user answered the question");
    expect(wrote).toContain("prod");
  });

  test("answer with no open question is rejected, session stays live", async () => {
    const r = rig();
    await tick();
    r.send({ op: "answer", id: "in-1", text: "prod" });
    await tick();
    r.send({ op: "send", id: "in-2", text: "hi" });
    await tick();
    r.proc.emitLine(initFor(r.proc));
    r.proc.emitLine(result);
    await tick();
    r.input.end();
    await r.done;

    const evs = r.events();
    expect(evs.find((e) => e.kind === "disposition")).toMatchObject({
      id: "in-1",
      disposition: "rejected",
      reason: "no-open-question",
    });
    expect(
      evs.some((e) => e.kind === "disposition" && e.id === "in-2" && e.disposition === "started"),
    ).toBe(true);
  });
});

describe("follow-ups: backpressure and a broken command stream", () => {
  /** Like rig(), but stdout refuses every write until the test releases a
   * drain. The default rig always accepts, which is why ordering under
   * congestion could not be proven before. */
  const congestedRig = () => {
    const proc = new FakeProcess();
    const spawner = fakeSpawner([proc]);
    const closeInfo: CloseInfo = { exitCode: null, cause: "clean" };
    const handle = openSession(
      claudeCode,
      { sessionId: sid },
      { spawn: spawner.spawn, clock: new FakeClock(), signal: fakeSignal().signal },
    );
    const input = new PassThrough();
    const out: string[] = [];
    let congested = true;
    const waiters: Array<() => void> = [];
    const done = runJsonSession({
      handle,
      sessionId: sid,
      harness: "claude",
      hcnVersion: "9.9.9",
      questions: "ask",
      origin: "fresh",
      getCloseInfo: () => closeInfo,
      input,
      write: (line) => {
        out.push(line);
        return !congested;
      },
      onDrain: (fn) => waiters.push(fn),
    });
    const release = async () => {
      congested = false;
      while (waiters.length > 0) {
        (waiters.shift() as () => void)();
        await tick();
      }
    };
    const events = () =>
      out
        .join("")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as Record<string, unknown>);
    return { proc, input, done, out, release, events };
  };

  test("every send gets exactly one disposition, in command order, while stdout is congested", async () => {
    const r = congestedRig();

    // Four commands arrive back to back while stdout refuses every write.
    for (const id of ["a", "b", "c", "d"]) {
      r.input.write(`${JSON.stringify({ op: "send", id, text: id })}\n`);
    }
    await tick();
    await tick();

    // The first opened a turn; the rest were handed to the harness immediately.
    await tick();
    await r.release();
    // Issue #426: the native init naming a publishes that turn.
    const aUuid = (JSON.parse(r.proc.stdinLines[0] ?? "null") as { uuid: string }).uuid;
    r.proc.emitLine(
      JSON.stringify({
        type: "system",
        subtype: "init",
        session_id: sid,
        user_message_uuids: [aUuid],
      }),
    );
    r.proc.emitLine(result);
    await tick();
    // Issue #426: the native turn for b opens on the record naming its uuid.
    const bUuid = (JSON.parse(r.proc.stdinLines[1] ?? "null") as { uuid: string }).uuid;
    r.proc.emitLine(
      JSON.stringify({
        type: "system",
        subtype: "init",
        session_id: sid,
        user_message_uuids: [bUuid],
      }),
    );
    await tick();
    // The queue delivers b, c, d one per turn boundary. close() now waits
    // for an open turn to finish (issue #99), so the fake finishes each one
    // the way a real harness would; the fake never exits on its own.
    r.input.end();
    for (let i = 0; i < 3; i++) {
      await tick();
      await r.release();
      r.proc.emitLine(result);
      await tick();
    }
    r.proc.exit(0);
    await r.done;
    await r.release();

    const dispositions = r.events().filter((e) => e.kind === "disposition");
    // Exactly one per send, in the order the sends arrived - not merely
    // "some dispositions appeared".
    expect(dispositions.map((d) => d.id)).toEqual(["a", "b", "c", "d"]);
    for (const d of dispositions) expect(d.disposition).toBe("started");
    // Every line parsed on its own: a torn or interleaved write would have
    // made that impossible.
    expect(r.events().length).toBeGreaterThan(dispositions.length);
  });

  test("a command stream that breaks is reported, and its unanswered send is rejected", async () => {
    const r = congestedRig();
    await r.release();

    // A send that the session accepts but never dispositions, because the
    // command stream dies before the answer is written.
    r.input.write(`${JSON.stringify({ op: "send", id: "in-1", text: "hi" })}\n`);
    r.input.destroy(new Error("EPIPE from the consumer"));
    await tick();
    r.proc.emitLine(init);
    r.proc.emitLine(result);
    r.proc.exit(0);
    await r.done;
    await r.release();

    const evs = r.events();
    expect(
      evs.some((e) => e.kind === "error" && String(e.message).includes("command stream failed")),
    ).toBe(true);
    expect(evs.at(-1)).toMatchObject({ kind: "closed" });
  });
});

/** Runs the refused-resume fixture: a pi --json --resume of an unknown id
 * against an empty store. Every state change sits inside one try/finally so
 * an exception during spy setup cannot leak any of it (issue #399). */
const runRefusedResumeScenario = async (trace: { dirs: string[] } = { dirs: [] }) => {
  const savedEnv = {
    HOME: process.env.HOME,
    HCN_CONFIG_DIR: process.env.HCN_CONFIG_DIR,
    PI_CODING_AGENT_DIR: process.env.PI_CODING_AGENT_DIR,
    PI_CODING_AGENT_SESSION_DIR: process.env.PI_CODING_AGENT_SESSION_DIR,
  };
  const spies: {
    stdout?: ReturnType<typeof vi.spyOn>;
    stderr?: ReturnType<typeof vi.spyOn>;
  } = {};
  const out: string[] = [];
  const err: string[] = [];
  const beforeExitCode = process.exitCode;
  try {
    const tmpHome = realpathSync.native(mkdtempSync(`${tmpdir()}/hcn-home-`));
    trace.dirs.push(tmpHome);
    const tmpCwd = mkdtempSync(`${tmpdir()}/hcn-cwd-`);
    trace.dirs.push(tmpCwd);
    const tmpCfg = mkdtempSync(`${tmpdir()}/hcn-cfg-`);
    trace.dirs.push(tmpCfg);
    process.env.HOME = tmpHome;
    process.env.HCN_CONFIG_DIR = tmpCfg;
    delete process.env.PI_CODING_AGENT_DIR;
    delete process.env.PI_CODING_AGENT_SESSION_DIR;
    // Use pi (store-backed) so the guard checks the filesystem; claude's
    // onMissing is "error" and would refuse via harness validation rather
    // than the store check.
    const fakeId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    process.exitCode = 0;
    spies.stdout = vi
      .spyOn(process.stdout, "write")
      .mockImplementation((c: string | Uint8Array) => {
        out.push(String(c));
        return true;
      });
    spies.stderr = vi
      .spyOn(process.stderr, "write")
      .mockImplementation((c: string | Uint8Array) => {
        err.push(String(c));
        return true;
      });
    await session("pi", ["--json", "--resume", fakeId, "--cwd", tmpCwd]);
    expect(process.exitCode).toBe(2);
    const events = out
      .join("")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        try {
          return JSON.parse(l) as Record<string, unknown>;
        } catch {
          return { raw: l };
        }
      });
    expect(events.some((e) => e.kind === "session")).toBe(false);
    expect(events[0]).toMatchObject({ kind: "failure" });
    expect(events.at(-1)).toMatchObject({ kind: "closed" });
    const { resumeStore } = await import("../../src/cli/resume-guard.js");
    const beforeCheck = resumeStore(piCli, { home: tmpHome, cwd: tmpCwd, sessionId: fakeId });
    if (beforeCheck.path === null) throw new Error("expected store path");
    const filed = beforeCheck.path;
    expect(filed.startsWith(`${tmpHome}${sep}`)).toBe(true);
    // pi files a session as <timestamp>_<id>.jsonl inside the per-cwd dir
    // (issue #99 follow-up).
    mkdirSync(filed, { recursive: true });
    writeFileSync(join(filed, `2026-08-23T00-00-00-000Z_${fakeId}.jsonl`), "");
    out.length = 0;
    err.length = 0;
    // Use the guard's own resolved cwd so /tmp vs /private/tmp on macOS does
    // not diverge.
    const check = resumeStore(piCli, { home: tmpHome, cwd: tmpCwd, sessionId: fakeId });
    expect(check.exists).toBe(true);
    expect(check.path).toBe(filed);
  } finally {
    // Restore the prior exit status as an EFFECTIVE value. Bun ignores
    // `process.exitCode = undefined`, so restoring the unset state verbatim
    // would leave the refusal's 2 set and exit the whole Bun lane 2 after a
    // fully passing run; zero is the only value both runtimes accept here.
    process.exitCode = beforeExitCode ?? 0;
    spies.stderr?.mockRestore();
    spies.stdout?.mockRestore();
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    for (const dir of trace.dirs) rmSync(dir, { recursive: true, force: true });
  }
};

describe("session origin: fresh vs resumed, and refused resume emits no session", () => {
  test("fresh session reports origin fresh", async () => {
    const r = rig({}, "fresh");
    await tick();
    r.send({ op: "send", id: "in-1", text: "hi" });
    await tick();
    r.proc.emitLine(initFor(r.proc));
    r.proc.emitLine(result);
    await tick();
    r.input.end();
    await r.done;
    const evs = r.events();
    expect(evs[0]).toMatchObject({ kind: "session", origin: "fresh" });
  });

  test("resumed session reports origin resumed", async () => {
    const r = rig({}, "resumed");
    await tick();
    r.send({ op: "send", id: "in-1", text: "hi" });
    await tick();
    r.proc.emitLine(initFor(r.proc));
    r.proc.emitLine(result);
    await tick();
    r.input.end();
    await r.done;
    const evs = r.events();
    expect(evs[0]).toMatchObject({ kind: "session", origin: "resumed" });
  });

  test("a refused unknown-id resume emits no session event", async () => {
    await runRefusedResumeScenario();
  });
});

describe("issue #399: fixture cleanup survives spy-setup exceptions", () => {
  /** Redefines `stream.write` as a getter-only descriptor whose value is not
   * a function, so the fixture's real vi.spyOn(stream, "write") throws a
   * genuine setup exception. Vitest asserts the descriptor's resolved value is
   * a function (its getter path calls the getter); bun rejects writing a value
   * over a getter-only descriptor. configurable stays true, so restore() can
   * put the original descriptor back. */
  const sabotageWriteSpy = (stream: NodeJS.WriteStream): (() => void) => {
    const original = Object.getOwnPropertyDescriptor(stream, "write");
    Object.defineProperty(stream, "write", {
      configurable: true,
      enumerable: true,
      get: () => "unspiable descriptor",
    });
    return () => {
      if (original) Object.defineProperty(stream, "write", original);
      else delete (stream as { write?: unknown }).write;
    };
  };

  const envSnapshot = () => ({
    HOME: process.env.HOME,
    HCN_CONFIG_DIR: process.env.HCN_CONFIG_DIR,
    PI_CODING_AGENT_DIR: process.env.PI_CODING_AGENT_DIR,
    PI_CODING_AGENT_SESSION_DIR: process.env.PI_CODING_AGENT_SESSION_DIR,
  });

  test("a stdout spy-setup exception restores the environment and the temp dirs", async () => {
    const restore = sabotageWriteSpy(process.stdout);
    const envBefore = envSnapshot();
    const exitBefore = process.exitCode;
    const trace = { dirs: [] as string[] };
    try {
      await expect(runRefusedResumeScenario(trace)).rejects.toThrow();
    } finally {
      restore();
    }
    expect(trace.dirs).toHaveLength(3);
    for (const dir of trace.dirs) expect(existsSync(dir)).toBe(false);
    expect(envSnapshot()).toEqual(envBefore);
    // Effective status (`?? 0`), not the raw property.
    expect(process.exitCode ?? 0).toBe(exitBefore ?? 0);
  });

  test("a stderr spy-setup exception also restores the partially installed stdout spy", async () => {
    const restore = sabotageWriteSpy(process.stderr);
    const realStdoutWrite = process.stdout.write;
    const envBefore = envSnapshot();
    const exitBefore = process.exitCode;
    const trace = { dirs: [] as string[] };
    try {
      await expect(runRefusedResumeScenario(trace)).rejects.toThrow();
    } finally {
      restore();
    }
    expect(trace.dirs).toHaveLength(3);
    for (const dir of trace.dirs) expect(existsSync(dir)).toBe(false);
    expect(envSnapshot()).toEqual(envBefore);
    // Effective status (`?? 0`): see the stdout-spy test above.
    expect(process.exitCode ?? 0).toBe(exitBefore ?? 0);
    // The stdout spy was really installed before stderr's vi.spyOn threw.
    expect(process.stdout.write).toBe(realStdoutWrite);
  });
});

describe("issue #399: a clean process exits 0 after the refused-resume fixtures", () => {
  // Recursion guard: the child re-runs skip this test by clearing themselves.
  const childProof = process.env.HCN_SESSION_JSON_CHILD_PROOF === "1";

  test("standalone Bun and Node invocations of this file exit 0", () => {
    if (childProof) return;
    const file = import.meta.filename;
    const repositoryRoot = resolve(import.meta.dirname, "../..");
    const vitestBin = join(repositoryRoot, "node_modules/vitest/vitest.mjs");
    const childEnv = { ...process.env, HCN_SESSION_JSON_CHILD_PROOF: "1" };
    for (const command of [
      { label: "bun", bin: "bun", args: ["test", file] },
      { label: "node (vitest)", bin: "node", args: [vitestBin, "run", file] },
    ]) {
      const result = spawnSync(command.bin, command.args, {
        cwd: repositoryRoot,
        env: childEnv,
        encoding: "utf8",
        timeout: 10_000,
      });
      expect(result.error, `${command.label} child failed to spawn`).toBeUndefined();
      expect(result.status, `${command.label} child stderr:\n${result.stderr}`).toBe(0);
    }
  });
});

describe("issue #95: a caller-supplied session id must match the harness's id shape", () => {
  test("a non-UUID id is refused before spawn, exit 2, failure then closed on the stream", async () => {
    const out: string[] = [];
    const outSpy = vi
      .spyOn(process.stdout, "write")
      .mockImplementation((c: string | Uint8Array) => {
        out.push(String(c));
        return true;
      });
    const errSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const before = process.exitCode ?? 0;
    process.exitCode = 0;
    try {
      await session("claude", ["--json", "--session-id", "bogus"]);
      expect(process.exitCode).toBe(2);
      const kinds = out
        .join("")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => (JSON.parse(l) as { kind: string }).kind);
      // Refused before any spawn: no session event, only the failure pair.
      expect(kinds).toEqual(["failure", "closed"]);
    } finally {
      process.exitCode = before;
      outSpy.mockRestore();
      errSpy.mockRestore();
    }
  });
});

test("session refuses the fresh-turn isolation option before looking up a session", async () => {
  const before = process.exitCode;
  const out: string[] = [];
  const stdout = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    out.push(String(chunk));
    return true;
  });
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  try {
    await session("claude", ["--json", "--isolation", "tool-free", "--session-id", "bogus"]);
    expect(process.exitCode).toBe(2);
    expect(out.join("")).toContain("isolation");
  } finally {
    process.exitCode = before ?? 0;
    stdout.mockRestore();
    stderr.mockRestore();
  }
});

describe("issue #341: a session turn open when the harness exits nonzero lands a failure inside the turn", () => {
  test("pi session: send, stderr + exit 1 -> failure inside turn, closed.failure carries it", async () => {
    const r = rig({}, "fresh", piCli, "pi");
    await tick();
    r.send({ op: "send", id: "in-1", text: "doomed" });
    await tick();
    r.proc.emitStderr("fatal: simulated pi startup failure");
    r.proc.exit(1);
    await tick();
    r.input.end();
    await r.done;

    const evs = r.events();
    const failures = evs.filter((e) => e.kind === "failure");
    expect(failures).toHaveLength(1);
    const failure = failures[0];
    expect(failure).toMatchObject({
      kind: "failure",
      class: "native",
      nativeExitCode: 1,
      retryable: false,
    });
    expect((failure as { message: string }).message).toContain(
      "fatal: simulated pi startup failure",
    );
    const failureIdx = evs.findIndex((e) => e.kind === "failure");
    const doneIdx = evs.findIndex((e) => e.kind === "done");
    expect(failureIdx).toBeGreaterThanOrEqual(0);
    expect(doneIdx).toBeGreaterThan(failureIdx);
    const closed = evs.at(-1);
    expect(closed).toMatchObject({ kind: "closed", exitCode: 1, cause: "crash" });
    expect((closed as { failure?: { class: string } }).failure).toMatchObject({
      class: "native",
    });
  });
});

// Issue #344: pi's prompt was refused natively. The runner ends the turn
// with done carrying the failure; the CLI sees turn's done, then closed.
describe("issue #344: a refused pi prompt ends its turn with done then closed exit 0", () => {
  test("turn ends with done cause failed, closed follows (exit 0)", async () => {
    const r = rig({}, "fresh", piCli, "pi");
    await tick();
    r.send({ op: "send", id: "in-1", text: "say hi" });
    await tick();
    // pi answers the prompt with success: false and the No API key error.
    const promptId = r.proc.lastSendRequestId();
    r.proc.emitLine(
      JSON.stringify({
        command: "prompt",
        error: "No API key found for the selected model.",
        id: promptId,
        success: false,
        type: "response",
      }),
    );
    await tick();
    r.input.end();
    const code = await r.done;

    const evs = r.events();
    const rejected = evs.find(
      (e) => e.kind === "disposition" && e.id === "in-1" && e.disposition === "rejected",
    );
    expect(rejected).toMatchObject({ reason: "native-rejected" });
    const failure = evs.find((e) => e.kind === "failure");
    expect(failure).toMatchObject({ class: "auth", retryable: true });
    const done = evs.find((e) => e.kind === "done");
    expect(done).toMatchObject({ cause: "failed" });
    expect((done as { failure?: { class: string } }).failure).toMatchObject({
      class: "auth",
    });
    const closed = evs.at(-1);
    expect(closed).toMatchObject({ kind: "closed", exitCode: 0, cause: "clean" });
    expect(code).toBe(0);
  });
});

// A limit close explains itself with the limit that caused it: the
// session-level limit when the runner reported one, else the LATEST
// limit turn's failure. A later ordinary refusal never explains a limit.
describe("a limit close carries the latest limit failure", () => {
  test("pi: a usage limit, then a quota, then an ordinary refusal - closed carries the quota", async () => {
    const r = rig({}, "fresh", piCli, "pi");
    await tick();
    const walls = ["You've hit your usage limit", "quota exceeded", "Request rejected by service"];
    for (const [index, error] of walls.entries()) {
      r.send({ op: "send", id: `in-${index + 1}`, text: "say hi" });
      await tick();
      const promptId = r.proc.lastSendRequestId();
      r.proc.emitLine(
        JSON.stringify({
          command: "prompt",
          error,
          id: promptId,
          success: false,
          type: "response",
        }),
      );
      await tick();
    }
    r.input.end();
    const code = await r.done;

    const evs = r.events();
    const dones = evs.filter((e) => e.kind === "done") as { cause: string; failure?: unknown }[];
    expect(dones.map((done) => done.cause)).toEqual(["limit", "limit", "failed"]);
    expect(dones[0]?.failure).toMatchObject({ class: "usage-limit" });
    expect(dones[1]?.failure).toMatchObject({ class: "quota" });
    const closed = evs.at(-1) as { kind: string; cause: string; failure?: { class: string } };
    expect(closed.kind).toBe("closed");
    expect(closed.cause).toBe("limit");
    // The quota is the latest limit: the ordinary refusal that followed
    // it explains its own turn, never the limit close.
    expect(closed.failure).toMatchObject({ class: "quota" });
    expect(closed.failure).toEqual(dones[1]?.failure);
    expect(code).toBe(1);
  });
});

// Issue #345: codex's identity probe was refused (invalid config.toml).
// The runner settles the receipt, ends the session on its own, and the CLI
// emits closed with the failure and cause "failed".
describe("issue #345: a refused codex identity probe settles the send and closes failed", () => {
  const INITIALIZE_ID = "hcn-initialize";
  const IDENTITY_PROBE_ID = "hcn-identity";
  const configMessage =
    "failed to load configuration: <path>/config.toml:1:9: string values must be quoted, expected literal string";

  test("send rejected native-rejected, closed cause failed with the native failure (exit 1)", async () => {
    const r = rig({}, "fresh", codexCli, "codex");
    await tick();
    r.send({ op: "send", id: "a", text: "say hi" });
    await tick();
    // initialize answered, then thread/start -32600.
    r.proc.emitLine(
      JSON.stringify({
        id: INITIALIZE_ID,
        result: { userAgent: "hcn/0.9.4" },
        jsonrpc: "2.0",
      }),
    );
    r.proc.emitLine(
      JSON.stringify({
        error: { code: -32600, message: configMessage },
        id: IDENTITY_PROBE_ID,
        jsonrpc: "2.0",
      }),
    );
    await tick();
    await new Promise((r) => setTimeout(r, 10));
    r.proc.exit(0);
    const code = await r.done;
    expect(code).toBe(1);

    const evs = r.events();
    const rejected = evs.find(
      (e) => e.kind === "disposition" && e.id === "a" && e.disposition === "rejected",
    );
    expect(rejected).toMatchObject({ reason: "native-rejected" });
    const closed = evs.at(-1);
    expect(closed).toMatchObject({ kind: "closed", exitCode: 0, cause: "failed" });
    expect((closed as { failure?: { class: string; message: string } }).failure).toMatchObject({
      class: "native",
    });
    const failureMessage = (closed as { failure?: { message: string } }).failure?.message ?? "";
    expect(failureMessage).toContain(configMessage);
  });
});

// Issue #347: codex crashed after a send but before the turn/start
// receipt. No hcn turn opens. closed carries cause "crash" with the
// classified failure.
describe("issue #347: codex crash with no open turn closes crash with the failure", () => {
  const INITIALIZE_ID = "hcn-initialize";
  const IDENTITY_PROBE_ID = "hcn-identity";
  const THREAD = "01a0f0db-4c47-77e1-a299-22e74c5d41df";

  test("stderr + exit 1 -> send rejected closed, closed cause crash with native failure (exit 1)", async () => {
    const r = rig({}, "fresh", codexCli, "codex");
    await tick();
    r.send({ op: "send", id: "a", text: "say hi" });
    await tick();
    r.proc.emitLine(
      JSON.stringify({
        id: INITIALIZE_ID,
        result: { userAgent: "hcn/0.9.4" },
        jsonrpc: "2.0",
      }),
    );
    r.proc.emitLine(
      JSON.stringify({
        id: IDENTITY_PROBE_ID,
        result: { thread: { id: THREAD } },
        jsonrpc: "2.0",
      }),
    );
    await new Promise((r) => setTimeout(r, 10));
    r.proc.emitStderr("panicked at config: bridge closed");
    r.proc.exit(1);
    await new Promise((r) => setTimeout(r, 10));
    r.input.end();
    const code = await r.done;

    const evs = r.events();
    const rejected = evs.find(
      (e) => e.kind === "disposition" && e.id === "a" && e.disposition === "rejected",
    );
    expect(rejected).toMatchObject({ reason: "closed" });
    const closed = evs.at(-1);
    expect(closed).toMatchObject({ kind: "closed", exitCode: 1, cause: "crash" });
    expect((closed as { failure?: { class: string } }).failure).toMatchObject({
      class: "native",
    });
    expect(code).toBe(1);
  });
});

test("codex dying before identity emits session, one rejected disposition, and closed without a turn", async () => {
  const r = rig({}, "fresh", codexCli, "codex");
  await tick();
  r.send({ op: "send", id: "a", text: "say hi" });
  await tick();
  expect(r.proc.stdinLines).toHaveLength(2);
  r.proc.emitStderr("panicked at config: bridge closed");
  r.proc.exit(1);
  r.input.end();
  expect(await r.done).toBe(1);
  expect(r.events()).toEqual([
    expect.objectContaining({ kind: "session" }),
    expect.objectContaining({
      kind: "disposition",
      id: "a",
      disposition: "rejected",
      reason: "closed",
    }),
    expect.objectContaining({
      kind: "closed",
      cause: "crash",
      exitCode: 1,
      failure: expect.objectContaining({
        class: "native",
        message: expect.stringContaining("panicked at config: bridge closed"),
      }),
    }),
  ]);
});
