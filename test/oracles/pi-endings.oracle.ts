/**
 * This oracle checks Pi's done events and the final closed event and exit
 * status of hcn session pi --json. It covers openSession and runJsonSession
 * when Pi answers each prompt in order and exits zero on EOF.
 *
 *   hcn session pi --json
 *   {"op":"send","id":"a","text":"one"} // → done limit when Pi reports a quota
 *   {"op":"send","id":"b","text":"two"} // → done failed on an ordinary refusal
 *   EOF // → closed limit, failure.class quota, hcn exits 1
 *
 * The second refusal explains its own turn. Only the quota explains why the
 * session closed with a limit. A later rate limit would replace that quota.
 *
 * For every completed prompt, emit one done in order with cause clean for
 * success, failed for an ordinary refusal and limit for a limit refusal.
 * For every sequence, close exactly once after the turns. Any limit persists
 * through EOF (closed limit, exit 1), otherwise close cleanly and exit 0.
 * Both rules follow docs/reference.md, Machine session, closed.cause.
 * Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-12: for every
 * limit close, carry the latest limit turn's failure, even when a subsequent
 * refusal supplied a different failure.
 *
 * The model needs only the ordered outcomes and the last limit position.
 * The driver sends the next command on done. It reads the complete failure
 * at that position to check preservation without predicting message prose.
 * We enumerate up to three turns, enough for two limits and a later refusal.
 * Concurrent sends, interrupts, stalls, and nonzero native exits have other
 * completion rules. This oracle uses a synthetic Pi peer and no model.
 */
import { PassThrough } from "node:stream";
import { differs, type Observation, oracleProperty, pass, violation } from "@tanstack/oracles";
import type { SessionEvent } from "../../src/cli/protocol.js";
import { type CloseInfo, runJsonSession } from "../../src/cli/session-json.js";
import { openSession } from "../../src/execution/open-session.js";
import { piCli } from "../../src/knowledge/pi.js";
import { FakeClock, FakeProcess, fakeSignal, fakeSpawner } from "../execution/fakes.js";

const sessionId = "11111111-1111-4111-8111-111111111111";
const outcomes = ["success", "refusal", "usage-limit", "rate-limit", "quota"] as const;
type Outcome = (typeof outcomes)[number];
type Sequence = readonly Outcome[];
const limit = (o: Outcome) => o !== "success" && o !== "refusal";
const title = (s: Sequence) => s.join(" then ") || "empty";

// Every prefix can end at EOF. Two limits with different classes distinguish
// first from latest, and a refusal after either distinguishes latest from last.
const sequences: Sequence[] = [[]];
for (let size = 1; size <= 3; size++) {
  const prior = sequences.filter((s) => s.length === size - 1);
  sequences.push(...prior.flatMap((s) => outcomes.map((o) => [...s, o])));
}
const histories = {
  enumerated: sequences,
  states: [...outcomes, "empty", "multiple limits", "refusal after limit"],
};
function reached(s: Sequence) {
  const states: string[] = s.length ? [...s] : ["empty"];
  if (s.filter(limit).length > 1) states.push("multiple limits");
  if (s.some(limit) && s.lastIndexOf("refusal") > s.findLastIndex(limit))
    states.push("refusal after limit");
  return states;
}

// Only process I/O is synthetic. Reply to the exact RPC id hcn writes and
// let the session runner decode the native records and classify each error.
const errors = {
  refusal: "Request rejected by service",
  "usage-limit": "You've hit your usage limit",
  "rate-limit": "Too Many Requests",
  quota: "quota exceeded",
};
function peer(sequence: Sequence) {
  const proc = new FakeProcess();
  const pipe = proc.stdin;
  if (!pipe) throw new TypeError("Pi requires piped stdin");
  const write = pipe.write.bind(pipe);
  let index = 0;
  pipe.write = (line) => {
    write(line);
    const { id, type } = JSON.parse(line);
    const respond = (payload: object) => proc.emitLine(JSON.stringify(payload));
    const receipt = { id, command: type, type: "response", success: true };
    if (type === "get_state") {
      respond({ ...receipt, data: { sessionId } });
    } else if (type === "prompt") {
      const outcome = sequence[index++];
      if (!outcome) throw new RangeError("unexpected Pi prompt");
      if (outcome === "success") {
        respond({ ...receipt, data: { disposition: "started" } });
        respond({
          type: "message_end",
          message: { role: "assistant", content: [{ type: "text", text: "ok" }] },
        });
        respond({ type: "agent_settled" });
      } else {
        respond({ ...receipt, success: false, error: `${errors[outcome]} (turn ${index})` });
      }
    }
  };
  return proc;
}

type Done = Extract<SessionEvent, { kind: "done" }>;
type Closed = Extract<SessionEvent, { kind: "closed" }>;
type Result = { done: Done[]; closed: Closed[]; status: number; last: string | undefined };
const resultOf = (trace: readonly Observation[]) => trace[0]?.value as Result;
async function driver(s: Sequence, observe: (checkpoint: string, value: unknown) => void) {
  const proc = peer(s);
  const input = new PassThrough();
  const events: SessionEvent[] = [];
  const close: CloseInfo = { cause: "clean", exitCode: null };
  const handle = openSession(
    piCli,
    { sessionId, questions: "none" },
    {
      spawn: fakeSpawner([proc]).spawn,
      clock: new FakeClock(),
      signal: fakeSignal().signal,
      log(event) {
        if (event.event === "session_close") {
          close.cause = event.cause as CloseInfo["cause"];
          close.exitCode = event.exitCode as number | null;
          close.failure = event.failure as CloseInfo["failure"];
        }
      },
    },
  );
  let sent = 0;
  try {
    const status = await runJsonSession({
      handle,
      sessionId,
      harness: "pi",
      origin: "fresh",
      questions: "none",
      hcnVersion: "test",
      getCloseInfo: () => close,
      input,
      write(line) {
        const event: SessionEvent = JSON.parse(line);
        events.push(event);
        if (event.kind === "session" || event.kind === "done") {
          if (sent === s.length) input.end();
          else input.write(`${JSON.stringify({ op: "send", id: String(++sent), text: "x" })}\n`);
        }
        return true;
      },
    });
    observe("EOF", {
      done: events.filter((e) => e.kind === "done"),
      closed: events.filter((e) => e.kind === "closed"),
      last: events.at(-1)?.kind,
      status,
    } satisfies Result);
  } finally {
    input.destroy();
    if (!proc.hasExited) proc.exit(0);
    await handle.close();
  }
}

const authority =
  "docs/reference.md, Machine session, closed.cause and test/execution/open-session.test.ts, Pi refused opener";
const limits = "Zero to three sequential Pi prompts, clean native EOF, no stalls or interruptions.";

// Compare the ordered list, including its length. A clean turn must not
// inherit an earlier failure and an ordinary refusal is local to its turn.
oracleProperty({
  id: "pi-turn-endings",
  owns: ["src/execution/open-session.ts#openSession", "src/cli/session-json.ts#runJsonSession"],
  law: {
    statement:
      "For every Pi prompt emit one done in order, clean on success, failed on ordinary refusal, limit on a limit refusal.",
    authority,
    limits,
  },
  histories,
  label: title,
  reached,
  driver,
  model: (s: Sequence) =>
    s.map((outcome) => (limit(outcome) ? "limit" : outcome === "success" ? "clean" : "failed")),
  check: (_, trace, expected) =>
    differs(
      "done",
      "turn outcome",
      resultOf(trace).done.map((event) => event.cause),
      expected,
    ) ?? pass,
  calibrations: [
    {
      name: "lost done",
      law: "turn outcome",
      history: { enumerated: "success" },
      corrupt: (trace) => [{ checkpoint: "EOF", value: { ...resultOf(trace), done: [] } }],
    },
  ],
});

// Native exit zero stays visible even if the CLI must signal a limit.
oracleProperty({
  id: "pi-session-exit",
  owns: ["src/execution/open-session.ts#openSession", "src/cli/session-json.ts#runJsonSession"],
  law: {
    statement:
      "For every Pi sequence close once, last. Any limit means closed limit and exit 1, otherwise closed clean and exit 0.",
    authority,
    limits,
  },
  histories,
  label: title,
  reached,
  driver,
  model: (s: Sequence) =>
    s.some(limit) ? ["closed", 1, ["limit", 0]] : ["closed", 0, ["clean", 0]],
  check: (_, trace, expected) => {
    const { last, status, closed } = resultOf(trace);
    return (
      differs(
        "EOF",
        "session exit",
        [last, status, ...closed.map((e) => [e.cause, e.exitCode])],
        expected,
      ) ?? pass
    );
  },
  calibrations: [
    {
      name: "limit lost after recovery",
      law: "session exit",
      history: { enumerated: "quota then success" },
      corrupt: (trace) => [{ checkpoint: "EOF", value: { ...resultOf(trace), status: 0 } }],
    },
  ],
});

// The input decides which turn explains closed. Compare its entire summary,
// including details that distinguish two refusals of the same class.
oracleProperty({
  id: "pi-limit-detail",
  owns: ["src/cli/session-json.ts#runJsonSession"],
  law: {
    statement:
      "For every Pi limit close, preserve the latest limit turn's failure summary on closed.",
    authority:
      "Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-12: retain the latest limit even after an ordinary refusal.",
    limits,
  },
  histories: {
    ...histories,
    enumerated: sequences.filter((s) => s.some(limit)),
    states: histories.states.filter((key) => key !== "empty"),
  },
  label: title,
  reached,
  driver,
  model: (s: Sequence) => s.findLastIndex(limit),
  check: (s, trace, index) => {
    const { done, closed } = resultOf(trace);
    const summary = done[index]?.failure;
    if (!summary) return violation("done", "missing limit summary", "limit detail");
    return (
      differs("done", "limit detail", summary.class, s[index]) ??
      differs("closed", "limit detail", closed[0]?.failure, summary) ??
      pass
    );
  },
  calibrations: [
    {
      name: "first limit wins",
      law: "limit detail",
      history: { enumerated: "quota then rate-limit" },
      corrupt: (trace) => {
        const r = resultOf(trace);
        return [
          {
            checkpoint: "EOF",
            value: { ...r, closed: [{ ...r.closed[0], failure: r.done[0]?.failure }] },
          },
        ];
      },
    },
  ],
});
