/**
 * ADR 0015: a shell tool's exit status on `tool-result.exitCode`, present
 * only when the harness reported it. The claude cases run the captured
 * stream-json excerpt (test/fixtures/shell-exit-code/claude-2.1.334.ndjson,
 * provenance beside it) through the stateful reader. Cases no capture
 * exercised are built from a captured record and say what they change.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  type ContentEvent,
  contentEventsWithState,
  freshReaderState,
  type ReaderState,
  type ToolResultEvent,
} from "../../src/interpretation/content.js";
import type { HarnessName } from "../../src/knowledge/descriptor.js";

type NativeBlock = Record<string, unknown> & { input?: { command?: unknown } };
type NativeRecord = Record<string, unknown> & {
  message?: { content?: NativeBlock[] };
};

const FIXTURES = join(import.meta.dirname, "..", "fixtures");

const records = (file: string): NativeRecord[] =>
  readFileSync(join(FIXTURES, file), "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as NativeRecord);

const decode = (harness: HarnessName, lines: readonly unknown[]): ContentEvent[] => {
  let state: ReaderState = freshReaderState(harness);
  const events: ContentEvent[] = [];
  for (const line of lines) {
    const out = contentEventsWithState(harness, line, state);
    events.push(...out.events);
    state = out.state;
  }
  return events;
};

const results = (harness: HarnessName, lines: readonly unknown[]): ToolResultEvent[] =>
  decode(harness, lines).filter((event): event is ToolResultEvent => event.kind === "tool-result");

const claude = records("shell-exit-code/claude-2.1.334.ndjson");

/** The captured assistant record that opens `command`, and the user record
 * that settles it. */
const capturedCall = (command: string): { call: NativeRecord; result: NativeRecord } => {
  const call = claude.find(
    (r) => r.type === "assistant" && r.message?.content?.[0]?.input?.command === command,
  );
  const id = call?.message?.content?.[0]?.id;
  const result = claude.find(
    (r) => r.type === "user" && r.message?.content?.[0]?.tool_use_id === id,
  );
  if (call === undefined || result === undefined) throw new Error(`no capture for ${command}`);
  return { call, result };
};

const clone = <T>(value: T): T => structuredClone(value);

describe("claude shell exit status (stream-json capture, 2.1.334)", () => {
  const byCommand = (command: string): ToolResultEvent | undefined => {
    const { call } = capturedCall(command);
    const id = call.message?.content?.[0]?.id;
    return results("claude", claude).find((event) => event.callId === id);
  };

  test("the structured result rides the user record as tool_use_result", () => {
    for (const r of claude.filter((record) => record.type === "user"))
      expect(Object.hasOwn(r, "tool_use_result")).toBe(true);
  });

  test("exit 0: is_error false and a structured result with interrupted false", () => {
    const event = byCommand("echo probe-ok");
    expect(event).toMatchObject({ isError: false, exitCode: 0 });
  });

  test("a nonzero exit is read from the leading Exit code line", () => {
    expect(byCommand("false")).toMatchObject({ isError: true, exitCode: 1 });
    expect(byCommand("(exit 3)")).toMatchObject({ isError: true, exitCode: 3 });
  });

  test("a timeout kill reports the status Claude printed for it", () => {
    // -p mode killed the command instead of moving it to the background.
    expect(byCommand("sleep 20 ; echo slow-done")).toMatchObject({
      isError: true,
      exitCode: 143,
    });
  });

  test("a reinterpreted nonzero exit claims no status", () => {
    const event = byCommand("grep zzz-no-such-text /dev/null");
    expect(event?.isError).toBe(false);
    expect(event).not.toHaveProperty("exitCode");
  });

  test("a background start claims no status", () => {
    const event = byCommand("sleep 3 ; echo bg-done");
    expect(event?.isError).toBe(false);
    expect(event).not.toHaveProperty("exitCode");
  });

  test("a hook denial claims no status", () => {
    const event = byCommand("echo DENYME");
    expect(event?.isError).toBe(true);
    expect(event).not.toHaveProperty("exitCode");
  });

  test("every captured result keeps its other fields as before", () => {
    for (const event of results("claude", claude)) {
      const { exitCode: _exitCode, ...rest } = event;
      expect(Object.keys(rest).sort()).toEqual(["callId", "isError", "kind", "result"]);
    }
  });
});

describe("claude shell exit status: cases the capture does not exercise", () => {
  const ok = capturedCall("echo probe-ok");
  const failed = capturedCall("false");

  test("a result whose shell call was never seen claims no status", () => {
    const [event] = results("claude", [ok.result]);
    expect(event?.isError).toBe(false);
    expect(event).not.toHaveProperty("exitCode");
    expect(results("claude", [failed.result])[0]).not.toHaveProperty("exitCode");
  });

  test("a non-shell tool's result claims no status, whatever its text says", () => {
    // The captured `false` call, renamed to Read.
    const call = clone(failed.call);
    const block = call.message?.content?.[0];
    if (block === undefined) throw new Error("no tool_use block");
    block.name = "Read";
    expect(results("claude", [call, failed.result])[0]).not.toHaveProperty("exitCode");
  });

  test("timedOutAfterMs, an interruption or a missing structured result claims no exit 0", () => {
    // The captured exit-0 result with one field changed each time.
    const variants: ((r: NativeRecord) => void)[] = [
      (r) => {
        (r.tool_use_result as Record<string, unknown>).timedOutAfterMs = 120000;
      },
      (r) => {
        (r.tool_use_result as Record<string, unknown>).interrupted = true;
      },
      (r) => {
        delete r.tool_use_result;
      },
      (r) => {
        r.tool_use_result = "probe-ok";
      },
    ];
    for (const change of variants) {
      const result = clone(ok.result);
      change(result);
      expect(results("claude", [ok.call, result])[0]).not.toHaveProperty("exitCode");
    }
  });

  test("an unknown is_error claims nothing", () => {
    // The captured exit-0 result without its is_error flag.
    const result = clone(ok.result);
    delete result.message?.content?.[0]?.is_error;
    expect(results("claude", [ok.call, result])[0]).not.toHaveProperty("exitCode");
  });

  test("two result blocks in one record: no exit 0, Exit code lines still read", () => {
    // The two captured calls settled by one record: the structured result
    // cannot say which block it belongs to.
    const merged = clone(ok.result);
    merged.message?.content?.push(...(failed.result.message?.content ?? []));
    const events = results("claude", [ok.call, failed.call, merged]);
    expect(events).toHaveLength(2);
    expect(events[0]).not.toHaveProperty("exitCode");
    expect(events[1]).toMatchObject({ exitCode: 1 });
  });

  test("an Exit code line inside text blocks is read; one later in the text is not", () => {
    // The captured `false` result with its content as a text block list,
    // then with the line after other output.
    const blocks = clone(failed.result);
    const block = blocks.message?.content?.[0];
    if (block === undefined) throw new Error("no tool_result block");
    block.content = [{ type: "text", text: "Exit code 2\nboom" }];
    expect(results("claude", [failed.call, blocks])[0]).toMatchObject({ exitCode: 2 });
    block.content = "boom\nExit code 2";
    expect(results("claude", [failed.call, blocks])[0]).not.toHaveProperty("exitCode");
    block.content = "Exit code 2x";
    expect(results("claude", [failed.call, blocks])[0]).not.toHaveProperty("exitCode");
  });

  test("a subagent's shell result keeps its parentCallId", () => {
    // The captured calls, marked as a subagent's lines.
    const call = { ...clone(failed.call), parent_tool_use_id: "toolu_parent" };
    const result = { ...clone(failed.result), parent_tool_use_id: "toolu_parent" };
    expect(results("claude", [call, result])[0]).toMatchObject({
      exitCode: 1,
      parentCallId: "toolu_parent",
    });
  });

  test("a call settles once: a repeated result claims nothing the second time", () => {
    const events = results("claude", [failed.call, failed.result, failed.result]);
    expect(events[0]).toMatchObject({ exitCode: 1 });
    expect(events[1]).not.toHaveProperty("exitCode");
  });
});

describe("codex, cursor and muse report the exit status their native data carries", () => {
  test("codex command_execution forwards exit_code (capture: codex-0.172.0)", () => {
    const [event] = results(
      "codex",
      records("codex-0.172.0/resume-sandbox-a3.ndjson").filter(
        (r) =>
          r.type === "item.completed" && (r.item as { type?: string }).type === "command_execution",
      ),
    );
    expect(event).toMatchObject({ name: "shell", isError: false, exitCode: 0 });
  });

  test("codex non-command items carry no exit status", () => {
    const [event] = results("codex", [
      {
        type: "item.completed",
        item: { id: "x", type: "file_change", status: "completed", exit_code: 0 },
      },
    ]);
    expect(event).not.toHaveProperty("exitCode");
  });

  test("cursor SDK shell wrapper forwards value.exitCode (capture: cursor-sdk-1.5.3)", () => {
    const shell = records("cursor-sdk-1.5.3/seven/03.ndjson").filter(
      (r) => (r.event as { type?: string; name?: string } | undefined)?.name === "shell",
    );
    const events = results("cursor", shell);
    expect(events.length).toBeGreaterThan(0);
    expect(events.at(-1)).toMatchObject({ name: "shell", isError: false, exitCode: 0 });
  });

  test("cursor CLI shellToolCall forwards success.exitCode (capture: cursor-2026.10.12)", () => {
    const lines = readFileSync(
      join(FIXTURES, "cursor-2026.10.12-d47ca18", "access-write.ndjson"),
      "utf8",
    );
    const completed = lines
      .split("\n")
      .filter((line) => line.includes('"shellToolCall"') && line.includes('"completed"'))
      .map((line) => JSON.parse(line) as unknown);
    const events = results("cursor", completed);
    expect(events.length).toBeGreaterThan(0);
    for (const event of events) expect(event).toMatchObject({ exitCode: 0 });
  });

  test("muse bash forwards exit_code only for a completed command", () => {
    const captured = records("harnesses/muse-tool.ndjson").find(
      (r) => (r.payload as { kind?: string } | undefined)?.kind === "tool_result",
    );
    if (captured === undefined) throw new Error("no muse tool_result");
    expect(results("muse", [captured])[0]).toMatchObject({ exitCode: 0 });
    // The captured result with a status muse has not been observed to send,
    // then under another tool's name.
    const payload = captured.payload as Record<string, unknown>;
    const text = JSON.parse(payload.text as string) as Record<string, unknown>;
    const running = {
      payload: { ...payload, text: JSON.stringify({ ...text, terminal_status: "running" }) },
    };
    expect(results("muse", [running])[0]).not.toHaveProperty("exitCode");
    const other = {
      payload: {
        ...payload,
        correlation_facts: { tool_name: "bash_input", outcome: "success" },
      },
    };
    expect(results("muse", [other])[0]).not.toHaveProperty("exitCode");
  });
});
