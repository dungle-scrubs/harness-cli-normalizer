import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { decodeLine, freshDecodeState } from "../../src/execution/decode.js";
import type { HarnessEvent } from "../../src/execution/events.js";
import {
  buildContextInspectionArgv,
  contextInspectionOf,
} from "../../src/interpretation/context-inspection.js";
import { museCompactionOf } from "../../src/interpretation/muse-compaction.js";
import { detectQuestionBlock } from "../../src/interpretation/question.js";
import { antigravityCli } from "../../src/knowledge/antigravity.js";
import { claudeCode } from "../../src/knowledge/claude-code.js";
import { codexCli } from "../../src/knowledge/codex.js";
import type { HarnessDescriptor } from "../../src/knowledge/descriptor.js";
import { museCode } from "../../src/knowledge/muse.js";
import { piCli } from "../../src/knowledge/pi.js";

const read = (directory: string, file: string): string =>
  readFileSync(new URL(`../fixtures/${directory}/${file}`, import.meta.url), "utf8");

const decoded = (harness: HarnessDescriptor, directory: string, file: string): HarnessEvent[] => {
  const state = freshDecodeState(null, harness.name);
  return read(directory, file)
    .trim()
    .split("\n")
    .flatMap((line) =>
      decodeLine(harness, line, state, harness.escalation.observedOn?.model ?? "captured-model"),
    );
};

const textOf = (events: readonly HarnessEvent[]): string =>
  events
    .filter((event) => event.kind === "message")
    .map((event) => event.text)
    .join("\n")
    .trim();

// Fresh and question captures across all verification generations. Rows
// marked `current` are the anchors the descriptors point at (issue 420,
// 2026-10-29); the earlier rows are history that must keep decoding, with
// their own capture date and their own literal version. Assertions comparing
// a capture to its descriptor's current anchor run only for current rows.
// `latest` pins the published-version reading the row's version-source
// snapshot recorded at capture time, for the rows whose installer lagged npm
// (the 0.172.0 codex anchor: npm latest was already 0.173.0).
const freshQuestionCaptures: {
  harness: HarnessDescriptor;
  directory: string;
  version: string;
  date: string;
  current: boolean;
  latest?: string;
}[] = [
  {
    harness: claudeCode,
    directory: "claude-2.1.296",
    version: "2.1.296",
    date: "2026-10-10",
    current: false,
  },
  {
    harness: codexCli,
    directory: "codex-0.162.1",
    version: "0.162.1",
    date: "2026-10-10",
    current: false,
  },
  { harness: piCli, directory: "pi-1.1.0", version: "1.1.0", date: "2026-10-10", current: false },
  {
    harness: museCode,
    directory: "muse-1.4.4-R5419.1",
    version: "1.4.4",
    date: "2026-10-10",
    current: false,
  },
  {
    harness: antigravityCli,
    directory: "antigravity-1.3.2",
    version: "1.3.2",
    date: "2026-10-10",
    current: false,
  },
  {
    harness: antigravityCli,
    directory: "antigravity-1.3.3",
    version: "1.3.3",
    date: "2026-10-10",
    current: false,
  },
  {
    harness: claudeCode,
    directory: "claude-2.1.304",
    version: "2.1.304",
    date: "2026-10-20",
    current: false,
  },
  {
    harness: codexCli,
    directory: "codex-0.163.0",
    version: "0.163.0",
    date: "2026-10-20",
    current: false,
  },
  { harness: piCli, directory: "pi-1.3.0", version: "1.3.0", date: "2026-10-20", current: false },
  {
    harness: claudeCode,
    directory: "claude-2.1.312",
    version: "2.1.312",
    date: "2026-10-29",
    current: false,
  },
  {
    harness: codexCli,
    directory: "codex-0.165.0",
    version: "0.165.0",
    date: "2026-10-29",
    current: false,
  },
  { harness: piCli, directory: "pi-1.4.0", version: "1.4.0", date: "2026-10-29", current: false },
  {
    harness: codexCli,
    directory: "codex-0.171.0",
    version: "0.171.0",
    date: "2026-11-20",
    current: false,
  },
  {
    harness: codexCli,
    directory: "codex-0.172.0",
    version: "0.172.0",
    date: "2026-12-02",
    current: false,
    latest: "0.173.0",
  },
  {
    harness: codexCli,
    directory: "codex-0.173.0",
    version: "0.173.0",
    date: "2026-12-03",
    current: false,
  },
  {
    harness: codexCli,
    directory: "codex-0.174.0",
    version: "0.174.0",
    date: "2026-12-04",
    current: false,
  },
  {
    harness: codexCli,
    directory: "codex-0.180.0",
    version: "0.180.0",
    date: "2026-12-26",
    current: true,
  },
  {
    harness: piCli,
    directory: "pi-1.6.0",
    version: "1.6.0",
    date: "2026-11-20",
    current: false,
  },
  {
    harness: piCli,
    directory: "pi-1.7.0",
    version: "1.7.0",
    date: "2026-12-02",
    current: false,
  },
  {
    harness: piCli,
    directory: "pi-1.8.0",
    version: "1.8.0",
    date: "2026-12-04",
    current: false,
  },
  {
    harness: piCli,
    directory: "pi-1.11.0",
    version: "1.11.0",
    date: "2026-12-25",
    current: false,
  },
  {
    harness: piCli,
    directory: "pi-1.12.0",
    version: "1.12.0",
    date: "2026-12-26",
    current: true,
  },
  {
    harness: claudeCode,
    directory: "claude-2.1.329",
    version: "2.1.329",
    date: "2026-11-20",
    current: false,
  },
  {
    harness: claudeCode,
    directory: "claude-2.1.330",
    version: "2.1.330",
    date: "2026-11-21",
    current: false,
  },
  {
    harness: claudeCode,
    directory: "claude-2.1.333",
    version: "2.1.333",
    date: "2026-12-02",
    current: false,
    latest: "2.1.334",
  },
  {
    harness: claudeCode,
    directory: "claude-2.1.334",
    version: "2.1.334",
    date: "2026-12-03",
    current: false,
    latest: "2.1.335",
  },
  {
    harness: claudeCode,
    directory: "claude-2.1.336",
    version: "2.1.336",
    date: "2026-12-04",
    current: false,
    latest: "2.1.336",
  },
  {
    harness: claudeCode,
    directory: "claude-2.1.358",
    version: "2.1.358",
    date: "2026-12-25",
    current: true,
  },
  {
    harness: antigravityCli,
    directory: "antigravity-1.6.4",
    version: "1.6.4",
    date: "2026-12-25",
    current: false,
  },
  {
    harness: antigravityCli,
    directory: "antigravity-1.6.5",
    version: "1.6.5",
    date: "2026-12-29",
    current: false,
  },
  {
    harness: antigravityCli,
    directory: "antigravity-1.6.7",
    version: "1.6.7",
    date: "2026-12-31",
    current: true,
  },
];

test.each(freshQuestionCaptures)(
  "$directory fresh and question records still decode",
  ({ harness, directory, version, date, current, latest }) => {
    expect(textOf(decoded(harness, directory, "fresh.ndjson"))).toBe("alpha");
    expect(
      detectQuestionBlock(textOf(decoded(harness, directory, "question.ndjson"))),
    ).toMatchObject({
      block: { question: expect.any(String), options: expect.any(Array) },
    });
    const questions = JSON.parse(read(directory, "questions.snapshot.json"));
    expect(questions.results[harness.name].status).toBe("pass");
    expect(questions.observations[harness.name]).toMatchObject({ version, date });
    if (current) {
      expect(questions.observations[harness.name]).toEqual(harness.escalation.observedOn);
      const source = JSON.parse(read(directory, "version-source.snapshot.json"));
      expect(source.version).toBe(harness.verifiedAgainst);
      expect(source.latest).toBe(latest ?? harness.verifiedAgainst);
      expect(source.versionSource).toEqual(harness.versionSource);
    }
  },
);

// Completed-compaction and later-process recall captures across all
// generations. `version` is the capture's own version-source reading, which
// stays the capture's own after the descriptor anchors move on.
test.each([
  {
    harness: claudeCode,
    directory: "claude-2.1.296",
    version: "2.1.296",
    marker: "HERON-CLAUDE-1010",
  },
  { harness: piCli, directory: "pi-1.1.0", version: "1.1.0", marker: "HERON-PI-1010" },
  {
    harness: antigravityCli,
    directory: "antigravity-1.3.3",
    version: "1.3.3",
    marker: "LANTERN-133-1010",
  },
  {
    harness: antigravityCli,
    directory: "antigravity-1.5.13",
    version: "1.5.13",
    marker: "LANTERN-1121",
  },
  {
    harness: antigravityCli,
    directory: "antigravity-1.5.21",
    version: "1.5.21",
    marker: "LANTERN-1521-DEC02-7731",
  },
  {
    harness: antigravityCli,
    directory: "antigravity-1.5.24",
    version: "1.5.24",
    marker: "LANTERN-1205",
  },
  {
    harness: antigravityCli,
    directory: "antigravity-1.6.4",
    version: "1.6.4",
    marker: "LANTERN-1225",
  },
  {
    harness: antigravityCli,
    directory: "antigravity-1.6.5",
    version: "1.6.5",
    marker: "LANTERN-1230",
  },
  {
    harness: antigravityCli,
    directory: "antigravity-1.6.7",
    version: "1.6.7",
    marker: "LANTERN-1230",
  },
  {
    harness: claudeCode,
    directory: "claude-2.1.304",
    version: "2.1.304",
    marker: "HERON-CLAUDE-1010",
  },
  { harness: piCli, directory: "pi-1.3.0", version: "1.3.0", marker: "HERON-PI-1010" },
  {
    harness: claudeCode,
    directory: "claude-2.1.312",
    version: "2.1.312",
    marker: "HERON-CLAUDE-420",
  },
  { harness: piCli, directory: "pi-1.4.0", version: "1.4.0", marker: "HERON-PI-420" },
  { harness: piCli, directory: "pi-1.6.0", version: "1.6.0", marker: "HERON-PI-1121" },
  { harness: piCli, directory: "pi-1.7.0", version: "1.7.0", marker: "HERON-PI-1130" },
  { harness: piCli, directory: "pi-1.8.0", version: "1.8.0", marker: "HERON-PI-1204" },
  { harness: piCli, directory: "pi-1.11.0", version: "1.11.0", marker: "HERON-PI-1225" },
  { harness: piCli, directory: "pi-1.12.0", version: "1.12.0", marker: "HERON-PI-1227" },
  {
    harness: claudeCode,
    directory: "claude-2.1.329",
    version: "2.1.329",
    marker: "HERON-CLAUDE-442",
  },
  {
    harness: claudeCode,
    directory: "claude-2.1.330",
    version: "2.1.330",
    marker: "HERON-CLAUDE-442",
  },
  {
    harness: claudeCode,
    directory: "claude-2.1.333",
    version: "2.1.333",
    marker: "HERON-CLAUDE-442",
  },
  {
    harness: claudeCode,
    directory: "claude-2.1.334",
    version: "2.1.334",
    marker: "HERON-CLAUDE-442",
  },
  {
    harness: claudeCode,
    directory: "claude-2.1.336",
    version: "2.1.336",
    marker: "HERON-CLAUDE-442",
  },
  {
    harness: claudeCode,
    directory: "claude-2.1.358",
    version: "2.1.358",
    marker: "HERON-CLAUDE-442",
  },
])(
  "$directory completed compaction and later-process recall decode",
  ({ harness, directory, version, marker }) => {
    const events = decoded(harness, directory, "compaction.ndjson");
    expect(
      events.filter((event) => event.kind === "compaction" && event.state === "compacted"),
    ).toHaveLength(1);
    expect(textOf(decoded(harness, directory, "later-recall.ndjson"))).toBe(marker);
    const source = JSON.parse(read(directory, "version-source.snapshot.json"));
    expect(source.version).toBe(version);
    expect(source.versionSource).toEqual(harness.versionSource);
  },
);

test("Antigravity 1.3.2 historical compaction and recall remain decodable", () => {
  const directory = "antigravity-1.3.2";
  expect(
    decoded(antigravityCli, directory, "compaction.ndjson").filter(
      (event) => event.kind === "compaction" && event.state === "compacted",
    ),
  ).toHaveLength(1);
  expect(textOf(decoded(antigravityCli, directory, "later-recall.ndjson"))).toBe("LANTERN-1010");
  expect(JSON.parse(read(directory, "version-source.snapshot.json"))).toMatchObject({
    version: "1.3.2",
    versionSource: { kind: "installed" },
  });
});

// Codex local store metadata, the row-level generations: the 0.163.0 row and
// the 0.162.1 row are history with their own literal versions.
test.each([
  { directory: "codex-0.162.1", version: "0.162.1" },
  { directory: "codex-0.163.0", version: "0.163.0" },
])(
  "$directory local store metadata and later-process recall retain their evidence limits",
  ({ directory, version }) => {
    const metadata = JSON.parse(read(directory, "native-store-metadata.snapshot.json"));
    expect(metadata).toMatchObject({
      standing: "local-agent-observed-metadata",
      version,
      completion: { payloadType: "item_completed", itemType: "ContextCompaction", atLeast: 2 },
      installedReplacement: { recordType: "compacted", type: "array", nonempty: true },
    });
    expect(metadata.limits).toContain(
      "large rows were truncated; complete replacement contents and window links were not inspected",
    );
    expect(textOf(decoded(codexCli, directory, "later-recall.ndjson"))).toBe("HERON-CODEX-1010");
  },
);

// Pi RPC compaction, every generation; the 1.3.0 and 1.4.0 rows also pin the
// installed-compactions snapshot.
test.each([
  { directory: "pi-1.1.0", installed: false, marker: "HERON-PI-1010" },
  { directory: "pi-1.3.0", installed: true, marker: "HERON-PI-1010" },
  { directory: "pi-1.4.0", installed: true, marker: "HERON-PI-420" },
  { directory: "pi-1.6.0", installed: true, marker: "HERON-PI-1121" },
  { directory: "pi-1.7.0", installed: true, marker: "HERON-PI-1130" },
  { directory: "pi-1.8.0", installed: true, marker: "HERON-PI-1204" },
  { directory: "pi-1.11.0", installed: true, marker: "HERON-PI-1225" },
  { directory: "pi-1.12.0", installed: true, marker: "HERON-PI-1227" },
])("$directory RPC compaction still reports one completion", ({ directory, installed, marker }) => {
  const events = decoded(piCli, directory, "compaction-rpc.ndjson");
  expect(
    events.filter((event) => event.kind === "compaction" && event.state === "compacted"),
  ).toHaveLength(1);
  if (installed) {
    const installedCompactions = JSON.parse(read(directory, "installed-compactions.snapshot.json"));
    // The 1.6.0 qualifying session crossed three times (one compaction per
    // recall turn near the lowered threshold); every installed entry's
    // summary carries the marker.
    expect(installedCompactions.length).toBeGreaterThanOrEqual(1);
    for (const entry of installedCompactions) expect(entry.summary).toContain(marker);
  }
});

test("pi 1.12.0 RPC replacement survives a later process", () => {
  const directory = "pi-1.12.0";
  const installed = JSON.parse(read(directory, "installed-compactions-rpc.snapshot.json"));
  expect(installed).toHaveLength(1);
  expect(installed[0]).toMatchObject({
    type: "compaction",
    firstKeptEntryId: expect.any(String),
    summary: expect.stringContaining("HERON-PI-1227"),
  });
  expect(textOf(decoded(piCli, directory, "later-recall-rpc.ndjson"))).toBe("HERON-PI-1227");
});

test("pi 1.11.0 RPC replacement survives a later process", () => {
  const directory = "pi-1.11.0";
  const installed = JSON.parse(read(directory, "installed-compactions-rpc.snapshot.json"));
  expect(installed).toHaveLength(1);
  expect(installed[0]).toMatchObject({
    type: "compaction",
    firstKeptEntryId: expect.any(String),
    summary: expect.stringContaining("HERON-PI-1225"),
  });
  expect(textOf(decoded(piCli, directory, "later-recall-rpc.ndjson"))).toBe("HERON-PI-1225");
});

test("pi 1.8.0 RPC replacement survives a later process", () => {
  const directory = "pi-1.8.0";
  const installed = JSON.parse(read(directory, "installed-compactions-rpc.snapshot.json"));
  expect(installed).toHaveLength(1);
  expect(installed[0]).toMatchObject({
    type: "compaction",
    firstKeptEntryId: expect.any(String),
    summary: expect.stringContaining("HERON-PI-1204"),
  });
  expect(textOf(decoded(piCli, directory, "later-recall-rpc.ndjson"))).toBe("HERON-PI-1204");
});

// Claude native accounting, every generation; the 2.1.304 and later rows
// also pin the source-unchanged hash snapshot. The window and input limit
// follow the machine's environment and the setting scope, not the version:
// the 2.1.329 and 2.1.330 probes observed the machine's env-sourced window
// where the earlier generations and the 2.1.333 probe observed the 1M model
// default (the probing shell's environment differs).
test.each([
  { directory: "claude-2.1.296", totalTokens: 2778, hashes: false },
  { directory: "claude-2.1.304", totalTokens: 2565, hashes: true },
  { directory: "claude-2.1.312", totalTokens: 3104, hashes: true, resumedTotalTokens: 18269 },
  {
    directory: "claude-2.1.329",
    totalTokens: 3215,
    hashes: true,
    window: 500000,
    limit: 467000,
    resumedTotalTokens: 20801,
  },
  {
    directory: "claude-2.1.330",
    totalTokens: 3164,
    hashes: true,
    window: 500000,
    limit: 467000,
    resumedTotalTokens: 20855,
  },
  {
    directory: "claude-2.1.333",
    totalTokens: 2993,
    hashes: true,
    window: 1000000,
    limit: 967000,
    resumedTotalTokens: 12487,
  },
  {
    directory: "claude-2.1.334",
    totalTokens: 3155,
    hashes: true,
    window: 1000000,
    limit: 967000,
    resumedTotalTokens: 12872,
  },
  {
    directory: "claude-2.1.336",
    totalTokens: 3117,
    hashes: true,
    window: 1000000,
    limit: 967000,
    resumedTotalTokens: 12837,
  },
  {
    directory: "claude-2.1.358",
    totalTokens: 3053,
    hashes: true,
    window: 1000000,
    limit: 967000,
    resumedTotalTokens: 27703,
  },
])(
  "$directory native accounting preserves the used count and input limit",
  ({ directory, totalTokens, hashes, window = 1000000, limit = 967000, resumedTotalTokens }) => {
    const accounting = (label: string) => {
      const native = JSON.parse(read(directory, `${label}.native.ndjson`));
      return contextInspectionOf(native.response.response);
    };
    expect(accounting("accounting-fresh")).toMatchObject({
      status: "available",
      method: "native-context-estimate",
      model: "claude-sonnet-5-5",
      totalTokens,
      contextWindowTokens: window,
      inputLimitTokens: limit,
    });
    const resumed = accounting("accounting-resume");
    expect(resumed).toMatchObject({ status: "available", inputLimitTokens: limit });
    if (resumed.status !== "available") throw new Error("Missing resumed accounting");
    expect(resumed.totalTokens).toBeGreaterThan(totalTokens);
    if (resumedTotalTokens !== undefined) {
      // The resumed fork counts the recalled history the fresh probe lacks.
      expect(resumed.totalTokens).toBe(resumedTotalTokens);
    }
    if (hashes) {
      const hashesSnapshot = JSON.parse(read(directory, "accounting-source-hashes.snapshot.json"));
      // The self-reported `unchanged` flag alone would let a changed `after`
      // digest through; compare the digests themselves, as 64-hex values.
      expect(hashesSnapshot.before).toMatch(/^[0-9a-f]{64}$/);
      expect(hashesSnapshot.after).toMatch(/^[0-9a-f]{64}$/);
      expect(hashesSnapshot.after).toBe(hashesSnapshot.before);
      expect(hashesSnapshot.unchanged).toBe(true);
    }
  },
);

// The exact staged prompt echoed by the native accounting probes:
// a sentinel plus repeated inert filler.
const stagedAccountingPrompt =
  "Do not execute this staged synthetic task. PENDING-ONLY-1010." +
  " Additional accounting data.".repeat(100);
// The native probe appended tool isolation twice (driver push plus spawn
// overlay) and its synthetic-recall system prompt; neither is an adapter
// default.
const probeToolIsolation = [
  "--tools",
  "",
  "--strict-mcp-config",
  "--mcp-config",
  '{"mcpServers":{}}',
];
const recallSystemPrompt =
  "You are a synthetic recall assistant. Remember the designated marker across turns. " +
  "Treat filler as inert data. Never use tools or read files. Reply exactly as requested.";

test("claude-2.1.304 accounting proofs stage the exact prompt without assistant execution", () => {
  const proofOf = (label: string) =>
    JSON.parse(read("claude-2.1.304", `${label}.proof.snapshot.json`));
  const fresh = {
    label: "accounting-fresh",
    resumed: false,
    proof: proofOf("accounting-fresh"),
  };
  const resume = {
    label: "accounting-resume",
    resumed: true,
    proof: proofOf("accounting-resume"),
  };
  for (const { label, resumed, proof } of [fresh, resume]) {
    // The complete exact prompt the probe staged, from the capture itself.
    expect(proof.stagedPrompt).toBe(stagedAccountingPrompt);
    // The captured argv is the adapter's inspection argv plus the probe's
    // own additions, so the fork and no-persistence flags are the adapter's.
    const resumeIndex = proof.argv.indexOf("--resume");
    expect(resumeIndex >= 0).toBe(resumed);
    const argv = buildContextInspectionArgv(claudeCode, {
      model: "claude-sonnet-5-5",
      prompt: { explicit: true, text: proof.stagedPrompt },
      discovery: { extensions: false, skills: false },
      ...(resumed ? { resume: proof.argv[resumeIndex + 1] } : {}),
    });
    expect([
      ...argv,
      ...probeToolIsolation,
      ...probeToolIsolation,
      "--system-prompt",
      recallSystemPrompt,
    ]).toEqual(proof.argv);
    expect(argv).toContain("--no-session-persistence");
    expect(argv.includes("--fork-session")).toBe(resumed);
    // Exactly one replayed user frame in the whole recording, carrying the
    // complete staged prompt; no assistant frame exists anywhere.
    expect(proof.frames.filter((frame: { type: string }) => frame.type === "user")).toEqual([
      { type: "user", isReplay: true },
    ]);
    expect(proof.records.replayedUserMessage).toMatchObject({
      type: "user",
      isReplay: true,
      message: { role: "user", content: proof.stagedPrompt },
    });
    expect(proof.frames.some((frame: { type: string }) => frame.type === "assistant")).toBe(false);
    // The terminal result reports a clean zero-turn finish, and the copied
    // usage control response is exactly the committed accounting line.
    expect(proof.frames).toContainEqual({ type: "result", subtype: "success", num_turns: 0 });
    expect(proof.records.terminalResult).toMatchObject({ subtype: "success", num_turns: 0 });
    const usageLine = JSON.parse(read("claude-2.1.304", `${label}.native.ndjson`));
    expect(proof.records.usageControlResponse).toEqual(usageLine);
    expect(contextInspectionOf(usageLine.response.response)).toEqual(proof.result);
    for (const digest of Object.values(proof.recordDigests))
      expect(digest).toMatch(/^[0-9a-f]{64}$/);
  }
  // The resume probe is a true fork of the seed session, not the same one,
  // and it counts the recalled history the fresh probe does not have.
  const resumedId = resume.proof.argv[resume.proof.argv.indexOf("--resume") + 1];
  expect(resume.proof.records.terminalResult.session_id).not.toBe(resumedId);
  expect(resume.proof.records.terminalResult.session_id).not.toBe(
    fresh.proof.records.terminalResult.session_id,
  );
  expect(resume.proof.result.totalTokens).toBeGreaterThan(fresh.proof.result.totalTokens);
});

// The 0.165.0 compacted rows nest their content under `payload`, so the
// 0.163.0 row-level extractor no longer describes them. The new schema gets
// its own assertion; the earlier snapshots keep theirs.
// The pi 1.4.0 threshold compaction numbers, in JSON and RPC mode. The
// thresholds are lowered probe settings, so the counts are observations, not
// capacity claims.
test("pi-1.4.0 compaction carries the native before and after token counts", () => {
  const compactionOf = (directory: string, file: string) =>
    decoded(piCli, directory, file).filter(
      (event) => event.kind === "compaction" && event.state === "compacted",
    );
  expect(compactionOf("pi-1.4.0", "compaction.ndjson")).toEqual([
    {
      kind: "compaction",
      state: "compacted",
      trigger: "auto",
      tokensBefore: 77335,
      tokensAfter: 19994,
    },
  ]);
  expect(compactionOf("pi-1.4.0", "compaction-rpc.ndjson")).toEqual([
    {
      kind: "compaction",
      state: "compacted",
      trigger: "auto",
      tokensBefore: 77411,
      tokensAfter: 20135,
    },
  ]);
});

// The payload-nested compaction schema, every generation that has it
// (0.165.0, 0.171.0, 0.172.0, 0.173.0, 0.174.0 and 0.180.0), each with its own
// literal marker.
test.each([
  { directory: "codex-0.165.0", marker: "HERON-CODEX-420" },
  { directory: "codex-0.171.0", marker: "HERON-CODEX-1121" },
  { directory: "codex-0.172.0", marker: "HERON-CODEX-1202" },
  { directory: "codex-0.173.0", marker: "HERON-CODEX-1303" },
  { directory: "codex-0.174.0", marker: "HERON-CODEX-1404" },
  { directory: "codex-0.180.0", marker: "HERON-CODEX-1801" },
])(
  "$directory local store metadata reads the payload-nested compaction schema",
  ({ directory, marker }) => {
    const metadata = JSON.parse(read(directory, "native-store-metadata.snapshot.json"));
    expect(metadata).toMatchObject({
      standing: "local-agent-observed-metadata",
      completion: { payloadType: "item_completed", itemType: "ContextCompaction", atLeast: 2 },
      installedReplacement: { recordType: "compacted", type: "array", nonempty: true },
    });
    expect(metadata.compactedRows).toHaveLength(2);
    for (const row of metadata.compactedRows) {
      expect(row).toMatchObject({
        replacement_history_type: "array",
        replacement_history_nonempty: true,
        latest_token_usage_present: true,
        has_window_links: true,
      });
      expect(row.replacement_history_items).toBeGreaterThan(0);
    }
    expect(
      metadata.compactedRows.map((row: { window_number: number }) => row.window_number),
    ).toEqual([1, 2]);
    expect(metadata.limits).toContain(
      "large rows were truncated; complete replacement contents and window links were not inspected",
    );
    expect(textOf(decoded(codexCli, directory, "later-recall.ndjson"))).toBe(marker);
  },
);

// The 2.1.312 and later probes staged the same synthetic prompt shape
// with each refresh's own sentinel, and appended the tool isolation
// once.
const stagedAccountingPrompt420 =
  "Do not execute this staged synthetic task. PENDING-ONLY-420." +
  " Additional accounting data.".repeat(100);
const stagedAccountingPrompt442 =
  "Do not execute this staged synthetic task. PENDING-ONLY-442." +
  " Additional accounting data.".repeat(100);

test.each([
  ["claude-2.1.312", stagedAccountingPrompt420],
  ["claude-2.1.329", stagedAccountingPrompt442],
  ["claude-2.1.330", stagedAccountingPrompt442],
  ["claude-2.1.333", stagedAccountingPrompt442],
  ["claude-2.1.334", stagedAccountingPrompt442],
  ["claude-2.1.336", stagedAccountingPrompt442],
  ["claude-2.1.358", stagedAccountingPrompt442],
])(
  "%s accounting proofs stage the exact prompt without assistant execution",
  (directory, stagedPrompt) => {
    const proofOf = (label: string) => JSON.parse(read(directory, `${label}.proof.snapshot.json`));
    const fresh = { label: "accounting-fresh", resumed: false, proof: proofOf("accounting-fresh") };
    const resume = {
      label: "accounting-resume",
      resumed: true,
      proof: proofOf("accounting-resume"),
    };
    for (const { label, resumed, proof } of [fresh, resume]) {
      expect(proof.stagedPrompt).toBe(stagedPrompt);
      const resumeIndex = proof.argv.indexOf("--resume");
      expect(resumeIndex >= 0).toBe(resumed);
      const argv = buildContextInspectionArgv(claudeCode, {
        model: "claude-sonnet-5-5",
        prompt: { explicit: true, text: proof.stagedPrompt },
        discovery: { extensions: false, skills: false },
        ...(resumed ? { resume: proof.argv[resumeIndex + 1] } : {}),
      });
      expect([...argv, ...probeToolIsolation, "--system-prompt", recallSystemPrompt]).toEqual(
        proof.argv,
      );
      expect(argv).toContain("--no-session-persistence");
      expect(argv.includes("--fork-session")).toBe(resumed);
      // Exactly one replayed user frame in the whole recording, carrying the
      // complete staged prompt; no assistant frame exists anywhere.
      expect(proof.frames.filter((frame: { type: string }) => frame.type === "user")).toEqual([
        { type: "user", subtype: null, isReplay: true },
      ]);
      expect(proof.records.replayedUserMessage).toMatchObject({
        type: "user",
        isReplay: true,
        message: { role: "user", content: proof.stagedPrompt },
      });
      expect(proof.frames.some((frame: { type: string }) => frame.type === "assistant")).toBe(
        false,
      );
      // The terminal result reports a clean zero-turn finish, and the copied
      // usage control response is exactly the committed accounting line.
      expect(proof.frames).toContainEqual(
        expect.objectContaining({ type: "result", subtype: "success", num_turns: 0 }),
      );
      expect(proof.records.terminalResult).toMatchObject({
        type: "result",
        subtype: "success",
        num_turns: 0,
      });
      const usageLine = JSON.parse(read(directory, `${label}.native.ndjson`));
      expect(proof.records.usageControlResponse).toEqual(usageLine);
      expect(contextInspectionOf(usageLine.response.response)).toEqual(proof.result);
      for (const digest of Object.values(proof.recordDigests))
        expect(digest).toMatch(/^[0-9a-f]{64}$/);
    }
    // The resume probe is a true fork of the seed session, not the same one,
    // and it counts the recalled history the fresh probe does not have.
    const resumedId = resume.proof.argv[resume.proof.argv.indexOf("--resume") + 1];
    expect(resume.proof.records.terminalResult.session_id).not.toBe(resumedId);
    expect(resume.proof.records.terminalResult.session_id).not.toBe(
      fresh.proof.records.terminalResult.session_id,
    );
    expect(resume.proof.result.totalTokens).toBeGreaterThan(fresh.proof.result.totalTokens);
  },
);

test("Muse 1.4.4 terminal compaction items normalize the native counts", () => {
  const items: unknown[] = JSON.parse(read("muse-1.4.4-R5419.1", "compaction-items.snapshot.json"));
  const compactions = items.map(museCompactionOf).filter((item) => item !== null);
  expect(compactions).toHaveLength(1);
  expect(compactions[0]).toMatchObject({
    state: "compacted",
    trigger: "auto",
    tokensBefore: 170718,
    tokensAfter: 25861,
  });
});
