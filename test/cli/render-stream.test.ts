/**
 * The terminal renderer prints each message once (issue #591).
 *
 * A harness that streams sends a message's text as tokens and then the whole
 * message. The renderer reconciles per message: what streamed is not
 * repeated, a message that did not stream is still printed, and a message
 * that does not continue what streamed is printed whole, never dropped. The events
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

test("a message the streamed text does not start is written whole on its own line", () => {
  expect(rendered([token("denied"), message("Access denied"), message(" Next.")])).toBe(
    "denied\nAccess denied Next.",
  );
  // Two messages whose deltas interleaved: neither completion is lost.
  expect(rendered([token("A"), token("B"), message("AX"), message("BY")])).toBe("AB\nAXBY");
});

test("messages that all streamed before their completions print once", () => {
  expect(rendered([token("A"), token("B"), message("A"), message("B")])).toBe("AB");
});

test("a retry that streamed after a dropped draft prints once", () => {
  // A failed attempt streamed a draft and ended with no message; the retry
  // streamed its answer, then completed it.
  expect(rendered([token("Draft. "), token("pi-alive-6"), message("pi-alive-6")])).toBe(
    "Draft. pi-alive-6",
  );
});

test("text that streamed after a shown message waits for its own", () => {
  expect(
    rendered([token("One."), token(" Two"), message("One."), message(" Two."), message(" Three.")]),
  ).toBe("One. Two. Three.");
});

test("messages completed out of order print once", () => {
  expect(rendered([token("First"), token("Second"), message("Second"), message("First")])).toBe(
    "FirstSecond",
  );
});

test("a turn's end clears streamed text no message claimed", () => {
  // A dropped draft stays on screen; the next turn's partly streamed
  // message still writes only its rest.
  const done: HarnessEvent = {
    kind: "done",
    cause: "clean",
    exitCode: 0,
    escalation: { mode: "none", detection: "none" },
  };
  const out = rendered([
    token("Draft. "),
    token("Hi"),
    message("Hi"),
    done,
    token("Hel"),
    message("Hello"),
  ]);
  expect(out.startsWith("Draft. Hi")).toBe(true);
  expect(out.endsWith("Hello")).toBe(true);
  expect(out.split("Hel")).toHaveLength(2);
});
