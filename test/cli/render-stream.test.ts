/**
 * The terminal renderer prints each message once (issue #591).
 *
 * A harness that streams sends a message's text as tokens and then the whole
 * message. The renderer reconciles per message: what streamed is not
 * repeated, and a message that did not stream is still printed. The events
 * are written by hand to the HarnessEvent contract.
 */
import { expect, test } from "vitest";
import { createRenderState, renderEvent } from "../../src/cli/render.js";
import type { HarnessEvent } from "../../src/execution/events.js";

const rendered = (events: readonly HarnessEvent[]): string => {
  const write = process.stdout.write;
  let output = "";
  process.stdout.write = ((chunk: string) => {
    output += String(chunk);
    return true;
  }) as typeof process.stdout.write;
  try {
    const state = createRenderState();
    for (const event of events) renderEvent(event, state);
  } finally {
    process.stdout.write = write;
  }
  return output;
};

const token = (text: string): HarnessEvent => ({ kind: "token", text });
const message = (text: string): HarnessEvent => ({ kind: "message", role: "assistant", text });

test("a streamed message is not printed again", () => {
  expect(rendered([token("Hel"), token("lo"), message("Hello")])).toBe("Hello");
});

test("a message that did not stream is printed after one that did", () => {
  expect(rendered([token("Look"), token("ing"), message("Looking"), message(" Done.")])).toBe(
    "Looking Done.",
  );
});

test("a message is printed whole when nothing streamed", () => {
  expect(rendered([message("One."), message(" Two.")])).toBe("One. Two.");
});

test("the rest of a message is printed when only its start streamed", () => {
  expect(rendered([token("Hel"), message("Hello")])).toBe("Hello");
});

test("streamed text that differs from its message is not repeated", () => {
  expect(rendered([token("draft"), message("final"), message(" next")])).toBe("draft next");
});
