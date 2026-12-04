import { stripVTControlCharacters } from "node:util";
import { expect, test, vi } from "vitest";
import { createRenderState, renderEvent } from "../../src/cli/render.js";

test("shell output starts below its tool label and preserves chunk boundaries", () => {
  let output = "";
  const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    output += String(chunk);
    return true;
  });
  const state = createRenderState();
  try {
    renderEvent({ kind: "tool", name: "shell", callId: "c1" }, state);
    renderEvent({ kind: "tool-output", callId: "c1", stream: "stdout", text: "hel" }, state);
    renderEvent({ kind: "tool-output", callId: "c1", stream: "stdout", text: "lo\n" }, state);
    renderEvent({ kind: "message", role: "assistant", text: "finished" }, state);
  } finally {
    spy.mockRestore();
  }
  expect(stripVTControlCharacters(output)).toBe("\n  ⚙ shell\nhello\nfinished");
  expect(state.streamed).toBe(false);
});
