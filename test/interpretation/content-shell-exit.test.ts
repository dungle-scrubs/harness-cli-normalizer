/**
 * ADR 0015: a shell tool's exit status on `tool-result.exitCode`, present
 * only when the harness stated it. The claude cases run the captured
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

/** Absent means no `exitCode` key at all, not a key holding undefined. */
const expectNoExit = (event: ToolResultEvent | undefined): void => {
  expect(event).toBeDefined();
  expect(Object.hasOwn(event ?? {}, "exitCode")).toBe(false);
};

/** The first result a decode of `lines` gives. */
const firstResult = (harness: HarnessName, lines: readonly unknown[]): ToolResultEvent => {
  const [event] = results(harness, lines);
  if (event === undefined) throw new Error(`no tool-result from ${harness}`);
  return event;
};

/** A captured user record's structured result, to change in a variant. */
const structuredOf = (r: NativeRecord): Record<string, unknown> =>
  r.tool_use_result as Record<string, unknown>;

/** The `*ToolCall` entry names of a record's `tool_call` object, read from
 * the fields directly rather than by searching serialized text (#530). */
const toolCallNames = (r: NativeRecord): readonly string[] => {
  const toolCall = r.tool_call;
  return toolCall !== null && typeof toolCall === "object" ? Object.keys(toolCall) : [];
};

/** The status each captured command's result states: Claude prints one
 * only on a failure, so the success and the unstated cases are absent. */
const STATUS_BY_COMMAND: Readonly<Record<string, number | undefined>> = {
  "echo probe-ok": undefined,
  false: 1,
  "(exit 3)": 3,
  "grep zzz-no-such-text /dev/null": undefined,
  "sleep 3 ; echo bg-done": undefined,
  "sleep 20 ; echo slow-done": 143,
  "echo DENYME": undefined,
};

describe("claude shell exit status (stream-json capture, 2.1.334)", () => {
  const byCommand = (command: string): ToolResultEvent | undefined => {
    const { call } = capturedCall(command);
    const id = call.message?.content?.[0]?.id;
    return results("claude", claude).find((event) => event.callId === id);
  };

  test("a success claims no status: Claude never states an exit 0", () => {
    const event = byCommand("echo probe-ok");
    expect(event?.isError).toBe(false);
    expectNoExit(event);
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
    expectNoExit(event);
  });

  test("a background start claims no status", () => {
    const event = byCommand("sleep 3 ; echo bg-done");
    expect(event?.isError).toBe(false);
    expectNoExit(event);
  });

  test("a hook denial claims no status", () => {
    const event = byCommand("echo DENYME");
    expect(event?.isError).toBe(true);
    expectNoExit(event);
  });

  test("every captured result keeps its native values", () => {
    // The existing fields only, each built from its native block alone:
    // this holds with or without the exit status beside them.
    const expected = Object.keys(STATUS_BY_COMMAND).map((command) => {
      const block = capturedCall(command).result.message?.content?.[0];
      if (block === undefined) throw new Error(`no result block for ${command}`);
      return {
        kind: "tool-result",
        callId: block.tool_use_id,
        result: block.content,
        isError: block.is_error,
      };
    });
    const existing = results("claude", claude).map(({ exitCode: _status, ...fields }) => fields);
    expect(existing).toStrictEqual(expected);
  });

  test("only the stated failures carry a status", () => {
    const statuses = results("claude", claude).map((event) =>
      Object.hasOwn(event, "exitCode") ? event.exitCode : "absent",
    );
    expect(statuses).toStrictEqual(
      Object.values(STATUS_BY_COMMAND).map((status) => status ?? "absent"),
    );
  });
});

describe("claude shell exit status: cases the capture does not exercise", () => {
  const ok = capturedCall("echo probe-ok");
  const failed = capturedCall("false");
  const grep = capturedCall("grep zzz-no-such-text /dev/null");

  test("a fresh reader recognises no call it has not observed", () => {
    // Every result id is unobserved to a fresh reader, so none can settle.
    expect(freshReaderState("claude")).toHaveProperty("shellCalls", []);
  });

  test("a result whose shell call was never seen claims no status", () => {
    const [event] = results("claude", [failed.result]);
    expect(event?.isError).toBe(true);
    expectNoExit(event);
  });

  test("a non-shell tool's result claims no status, whatever its text says", () => {
    // The captured `false` call, renamed to Read.
    const call = clone(failed.call);
    const block = call.message?.content?.[0];
    if (block === undefined) throw new Error("no tool_use block");
    block.name = "Read";
    expectNoExit(results("claude", [call, failed.result])[0]);
  });

  test("the exit-0 shape claims nothing, however it arose", () => {
    // Four paths give a non-error result with the captured exit-0 shape
    // in claude 2.1.334 (ADR 0015): a nonzero exit whose interpretation a
    // plugin rewrite or the runner's re-parse dropped, a hidden failing run
    // stripped the same way, and a hook answering in Bash's place. Here:
    // the captured grep exit 1 with its interpretation dropped, and the
    // captured exit 0 with its output spilled to a file.
    const stripped = clone(grep.result);
    delete structuredOf(stripped).returnCodeInterpretation;
    const spilled = clone(ok.result);
    Object.assign(structuredOf(spilled), {
      persistedOutputPath: "/tmp/tool-results/out.txt",
      persistedOutputSize: 120000,
    });
    for (const [call, result] of [
      [grep.call, stripped],
      [ok.call, spilled],
    ] as const) {
      const event = firstResult("claude", [call, result]);
      expect(event.isError).toBe(false);
      expectNoExit(event);
    }
  });

  test("an Exit code line counts only on a result flagged is_error true", () => {
    // The captured `false` result without its is_error flag, then with it
    // false.
    const unknown = clone(failed.result);
    delete unknown.message?.content?.[0]?.is_error;
    expectNoExit(firstResult("claude", [failed.call, unknown]));
    const cleared = clone(failed.result);
    const block = cleared.message?.content?.[0];
    if (block === undefined) throw new Error("no tool_result block");
    block.is_error = false;
    expectNoExit(firstResult("claude", [failed.call, cleared]));
  });

  test("two result blocks in one record: each Exit code line reads for its own call", () => {
    // The two captured calls settled by one record.
    const merged = clone(ok.result);
    merged.message?.content?.push(...(failed.result.message?.content ?? []));
    const events = results("claude", [ok.call, failed.call, merged]);
    expect(events).toHaveLength(2);
    expectNoExit(events[0]);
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
    expectNoExit(results("claude", [failed.call, blocks])[0]);
    block.content = "Exit code 2x";
    expectNoExit(results("claude", [failed.call, blocks])[0]);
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
    expectNoExit(events[1]);
  });

  test("a rewritten or screened failure claims nothing, wherever Claude puts the mark", () => {
    // A rewrite can put any text in a result, an Exit code line included.
    const id = failed.result.message?.content?.[0]?.tool_use_id;
    const marked: ((r: NativeRecord) => void)[] = [
      (r) => {
        r.tool_result_meta = [{ id, rewritten_by_plugin: true }];
      },
      // As one object rather than a list, as Claude itself also reads it.
      (r) => {
        r.tool_result_meta = { id, rewritten_by_plugin: true };
      },
      (r) => {
        r.tool_result_meta = [{ id, screened_by_plugin: true }];
      },
      // A mark holding null or false is still a mark.
      (r) => {
        r.tool_result_meta = [{ id, rewritten_by_plugin: null }];
      },
      (r) => {
        r.tool_result_meta = [{ id: "toolu_other" }, { id, screened_by_plugin: false }];
      },
      // On the tool_result block itself.
      (r) => {
        const block = r.message?.content?.[0];
        if (block !== undefined) block.rewritten_by_plugin = true;
      },
    ];
    for (const mark of marked) {
      const result = clone(failed.result);
      mark(result);
      expectNoExit(firstResult("claude", [failed.call, result]));
    }
    // The captured record's own tool_result_meta entry carries no mark.
    expect(firstResult("claude", [failed.call, failed.result])).toMatchObject({ exitCode: 1 });
  });

  test("Exit code N reads only for N from 1 to 255", () => {
    const withText = (text: string): ToolResultEvent => {
      const result = clone(failed.result);
      const block = result.message?.content?.[0];
      if (block === undefined) throw new Error("no tool_result block");
      block.content = text;
      return firstResult("claude", [failed.call, result]);
    };
    expect(withText("Exit code 1")).toMatchObject({ exitCode: 1 });
    expect(withText("Exit code 255")).toMatchObject({ exitCode: 255 });
    for (const text of [
      "Exit code 0",
      "Exit code 256",
      `Exit code ${"9".repeat(400)}`,
      "Exit code -1",
    ])
      expectNoExit(withText(text));
  });
});

describe("claude shell call tracking", () => {
  const failed = capturedCall("false");

  /** The captured `false` call under another id. */
  const callWithId = (id: string): NativeRecord => {
    const call = clone(failed.call);
    const block = call.message?.content?.[0];
    if (block !== undefined) block.id = id;
    return call;
  };

  test("a Bash tool_use without an id takes no tracking slot", () => {
    // The captured `false` call, 127 other open calls (128 is the bound),
    // then the call again without an id: a slot taken by the id-less call
    // would push the first one out.
    const others = Array.from({ length: 127 }, (_, n) => callWithId(`toolu_other_${n}`));
    const unnamed = clone(failed.call);
    delete unnamed.message?.content?.[0]?.id;
    expect(firstResult("claude", [failed.call, ...others, unnamed, failed.result])).toMatchObject({
      exitCode: 1,
    });
    expectNoExit(
      firstResult("claude", [failed.call, ...others, callWithId("toolu_last"), failed.result]),
    );
  });

  test("the 129th open shell call pushes the oldest out", () => {
    const others = Array.from({ length: 128 }, (_, n) => callWithId(`toolu_other_${n}`));
    expectNoExit(firstResult("claude", [failed.call, ...others, failed.result]));
    expect(firstResult("claude", [failed.call, ...others.slice(1), failed.result])).toMatchObject({
      exitCode: 1,
    });
  });

  test("system, stream and result records pass through and keep open calls", () => {
    // A captured compaction run's records between the captured call and its
    // result: they decode as they do with no result to follow, and the call
    // still settles with its status.
    const run = records("claude-2.1.333/compaction.ndjson").filter(
      (r) => r.type !== "assistant" && r.type !== "user",
    );
    expect(run.length).toBeGreaterThan(0);
    const open = decode("claude", [failed.call, ...run]);
    const settled = decode("claude", [failed.call, ...run, failed.result]);
    expect(settled.slice(0, -1)).toStrictEqual(open);
    expect(settled.at(-1)).toMatchObject({ kind: "tool-result", exitCode: 1 });
  });
});

describe("pi, antigravity and opencode never report an exit status", () => {
  /** Every tool-result a harness's captured files give, read file by file. */
  const capturedResults = (harness: HarnessName, files: readonly string[]): ToolResultEvent[] =>
    files.flatMap((file) => results(harness, records(file)));

  test("pi bash results (capture: harnesses/pi-tool.ndjson)", () => {
    const events = capturedResults("pi", ["harnesses/pi-tool.ndjson"]);
    expect(events.some((event) => event.name === "shell" || event.name === "bash")).toBe(true);
    for (const event of events) expectNoExit(event);
  });

  test("antigravity run_command results (capture: antigravity-1.5.21)", () => {
    const events = capturedResults("antigravity", [
      "antigravity-1.5.21/fresh.ndjson",
      "antigravity-1.5.21/question.ndjson",
      "antigravity-1.5.21/compaction.ndjson",
      "antigravity-1.5.21/later-recall.ndjson",
    ]);
    expect(events.some((event) => event.name === "shell" || event.name === "run_command")).toBe(
      true,
    );
    for (const event of events) expectNoExit(event);
  });

  test("opencode tool results (capture: opencode-1.19.6; no bash result is captured)", () => {
    const events = capturedResults("opencode", ["opencode-1.19.6/tool-use.jsonl"]);
    expect(events.length).toBeGreaterThan(0);
    for (const event of events) expectNoExit(event);
  });
});

describe("codex, cursor and muse report the exit status their native data carries", () => {
  const cursorCli = records("cursor-2026.10.12-d47ca18/access-write.ndjson");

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
    expectNoExit(event);
  });

  test("codex command_execution without a native exit code claims none", () => {
    // The captured completed command with exit_code removed.
    const captured = records("codex-0.172.0/resume-sandbox-a3.ndjson").find(
      (r) =>
        r.type === "item.completed" && (r.item as { type?: string }).type === "command_execution",
    );
    if (captured === undefined) throw new Error("no codex command_execution");
    const item = clone(captured.item) as Record<string, unknown>;
    delete item.exit_code;
    expectNoExit(firstResult("codex", [{ ...captured, item }]));
  });

  test("cursor SDK shell wrapper forwards value.exitCode (capture: cursor-sdk-1.5.3)", () => {
    const shell = records("cursor-sdk-1.5.3/seven/03.ndjson").filter(
      (r) => (r.event as { type?: string; name?: string } | undefined)?.name === "shell",
    );
    const events = results("cursor", shell);
    expect(events.length).toBeGreaterThan(0);
    expect(events.at(-1)).toMatchObject({ name: "shell", isError: false, exitCode: 0 });
  });

  test("cursor SDK results without a reported exit code claim none", () => {
    // The captured completed shell record with value.exitCode removed, then
    // with no result at all.
    const completed = records("cursor-sdk-1.5.3/seven/03.ndjson").find((r) => {
      const event = r.event as { name?: string; status?: string } | undefined;
      return event?.name === "shell" && event.status === "completed";
    });
    if (completed === undefined) throw new Error("no completed cursor SDK shell record");
    const noExit = clone(completed);
    const event = noExit.event as { result: { value: Record<string, unknown> } };
    delete event.result.value.exitCode;
    expect(firstResult("cursor", [noExit])).toMatchObject({ name: "shell", isError: false });
    expectNoExit(firstResult("cursor", [noExit]));
    const noResult = clone(completed);
    delete (noResult.event as Record<string, unknown>).result;
    expectNoExit(firstResult("cursor", [noResult]));
  });

  test("cursor CLI results other than a reported shell exit claim none", () => {
    // Captured completed records (cursor-2026.10.12): a readToolCall, and a
    // shellToolCall with success.exitCode removed.
    const completed = cursorCli.filter((r) => r.type === "tool_call" && r.subtype === "completed");
    const read = completed.find((r) => toolCallNames(r).includes("readToolCall"));
    const shell = completed.find((r) => toolCallNames(r).includes("shellToolCall"));
    if (read === undefined || shell === undefined) throw new Error("no cursor CLI records");
    expect(firstResult("cursor", [read])).toMatchObject({ isError: false });
    expectNoExit(firstResult("cursor", [read]));
    const noExit = clone(shell);
    const success = (noExit.tool_call as { shellToolCall: { result: { success: object } } })
      .shellToolCall.result.success as Record<string, unknown>;
    delete success.exitCode;
    expectNoExit(firstResult("cursor", [noExit]));
  });

  test("cursor CLI shellToolCall forwards success.exitCode (capture: cursor-2026.10.12)", () => {
    const completed = cursorCli.filter(
      (r) =>
        r.type === "tool_call" &&
        r.subtype === "completed" &&
        toolCallNames(r).includes("shellToolCall"),
    );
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
    expectNoExit(results("muse", [running])[0]);
    const other = {
      payload: {
        ...payload,
        correlation_facts: { tool_name: "bash_input", outcome: "success" },
      },
    };
    expectNoExit(results("muse", [other])[0]);
    // A bash result whose text is not JSON.
    const plain = { payload: { ...payload, text: "exit_code 0" } };
    expectNoExit(firstResult("muse", [plain]));
  });
});
