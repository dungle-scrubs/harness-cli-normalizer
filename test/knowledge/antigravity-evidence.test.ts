import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { decodeLine, freshDecodeState } from "../../src/execution/decode.js";
import type { HarnessEvent } from "../../src/execution/events.js";
import { detectQuestionBlock } from "../../src/interpretation/question.js";
import { antigravityCli } from "../../src/knowledge/antigravity.js";

const read = (file: string): string =>
  readFileSync(new URL(`../fixtures/antigravity-1.2.16/${file}`, import.meta.url), "utf8");

const readCurrent = (file: string): string =>
  readFileSync(new URL(`../fixtures/antigravity-1.6.7/${file}`, import.meta.url), "utf8");

const read164 = (file: string): string =>
  readFileSync(new URL(`../fixtures/antigravity-1.6.4/${file}`, import.meta.url), "utf8");

const read165 = (file: string): string =>
  readFileSync(new URL(`../fixtures/antigravity-1.6.5/${file}`, import.meta.url), "utf8");

const read167 = (file: string): string =>
  readFileSync(new URL(`../fixtures/antigravity-1.6.7/${file}`, import.meta.url), "utf8");

type NativeStep = {
  step_type?: string;
  state?: string;
  usage?: { input_tokens?: number; cache_read_tokens?: number };
};

/** The prompt size of each completed model response step in a raw
 * antigravity capture: fresh input plus cache read, which is the history
 * the request carried. Checkpoints appear as `null`. */
const promptSizes = (directory: string, file: string): (number | null)[] =>
  readFileSync(new URL(`../fixtures/${directory}/${file}`, import.meta.url), "utf8")
    .trim()
    .split("\n")
    .map((line) => (JSON.parse(line) as { step_update?: NativeStep }).step_update)
    .flatMap((step) => {
      if (step?.step_type === "checkpoint" && step.state === "DONE") return [null];
      if (step?.step_type !== "agent_response" || step.state !== "DONE") return [];
      const input = step.usage?.input_tokens;
      const cacheRead = step.usage?.cache_read_tokens;
      if (typeof input !== "number" || typeof cacheRead !== "number")
        throw new Error(`${directory}/${file}: a completed response step carries no usage`);
      return [input + cacheRead];
    });

const read1524 = (file: string): string =>
  readFileSync(new URL(`../fixtures/antigravity-1.5.24/${file}`, import.meta.url), "utf8");

const read1521 = (file: string): string =>
  readFileSync(new URL(`../fixtures/antigravity-1.5.21/${file}`, import.meta.url), "utf8");

const read1513 = (file: string): string =>
  readFileSync(new URL(`../fixtures/antigravity-1.5.13/${file}`, import.meta.url), "utf8");

const read133 = (file: string): string =>
  readFileSync(new URL(`../fixtures/antigravity-1.3.3/${file}`, import.meta.url), "utf8");

const decoded = (file: string): HarnessEvent[] => {
  const state = freshDecodeState(null, antigravityCli.name);
  return read(file)
    .trim()
    .split("\n")
    .flatMap((line) => decodeLine(antigravityCli, line, state, "gemini-4-hydrogen-medium"));
};

test("antigravity's verification anchor has passing native capability and question captures", () => {
  const seven = JSON.parse(readCurrent("seven.snapshot.json"));
  expect(Object.values(seven.results.antigravity)).toHaveLength(7);
  for (const cell of Object.values(seven.results.antigravity))
    expect(cell).toMatchObject({ status: "pass" });
  const questions = JSON.parse(readCurrent("questions.snapshot.json"));
  expect(questions.results.antigravity.status).toBe("pass");
  expect(questions.observations.antigravity).toEqual(antigravityCli.escalation.observedOn);
  expect(questions.observations.antigravity.version).toBe(antigravityCli.verifiedAgainst);
});

test("a native antigravity turn still decodes identity, tokens and the final message", () => {
  const events = decoded("seven-01.ndjson");
  expect(events.some((event) => event.kind === "identity")).toBe(true);
  expect(events.some((event) => event.kind === "token")).toBe(true);
  expect(events).toContainEqual(expect.objectContaining({ kind: "message", text: "alpha\n" }));
});

test("native resumed recall decodes the original session and marker", () => {
  const events = decoded("seven-06.ndjson");
  expect(events).toContainEqual(
    expect.objectContaining({
      kind: "identity",
      sessionId: "82070cad-6388-4a35-baef-73b04ec7a56e",
    }),
  );
  expect(
    events
      .filter((event) => event.kind === "token")
      .map((event) => event.text)
      .join(""),
  ).toBe("marlin\n");
  expect(events.filter((event) => event.kind === "message")).toEqual([
    { kind: "message", role: "assistant", text: "marlin\n" },
  ]);
  expect(events.filter((event) => event.kind === "error")).toEqual([]);
});

test("native automatic checkpoints retain the summary and saved HCN later-process marker recall", () => {
  const stream = decoded("compaction-stream.ndjson");
  expect(stream).toContainEqual(
    expect.objectContaining({ kind: "compaction", state: "compacted" }),
  );
  const [checkpoint] = JSON.parse(read("checkpoint-store.snapshot.json"));
  expect(checkpoint.type).toBe("CHECKPOINT");
  expect(checkpoint.content).toContain("LANTERN-903");
  const recall = read("later-recall.ndjson")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(recall).toContainEqual({ kind: "message", role: "assistant", text: "LANTERN-903\n" });
  expect(recall.at(-1)).toMatchObject({ kind: "done", cause: "clean", exitCode: 0 });
  const native = decoded("later-recall.native.ndjson");
  expect(native).toContainEqual(
    expect.objectContaining({
      kind: "identity",
      sessionId: "e0910c0c-7cca-4652-8022-a2b8f09459b7",
    }),
  );
  expect(native.filter((event) => event.kind === "message")).toEqual([
    { kind: "message", role: "assistant", text: "LANTERN-903\n" },
  ]);
  expect(native.filter((event) => event.kind === "error")).toEqual([]);
});

test("native capacity and print-mode context failures are not successful turns", () => {
  const capacity = decoded("native-capacity-failure.ndjson");
  expect(capacity).toContainEqual({
    kind: "error",
    terminal: true,
    message:
      "antigravity turn ended with status ERROR: Our servers are experiencing high traffic right now, please try again in a minute. (UNAVAILABLE (code 503): No capacity available for model gpt-oss-120b-medium on the server)",
  });
  expect(capacity.filter((event) => event.kind === "message")).toEqual([]);
  const context = read("context-native.ndjson")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(context.at(-1)).toMatchObject({ kind: "done", cause: "failed" });
  expect(context.at(-1).failure.message).toContain("/context is not available in print mode");
});

test("the native antigravity decision response contains a valid escalation block", () => {
  const text = decoded("question.ndjson")
    .filter(
      (event): event is Extract<HarnessEvent, { kind: "message" }> => event.kind === "message",
    )
    .map((event) => event.text)
    .join("\n");
  expect(detectQuestionBlock(text)).toMatchObject({ block: { question: expect.any(String) } });
});

const identityOf = (file: string): Extract<HarnessEvent, { kind: "identity" }> => {
  const identity = decoded(file).find(
    (event): event is Extract<HarnessEvent, { kind: "identity" }> => event.kind === "identity",
  );
  if (identity === undefined) throw new Error(`no identity in ${file}`);
  return identity;
};
const messageText = (file: string): string | null => {
  const message = decoded(file).find(
    (event): event is Extract<HarnessEvent, { kind: "message" }> => event.kind === "message",
  );
  return message?.text ?? null;
};
const toolNames = (file: string): string[] =>
  decoded(file)
    .filter((event): event is Extract<HarnessEvent, { kind: "tool" }> => event.kind === "tool")
    .map((event) => event.name);

test("historical antigravity 1.2.16 seven captures decode to the named turn outcomes", () => {
  const single = decoded("seven-01.ndjson");
  expect(identityOf("seven-01.ndjson").sessionId).toBe("53cc8f7c-c814-478f-9627-20cd4533ec77");
  expect(
    single
      .filter((event): event is Extract<HarnessEvent, { kind: "token" }> => event.kind === "token")
      .map((event) => event.text)
      .join(""),
  ).toBe("alpha\n");
  expect(single).toContainEqual(
    expect.objectContaining({ kind: "message", role: "assistant", text: "alpha\n" }),
  );

  expect(toolNames("seven-02.ndjson")).toEqual(["run_command"]);
  expect(messageText("seven-02.ndjson")).toBe("four, five, six\n");

  expect(toolNames("seven-03.ndjson")).toEqual(["run_command"]);
  expect(messageText("seven-03.ndjson")).toContain("seventest");

  const sessionCont = decoded("seven-04.ndjson");
  expect(sessionCont.filter((event) => event.kind === "message")).toEqual([
    { kind: "message", role: "assistant", text: "OK\n" },
    { kind: "message", role: "assistant", text: "kestrel\n" },
  ]);
  expect(sessionCont.filter((event) => event.kind === "error")).toEqual([]);

  expect(identityOf("seven-05.ndjson").sessionId).toBe(identityOf("seven-06.ndjson").sessionId);
  expect(messageText("seven-05.ndjson")).toBe("OK\n");
  expect(messageText("seven-06.ndjson")).toBe("marlin\n");

  const killedSession = identityOf("seven-07.ndjson").sessionId;
  expect(identityOf("seven-09.ndjson").sessionId).toBe(killedSession);
  const killed = decoded("seven-08.ndjson");
  expect(killed.some((event) => event.kind === "message")).toBe(false);
  expect(killed.some((event) => event.kind === "error")).toBe(false);
  expect(messageText("seven-09.ndjson")).toBe("otter\n");
});

test("the verified antigravity public model roster matches the descriptor vocabulary", () => {
  const lines = readCurrent("models.txt")
    .split("\n")
    .map((line) => line.split("\t"));
  const nativeSlugs = lines.flatMap((cells) =>
    cells.length === 2 && cells[0] !== undefined ? [cells[0]] : [],
  );
  const labels = Object.fromEntries(
    lines.filter((cells) => cells.length === 2).map((cells) => [cells[0], cells[1]]),
  );
  // The roster is plan-dependent: the 1.6.7 capture (2026-12-31) offers the
  // same twenty-three slugs as the 1.6.5 (2026-12-29) and 1.6.4 (2026-12-25)
  // captures, across the
  // gemini-4-neon, gemini-4-carbon, gemini-helium and gemini-4-hydrogen
  // generations, two orchestrator slugs
  // and the two Claude model families (Opus 5.5 and Sonnet 5.5); the
  // descriptor follows the current native capture, and the historical
  // twenty-slug (1.5.24), four-slug (1.5.21), six-slug (1.5.13) and
  // fourteen-slug (1.3.3) rosters stay in their fixtures below.
  expect(nativeSlugs).toHaveLength(23);
  expect(nativeSlugs).toContain("gemini-helium-medium");
  expect(nativeSlugs).not.toContain("gemini-pro-orchestrator-argon");
  for (const slug of nativeSlugs) {
    expect(labels[slug]).toBeTruthy();
  }
  expect(new Set(nativeSlugs)).toEqual(new Set(antigravityCli.vocabulary.models));
  expect(antigravityCli.vocabulary.extensible).toBe(true);
});

test("the 1.6.4 model roster is the roster 1.6.5 lists, byte for byte", () => {
  expect(read164("models.txt")).toBe(read165("models.txt"));
});

test("the 1.6.5 model roster is the roster 1.6.7 lists, byte for byte", () => {
  expect(read165("models.txt")).toBe(read167("models.txt"));
});

// Replacement installation, not only the trigger: the first model request
// after the checkpoint carries a fraction of the history the request before
// it carried, and the later resumed process builds on that smaller history.
test.each(["antigravity-1.5.24", "antigravity-1.6.4", "antigravity-1.6.5"])(
  "%s native-default checkpoint installs a smaller replacement history",
  (directory) => {
    const sizes = promptSizes(directory, "compaction.ndjson");
    expect(sizes.filter((size) => size === null)).toHaveLength(1);
    const at = sizes.indexOf(null);
    const before = sizes[at - 1];
    const after = sizes[at + 1];
    expect(before).toBeGreaterThan(400_000);
    expect(after).toBeLessThan((before ?? 0) / 4);
    const recall = promptSizes(directory, "later-recall.ndjson");
    expect(recall).toHaveLength(1);
    expect(recall[0]).toBeLessThan((before ?? 0) / 4);
  },
);

// The 1.6.7 anchor ran with the native threshold lowered to
// AGY_CLI_AUTO_COMPACT_OVERRIDE=300K (VERIFICATION.md): the checkpoint fires on
// the first request past that threshold, and the history it installs is a
// fraction of the history before it, here and in the later resumed process.
test("antigravity-1.6.7 overridden checkpoint installs a smaller replacement history", () => {
  const sizes = promptSizes("antigravity-1.6.7", "compaction.ndjson");
  expect(sizes.filter((size) => size === null)).toHaveLength(1);
  const at = sizes.indexOf(null);
  const before = sizes[at - 1] ?? 0;
  const after = sizes[at + 1];
  const earlier = sizes.slice(0, at - 1);
  expect(earlier.every((size) => size !== null && size < 300_000)).toBe(true);
  expect(before).toBeGreaterThan(300_000);
  expect(after).toBeLessThan(before / 4);
  const recall = promptSizes("antigravity-1.6.7", "later-recall.ndjson");
  expect(recall).toHaveLength(1);
  expect(recall[0]).toBeLessThan(before / 4);
});

test("the historical 1.5.24 model roster retains its twenty slugs", () => {
  const slugs = read1524("models.txt")
    .split("\n")
    .map((line) => line.split("\t"))
    .filter((cells) => cells.length === 2)
    .map((cells) => cells[0]);
  expect(slugs).toHaveLength(20);
  expect(slugs).toContain("gemini-pro-orchestrator-argon");
  expect(slugs).not.toContain("gemini-helium-medium");
});

test("the historical 1.5.21 model roster retains its four hydrogen slugs", () => {
  const slugs = read1521("models.txt")
    .split("\n")
    .map((line) => line.split("\t"))
    .filter((cells) => cells.length === 2)
    .map((cells) => cells[0]);
  expect(slugs).toHaveLength(4);
  expect(slugs).toContain("gemini-4-hydrogen-medium");
  expect(slugs).not.toContain("gemini-4-neon-high");
});

test("the historical 1.5.13 model roster retains its six slugs", () => {
  const slugs = read1513("models.txt")
    .split("\n")
    .map((line) => line.split("\t"))
    .filter((cells) => cells.length === 2)
    .map((cells) => cells[0]);
  expect(slugs).toHaveLength(6);
  expect(slugs).toContain("gemini-3.8-flash-medium");
  expect(slugs).toContain("gpt-oss-120b-medium");
});

test("the historical 1.3.3 model roster retains its fourteen slugs", () => {
  const slugs = read133("models.txt")
    .split("\n")
    .map((line) => line.split("\t"))
    .filter((cells) => cells.length === 2)
    .map((cells) => cells[0]);
  expect(slugs).toHaveLength(14);
  expect(slugs).toContain("gemini-3.7-flash-medium");
  expect(slugs).toContain("gemini-3.1-pro-low");
});

test("the historical antigravity version file retains its original anchor", () => {
  const version = read("version.txt").trim();
  expect(version).toBe("1.2.16");
});
