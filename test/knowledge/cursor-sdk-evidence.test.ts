import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { contentEventsWithState, freshReaderState } from "../../src/interpretation/content.js";
import { cursorCli } from "../../src/knowledge/cursor.js";

const root = join(import.meta.dirname, "../fixtures/cursor-sdk-1.7.0");
// The prior SDK anchor; its compaction ladder stays checked beside the
// current one.
const priorRoot = join(import.meta.dirname, "../fixtures/cursor-sdk-1.5.4");
// The #521 shell-stream and setting-source captures were taken on SDK 1.5.3
// and stay with that anchor; they were not re-captured for the 1.5.4 or
// 1.7.0 bumps.
const followupRoot = join(import.meta.dirname, "../fixtures/cursor-sdk-1.5.3");
const json = (name: string, dir = root) => JSON.parse(readFileSync(join(dir, name), "utf8"));

test("the SDK descriptor anchor has passing native capability tripwires", () => {
  expect(cursorCli.verifiedAgainst).toBe("1.7.0");
  expect(cursorCli.versionSource).toEqual({ kind: "npm", package: "@cursor/sdk" });
  const seven = Object.values(json("seven.snapshot.json").results.cursor);
  expect(seven).toHaveLength(7);
  for (const scenario of seven) expect(scenario).toMatchObject({ status: "pass" });
  const questions = json("questions.snapshot.json");
  expect(questions.results.cursor.status).toBe("pass");
  expect(questions.observations.cursor).toEqual(cursorCli.escalation.observedOn);
  expect(questions.observations.cursor.version).toBe(cursorCli.verifiedAgainst);
  expect(
    json("models.json").models.find((model: { id: string }) => model.id === "grok-4.7"),
  ).toBeDefined();
});

test("the captured SDK shell call retains its invocation and result exactly once", () => {
  let state = freshReaderState("cursor");
  const events = readFileSync(join(root, "seven/03.ndjson"), "utf8")
    .trim()
    .split("\n")
    .flatMap((line) => {
      const output = contentEventsWithState("cursor", JSON.parse(line), state);
      state = output.state;
      return output.events;
    });
  expect(events.filter((event) => event.kind === "tool")).toHaveLength(1);
  expect(events.filter((event) => event.kind === "tool-result")).toHaveLength(1);
  expect(events.some((event) => event.kind === "message" && event.text.includes("seventest"))).toBe(
    true,
  );
});

const records = (name: string, dir = root): Record<string, unknown>[] =>
  readFileSync(join(dir, name), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));

const inputTokensOf = (record: Record<string, unknown>): number | undefined => {
  const event = record.event as { type?: string; usage?: { inputTokens?: number } } | undefined;
  return event?.type === "usage" ? event.usage?.inputTokens : undefined;
};

const ANCHORS = [
  { version: "1.7.0", dir: root, marker: "LANTERN-1229", drops: [3, 7, 10, 13] },
  { version: "1.5.4", dir: priorRoot, marker: "LANTERN-1154", drops: [4, 7, 10, 13] },
] as const;

for (const anchor of ANCHORS) {
  test(`the SDK ${anchor.version} compaction ladder drops input tokens back after each peak and finishes cleanly`, () => {
    expect(cursorCli.nativeContextManagement).toEqual({
      kind: "auto-compaction",
      modes: ["headless-turn"],
    });
    const provenance = json("compaction.provenance.json", anchor.dir);
    expect(provenance.backend).toContain(`@cursor/sdk ${anchor.version}`);
    const ladder = records("compaction-ladder.ndjson", anchor.dir);
    const inputs = ladder.flatMap((record) => inputTokensOf(record) ?? []);
    expect(inputs).toEqual(provenance.facts.inputTokenSawtooth);
    expect(inputs).toHaveLength(15);
    // A replacement shows as a fall from a peak to under half its size;
    // without one, each file read only grows the input.
    const drops = inputs.flatMap((value, i) => {
      const previous = inputs[i - 1];
      return previous !== undefined && previous > 700_000 && value < previous / 2 ? [i] : [];
    });
    expect(drops).toEqual(provenance.facts.replacementDrops);
    expect(drops).toEqual([...anchor.drops]);
    expect(Math.max(...inputs)).toBeGreaterThan(1_000_000);
    const turnEnds = ladder.filter((record) => record.hcn === "turn-end");
    expect(turnEnds).toHaveLength(15);
    for (const end of turnEnds) expect(end).toMatchObject({ status: "finished" });
  });

  test(`a separate SDK ${anchor.version} worker resumes the compacted agent and recalls the marker exactly`, () => {
    const ladder = records("compaction-ladder.ndjson", anchor.dir);
    const recall = records("compaction-later-recall.ndjson", anchor.dir);
    const agentOf = (rs: Record<string, unknown>[]) =>
      rs.find((record) => record.hcn === "opened")?.agentId;
    expect(agentOf(recall)).toBe(agentOf(ladder));
    let state = freshReaderState("cursor");
    const events = recall.flatMap((record) => {
      const output = contentEventsWithState("cursor", record, state);
      state = output.state;
      return output.events;
    });
    const messages = events.flatMap((event) => (event.kind === "message" ? [event.text] : []));
    expect(messages).toEqual([anchor.marker]);
    expect(recall.at(-1)).toEqual({ hcn: "turn-end", status: "finished" });
  });
}

test("the #521 shell-stream captures carry live tool output chunks, decoded in order", () => {
  for (const name of ["shell-stream-project.ndjson", "shell-stream-default.ndjson"]) {
    let state = freshReaderState("cursor");
    const events = records(name, followupRoot).flatMap((record) => {
      const output = contentEventsWithState("cursor", record, state);
      state = output.state;
      return output.events;
    });
    // One tool invocation, one settled result, and the live chunks between
    // them: one stderr (the shell quoting warnings) then three stdout
    // lines, each its own tool-output event whose callId matches the call.
    const tools = events.filter((event) => event.kind === "tool");
    const results = events.filter((event) => event.kind === "tool-result");
    const outputs = events.filter((event) => event.kind === "tool-output");
    expect(tools).toHaveLength(1);
    expect(results).toHaveLength(1);
    expect(outputs).toHaveLength(4);
    const callId = tools[0]?.kind === "tool" ? tools[0].callId : undefined;
    expect(outputs.map((event) => (event.kind === "tool-output" ? event.stream : null))).toEqual([
      "stderr",
      "stdout",
      "stdout",
      "stdout",
    ]);
    for (const event of outputs) {
      if (event.kind !== "tool-output") continue;
      expect(event.callId).toBe(callId);
    }
    const kinds = events.map((event) => event.kind);
    expect(kinds.indexOf("tool-output")).toBeGreaterThan(kinds.indexOf("tool"));
    expect(kinds.lastIndexOf("tool-output")).toBeLessThan(kinds.indexOf("tool-result"));
  }
});

test("the #521 setting-source contrast pair shows no user hook registrations under project", () => {
  const stderrOf = (name: string) => readFileSync(join(followupRoot, name), "utf8");
  const linesOf = (text: string) => text.split("\n").filter((line) => line.includes("[hooks]"));
  // The default capture loads the operator's global hook registrations
  // (redacted markers, one per registration); the project capture loads
  // none - the user source was opted out.
  expect(linesOf(stderrOf("shell-stream-default.stderr.txt"))).toHaveLength(7);
  for (const line of linesOf(stderrOf("shell-stream-default.stderr.txt"))) {
    expect(line).toContain("<redacted: operator agent configuration (registered hook event)");
  }
  expect(linesOf(stderrOf("shell-stream-project.stderr.txt"))).toEqual([]);
  // The AgentSkills service loads under both selections: not governed by
  // settingSources, so the redacted count markers appear in both.
  for (const name of ["shell-stream-project.stderr.txt", "shell-stream-default.stderr.txt"]) {
    expect(stderrOf(name)).toContain("AgentSkillsCursorRulesService load completed");
  }
  // The provenance record states the same facts as the captures.
  const provenance = json("followups.provenance.json", followupRoot);
  expect(provenance.captures[0].facts.userHookRegistrations).toBe(0);
  expect(provenance.captures[1].facts.userHookRegistrations).toBe(7);
});
