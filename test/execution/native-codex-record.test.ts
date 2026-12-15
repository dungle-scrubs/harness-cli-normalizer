/**
 * codexThreadCwd reads where a stored Codex thread started from the first
 * record of its rollout, and only when that record is this id's session_meta.
 */
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { codexThreadCwd, readCodexRollout } from "../../src/execution/native-codex-record.js";

const sid = "01a277e5-99cf-7a01-9301-6f392f0bf3ef";
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const store = (firstLine: string): string => {
  const root = mkdtempSync(join(tmpdir(), "hcn-codex-record-"));
  roots.push(root);
  const day = join(root, "2026", "12", "15");
  mkdirSync(day, { recursive: true });
  writeFileSync(join(day, `rollout-2026-12-15T00-00-00-${sid}.jsonl`), firstLine);
  return root;
};

const meta = (payload: Record<string, unknown>, type = "session_meta"): string =>
  `${JSON.stringify({ type, payload })}\n{"type":"turn_context"}\n`;

test("the cwd of this id's session_meta record", () => {
  expect(codexThreadCwd(store(meta({ id: sid, cwd: "/state/work" })), sid)).toBe("/state/work");
});

test.each([
  ["another id in the header", meta({ id: "00000000-0000-4000-8000-000000000000", cwd: "/w" })],
  ["no id in the header", meta({ cwd: "/w" })],
  ["a first record that is not session_meta", meta({ id: sid, cwd: "/w" }, "turn_context")],
  ["no cwd", meta({ id: sid })],
  ["no line end", JSON.stringify({ type: "session_meta", payload: { id: sid, cwd: "/w" } })],
])("%s reads as unknown", (_, firstLine) => {
  expect(codexThreadCwd(store(firstLine), sid)).toBeUndefined();
});

test("a missing thread reads as unknown", () => {
  expect(
    codexThreadCwd(store(meta({ id: sid, cwd: "/w" })), "11111111-1111-4111-8111-111111111111"),
  ).toBeUndefined();
});

test("a rollout that is a link reads as unknown", () => {
  const root = store("");
  const day = join(root, "2026", "12", "15");
  const target = join(root, "elsewhere.jsonl");
  writeFileSync(target, meta({ id: sid, cwd: "/w" }));
  const link = join(day, `rollout-2026-12-15T00-00-01-${sid}.jsonl`);
  rmSync(join(day, `rollout-2026-12-15T00-00-00-${sid}.jsonl`));
  symlinkSync(target, link);
  expect(() => codexThreadCwd(root, sid)).toThrow(/ELOOP/);
});

test("a first record that is not JSON throws", () => {
  expect(() => codexThreadCwd(store("{not json\n"), sid)).toThrow(SyntaxError);
});

describe("readCodexRollout", () => {
  const text = meta({ id: sid, cwd: "/w" });
  const size = Buffer.byteLength(text);

  test("reads a rollout up to the bound whole", () => {
    expect(readCodexRollout(store(text), sid, size)).toEqual({ kind: "read", text });
  });

  test("a rollout one byte over the bound is too large, unread", () => {
    expect(readCodexRollout(store(text), sid, size - 1)).toEqual({
      kind: "too-large",
      maxBytes: size - 1,
    });
  });

  test("a missing thread is missing", () => {
    expect(readCodexRollout(store(text), "11111111-1111-4111-8111-111111111111", size)).toEqual({
      kind: "missing",
    });
  });

  test("a rollout that is a link throws instead of being followed", () => {
    const root = store("");
    const day = join(root, "2026", "12", "15");
    const target = join(root, "elsewhere.jsonl");
    writeFileSync(target, text);
    rmSync(join(day, `rollout-2026-12-15T00-00-00-${sid}.jsonl`));
    symlinkSync(target, join(day, `rollout-2026-12-15T00-00-01-${sid}.jsonl`));
    expect(() => readCodexRollout(root, sid, size)).toThrow(/ELOOP/);
  });

  test("bytes that are not UTF-8 throw", () => {
    const root = store("");
    writeFileSync(
      join(root, "2026", "12", "15", `rollout-2026-12-15T00-00-00-${sid}.jsonl`),
      Buffer.from([0xff, 0xfe, 0x0a]),
    );
    expect(() => readCodexRollout(root, sid, 1024)).toThrow(TypeError);
  });
});
