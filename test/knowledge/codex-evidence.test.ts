import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { decodeLine, freshDecodeState } from "../../src/execution/decode.js";
import type { HarnessEvent } from "../../src/execution/events.js";
import { detectQuestionBlock } from "../../src/interpretation/question.js";
import { codexCli } from "../../src/knowledge/codex.js";

const read = (file: string, dir = "codex-0.160.0"): string =>
  readFileSync(new URL(`../fixtures/${dir}/${file}`, import.meta.url), "utf8");

const decoded = (
  file: string,
  requestedId: string | null = null,
  dir = "codex-0.160.0",
): HarnessEvent[] => {
  const state = freshDecodeState(requestedId);
  return read(file, dir)
    .trim()
    .split("\n")
    .flatMap((line) => decodeLine(codexCli, line, state, "gpt-6-astra"));
};

test("the Codex verified version has passing capability and question captures", () => {
  const seven = JSON.parse(read("seven.snapshot.json", "codex-0.180.0"));
  const cells = Object.values(seven.results.codex);
  expect(cells).toHaveLength(7);
  for (const name of [
    "single-turn",
    "tool-use",
    "resume-continuity",
    "kill-and-resume",
    "error-prop",
    // Issue #330: codex grew a session mode; the cell ran for real on
    // 2026-09-30 (one process, two turns, codeword recall) and its cell
    // moved from skip to pass in the snapshot.
    "session-cont(1proc)",
  ])
    expect(seven.results.codex[name]).toMatchObject({ status: "pass" });
  for (const name of ["streaming"])
    expect(seven.results.codex[name]).toMatchObject({ status: "skip" });
  const questions = JSON.parse(read("questions.snapshot.json", "codex-0.180.0"));
  expect(questions.results.codex.status).toBe("pass");
  expect(questions.observations.codex).toEqual(codexCli.escalation.observedOn);
  expect(questions.observations.codex.version).toBe(codexCli.verifiedAgainst);
});

test("historical Codex 0.160.0 fresh and tool events still decode", () => {
  expect(decoded("fresh.ndjson")).toContainEqual(
    expect.objectContaining({ kind: "message", text: "alpha" }),
  );
  expect(decoded("tool.ndjson").some((event) => event.kind === "tool")).toBe(true);
});

test("native resume retains the announced session and recalls its earlier prompt", () => {
  const identity = decoded("establish.ndjson").find((event) => event.kind === "identity");
  if (identity?.kind !== "identity") throw new Error("Missing captured identity");
  const resumed = decoded("resume.ndjson", identity.sessionId);
  expect(resumed).toContainEqual(
    expect.objectContaining({ kind: "identity", sessionId: identity.sessionId }),
  );
  expect(resumed).toContainEqual(expect.objectContaining({ kind: "message", text: "marlin" }));
  expect(resumed.some((event) => event.kind === "error")).toBe(false);
});

test("historical Codex 0.160.0 compaction retains its replacement-window contracts", () => {
  const records = JSON.parse(read("compaction-rollout-records.json"));
  // 0.160.0 carries each compaction as an `item_completed` record whose
  // item is a bare ContextCompaction reference: id and type, no encrypted
  // summary and no token counts, unchanged from 0.156.1 (whose shape
  // replaced 0.155.1's `compacted` payloads).
  expect(records).toHaveLength(3);
  for (const record of records)
    expect(record).toMatchObject({
      payload_type: "item_completed",
      item_type: "ContextCompaction",
    });
  const windows = JSON.parse(read("compaction-rollout-window-records.json"));
  expect(windows.map((window: { window_number: number }) => window.window_number)).toEqual([
    1, 2, 3,
  ]);
  expect(
    windows.map((window: { replacement_history_len: number }) => window.replacement_history_len),
  ).toEqual([2, 3, 3]);
  for (let index = 1; index < windows.length; index++) {
    expect(windows[index].previous_window_id).toBe(windows[index - 1].window_id);
    expect(windows[index].first_window_id).toBe(windows[0].first_window_id);
  }
  const events = (file: string): Record<string, unknown>[] =>
    read(file)
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
  for (const file of ["compaction-recall.ndjson", "post-compaction.ndjson"]) {
    expect(events(file)).toContainEqual({ kind: "message", role: "assistant", text: "HERON-519" });
    expect(events(file).at(-1)).toMatchObject({ kind: "done", cause: "clean", exitCode: 0 });
  }
});

test("the native decision response contains a valid escalation block", () => {
  const text = decoded("question.ndjson")
    .filter(
      (event): event is Extract<HarnessEvent, { kind: "message" }> => event.kind === "message",
    )
    .map((event) => event.text)
    .join("\n");
  expect(detectQuestionBlock(text)).toMatchObject({ block: { question: expect.any(String) } });
});

test("the 0.172.0 resume-sandbox probe records restored saved sandbox permissions", () => {
  const summary = JSON.parse(read("resume-sandbox-summary.snapshot.json", "codex-0.172.0"));
  // Release note #62194 (0.172.0): `codex exec resume` restores saved
  // sandbox permissions unless explicitly overridden. The ground truth is
  // the summary's file-existence booleans; the model replies are secondary.
  expect(summary).toMatchObject({
    contract: expect.stringContaining("#62194"),
    version: "0.172.0",
  });
  const row = (probe: string) => summary.results.find((r: { probe: string }) => r.probe === probe);
  // The resume grammar still rejects --sandbox (issue #72).
  expect(row("resume-rejects-sandbox-flag")).toMatchObject({
    exitCode: 2,
    stderrNames: true,
  });
  // A read-only thread stays read-only across a bare resume, and an
  // explicit -c sandbox_mode override still lifts it.
  const readonlyThread = row("readonly-thread");
  expect(readonlyThread.turns.map((t: { fileCreated: boolean }) => t.fileCreated)).toEqual([
    false,
    false,
    true,
  ]);
  expect(readonlyThread.turns[1].answer).toContain("BLOCKED");
  // A workspace-write thread keeps writing across a bare resume, and the
  // saved working directory is restored when resuming from another cwd.
  const writeThread = row("workspace-write-thread");
  expect(writeThread.turns.slice(0, 2).map((t: { fileCreated: boolean }) => t.fileCreated)).toEqual(
    [true, true],
  );
  expect(writeThread.turns[2]).toMatchObject({
    fileInSavedCwd: true,
    fileInCallerCwd: false,
  });
  // The same two resume turns, decoded from their native captures: the
  // bare-resume turn reports BLOCKED, the override turn completes.
  expect(decoded("resume-sandbox-a2.ndjson", null, "codex-0.172.0")).toContainEqual(
    expect.objectContaining({ kind: "message", text: "BLOCKED" }),
  );
  const a3 = decoded("resume-sandbox-a3.ndjson", null, "codex-0.172.0");
  // The override turn ran a shell write: the excerpt keeps the
  // command_execution completion, which decodes as a tool result.
  expect(a3.some((event) => event.kind === "tool-result")).toBe(true);
  expect(a3).toContainEqual(expect.objectContaining({ kind: "message", text: "DONE-WRITE" }));
});

test("the 0.173.0 resume-sandbox probe records restored saved sandbox permissions", () => {
  const summary = JSON.parse(read("resume-sandbox-summary.snapshot.json", "codex-0.173.0"));
  // Release note #62194 (0.172.0), re-verified on 0.173.0: `codex exec
  // resume` restores saved sandbox permissions unless explicitly overridden.
  // The ground truth is the summary's file-existence booleans; the model
  // replies are secondary.
  expect(summary).toMatchObject({
    contract: expect.stringContaining("#62194"),
    version: "0.173.0",
  });
  const row = (probe: string) => summary.results.find((r: { probe: string }) => r.probe === probe);
  // The resume grammar still rejects --sandbox (issue #72).
  expect(row("resume-rejects-sandbox-flag")).toMatchObject({
    exitCode: 2,
    stderrNames: true,
  });
  // A read-only thread stays read-only across a bare resume, and an
  // explicit -c sandbox_mode override still lifts it.
  const readonlyThread = row("readonly-thread");
  expect(readonlyThread.turns.map((t: { fileCreated: boolean }) => t.fileCreated)).toEqual([
    false,
    false,
    true,
  ]);
  expect(readonlyThread.turns[1].answer).toContain("BLOCKED");
  // A workspace-write thread keeps writing across a bare resume, and the
  // saved working directory is restored when resuming from another cwd.
  const writeThread = row("workspace-write-thread");
  expect(writeThread.turns.slice(0, 2).map((t: { fileCreated: boolean }) => t.fileCreated)).toEqual(
    [true, true],
  );
  expect(writeThread.turns[2]).toMatchObject({
    fileInSavedCwd: true,
    fileInCallerCwd: false,
  });
  // The same two resume turns, decoded from their native captures: the
  // bare-resume turn reports BLOCKED, the override turn completes.
  expect(decoded("resume-sandbox-a2.ndjson", null, "codex-0.173.0")).toContainEqual(
    expect.objectContaining({ kind: "message", text: "BLOCKED" }),
  );
  const a3 = decoded("resume-sandbox-a3.ndjson", null, "codex-0.173.0");
  // The override turn ran a shell write: the excerpt keeps the
  // command_execution completion, which decodes as a tool result.
  expect(a3.some((event) => event.kind === "tool-result")).toBe(true);
  expect(a3).toContainEqual(expect.objectContaining({ kind: "message", text: "DONE-WRITE" }));
});

test("the 0.174.0 resume-sandbox probe records restored saved sandbox permissions", () => {
  const summary = JSON.parse(read("resume-sandbox-summary.snapshot.json", "codex-0.174.0"));
  // Release note #62194 (0.172.0), re-verified on 0.174.0 (whose #64829 also
  // preserves read-only restrictions across repeated resumes): `codex exec
  // resume` restores saved sandbox permissions unless explicitly overridden.
  // The ground truth is the summary's file-existence booleans; the model
  // replies are secondary.
  expect(summary).toMatchObject({
    contract: expect.stringContaining("#62194"),
    version: "0.174.0",
  });
  const row = (probe: string) => summary.results.find((r: { probe: string }) => r.probe === probe);
  // The resume grammar still rejects --sandbox (issue #72).
  expect(row("resume-rejects-sandbox-flag")).toMatchObject({
    exitCode: 2,
    stderrNames: true,
  });
  // A read-only thread stays read-only across a bare resume, and an
  // explicit -c sandbox_mode override still lifts it.
  const readonlyThread = row("readonly-thread");
  expect(readonlyThread.turns.map((t: { fileCreated: boolean }) => t.fileCreated)).toEqual([
    false,
    false,
    true,
  ]);
  expect(readonlyThread.turns[1].answer).toContain("BLOCKED");
  // A workspace-write thread keeps writing across a bare resume, and the
  // saved working directory is restored when resuming from another cwd.
  const writeThread = row("workspace-write-thread");
  expect(writeThread.turns.slice(0, 2).map((t: { fileCreated: boolean }) => t.fileCreated)).toEqual(
    [true, true],
  );
  expect(writeThread.turns[2]).toMatchObject({
    fileInSavedCwd: true,
    fileInCallerCwd: false,
  });
  // The same two resume turns, decoded from their native captures: the
  // bare-resume turn reports BLOCKED, the override turn completes.
  expect(decoded("resume-sandbox-a2.ndjson", null, "codex-0.174.0")).toContainEqual(
    expect.objectContaining({ kind: "message", text: "BLOCKED" }),
  );
  const a3 = decoded("resume-sandbox-a3.ndjson", null, "codex-0.174.0");
  // The override turn ran a shell write: the excerpt keeps the
  // command_execution completion, which decodes as a tool result.
  expect(a3.some((event) => event.kind === "tool-result")).toBe(true);
  expect(a3).toContainEqual(expect.objectContaining({ kind: "message", text: "DONE-WRITE" }));
});

test("the 0.180.0 resume-sandbox probe records restored saved sandbox permissions", () => {
  const summary = JSON.parse(read("resume-sandbox-summary.snapshot.json", "codex-0.180.0"));
  // Release note #62194 (0.172.0), re-verified on 0.180.0: `codex exec
  // resume` restores saved sandbox permissions unless explicitly overridden.
  // 0.180.0 defaults eligible workspace-write sessions to automatic approval
  // review; the write and block outcomes below did not change.
  // The ground truth is the summary's file-existence booleans; the model
  // replies are secondary.
  expect(summary).toMatchObject({
    contract: expect.stringContaining("#62194"),
    version: "0.180.0",
  });
  const row = (probe: string) => summary.results.find((r: { probe: string }) => r.probe === probe);
  // The resume grammar still rejects --sandbox (issue #72).
  expect(row("resume-rejects-sandbox-flag")).toMatchObject({
    exitCode: 2,
    stderrNames: true,
  });
  // A read-only thread stays read-only across a bare resume, and an
  // explicit -c sandbox_mode override still lifts it.
  const readonlyThread = row("readonly-thread");
  expect(readonlyThread.turns.map((t: { fileCreated: boolean }) => t.fileCreated)).toEqual([
    false,
    false,
    true,
  ]);
  expect(readonlyThread.turns[1].answer).toContain("BLOCKED");
  // A workspace-write thread keeps writing across a bare resume, and the
  // saved working directory is restored when resuming from another cwd.
  const writeThread = row("workspace-write-thread");
  expect(writeThread.turns.slice(0, 2).map((t: { fileCreated: boolean }) => t.fileCreated)).toEqual(
    [true, true],
  );
  expect(writeThread.turns[2]).toMatchObject({
    fileInSavedCwd: true,
    fileInCallerCwd: false,
  });
  // The same two resume turns, decoded from their native captures: the
  // bare-resume turn reports BLOCKED, the override turn completes.
  expect(decoded("resume-sandbox-a2.ndjson", null, "codex-0.180.0")).toContainEqual(
    expect.objectContaining({ kind: "message", text: "BLOCKED" }),
  );
  const a3 = decoded("resume-sandbox-a3.ndjson", null, "codex-0.180.0");
  // The override turn ran a shell write: the excerpt keeps the
  // command_execution completion, which decodes as a tool result.
  expect(a3.some((event) => event.kind === "tool-result")).toBe(true);
  expect(a3).toContainEqual(expect.objectContaining({ kind: "message", text: "DONE-WRITE" }));
});
