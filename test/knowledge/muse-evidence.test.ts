import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { decodeLine, freshDecodeState } from "../../src/execution/decode.js";
import type { HarnessEvent } from "../../src/execution/events.js";
import { type MuseCompaction, museViewPageOf } from "../../src/interpretation/muse-compaction.js";
import { detectQuestionBlock } from "../../src/interpretation/question.js";
import { claudeCode } from "../../src/knowledge/claude-code.js";
import { codexCli } from "../../src/knowledge/codex.js";
import { cursorCli } from "../../src/knowledge/cursor.js";
import { museCode } from "../../src/knowledge/muse.js";
import { piCli } from "../../src/knowledge/pi.js";

const read = (file: string, dir = "muse-1.4.1"): string =>
  readFileSync(new URL(`../fixtures/${dir}/${file}`, import.meta.url), "utf8");

const decoded = (file: string): HarnessEvent[] => {
  const state = freshDecodeState(null);
  return read(file)
    .trim()
    .split("\n")
    .flatMap((line) => decodeLine(museCode, line, state, "muse-spark-1.3-contributor"));
};

test("current Muse native compaction installs replacements and preserves later recall and failures", () => {
  const current = "muse-1.5.5-R11585.1";
  const records = JSON.parse(read("compaction-records.snapshot.json", current));
  // Session 01a2ab34-63b3 (2026-12-25, muse-spark-1.3): the async soft
  // candidate fires pre-turn and is superseded by the hard threshold; the
  // blocking path installs two replacements mid-turn; later rejected
  // replacements stay warnings the run survives (can_continue: true).
  for (const shape of [
    {
      kind: "context_compaction_candidate",
      trigger: "soft_threshold_async",
      timing: "pre_turn",
      status: "superseded",
    },
    {
      kind: "context_compaction_candidate",
      trigger: "hard_threshold_blocking",
      timing: "mid_turn",
      status: "succeeded",
    },
    {
      kind: "context_compaction_installed",
      trigger: "hard_threshold_blocking",
      timing: "mid_turn",
    },
    {
      kind: "context_compaction_fallback",
      trigger: "hard_threshold_blocking",
      timing: "mid_turn",
      severity: "warning",
      can_continue: true,
    },
  ]) {
    expect(records).toContainEqual(expect.objectContaining(shape));
  }
  expect(
    records.filter((record: { kind?: string }) => record.kind === "context_compaction_installed"),
  ).toHaveLength(2);
  // On 1.5.5 the fractions 0.07 / 0.09 resolve against 512,000 tokens, not
  // the catalog's 1,007,997 the 1.4.25 captures used; no capture shows what
  // produced that base (see the descriptor comment).
  const blocking = records.find(
    (record: { kind?: string; trigger?: string }) =>
      record.kind === "context_compaction_candidate" &&
      record.trigger === "hard_threshold_blocking",
  );
  expect(blocking.strategy).toMatchObject({
    strategy_id: "prefix-extension-freeform-checkpoint-with-suffix/v2",
    config_fingerprint:
      "prefix-extension-freeform-checkpoint-with-suffix/v2;base=summary-preserved-suffix/v1;soft=0.0700;hard=0.0900;calls=2",
    soft_threshold_tokens: 35840,
    hard_threshold_tokens: 46080,
  });
  const events = read("tool-history-recall.ndjson", current)
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(events).toContainEqual({ kind: "message", role: "assistant", text: "MARIGOLD-155" });
  expect(events.at(-1)).toMatchObject({ kind: "done", cause: "clean" });
  expect(read("build.txt", current).trim()).toBe("1.5.5-R11585.1");
});

test("the 1.4.25 prior anchor: native compaction installs replacements and preserves later recall and failures", () => {
  const current = "muse-1.4.25-R9361.1";
  const records = JSON.parse(read("compaction-records.snapshot.json", current));
  // Session 01a234b5-bc2a (2026-12-02): the blocking path still fires and
  // installs replacements mid-turn, and the async soft candidate still
  // fires pre-turn (status running, then superseded by the hard threshold).
  // A rejected replacement is still a warning the run survives
  // (can_continue: true); 1.4.2 killed the run on the equivalent
  // hard-threshold rejection. The strategy id moved to
  // prefix-extension-freeform-checkpoint-with-suffix/v2 (config fingerprint
  // names base=summary-preserved-suffix/v1).
  expect(records).toContainEqual(
    expect.objectContaining({
      kind: "context_compaction_candidate",
      trigger: "hard_threshold_blocking",
      timing: "mid_turn",
      status: "succeeded",
    }),
  );
  expect(records).toContainEqual(
    expect.objectContaining({
      kind: "context_compaction_installed",
      trigger: "hard_threshold_blocking",
      timing: "mid_turn",
    }),
  );
  expect(records).toContainEqual(
    expect.objectContaining({
      kind: "context_compaction_candidate",
      trigger: "soft_threshold_async",
      timing: "pre_turn",
      status: "superseded",
    }),
  );
  expect(records).toContainEqual(
    expect.objectContaining({
      kind: "context_compaction_fallback",
      trigger: "hard_threshold_blocking",
      severity: "warning",
      can_continue: true,
    }),
  );
  // Thresholds resolve against the effective context limit: 0.02 / 0.04
  // of the model catalog's 1,007,997-token window for
  // muse-spark-1.3-contributor, exactly as on 1.4.24. The same resolution
  // rule already appears in the 1.4.2 threshold-failure fixture against the
  // same 1,007,997 limit; the 1.4.2 tool-history captures resolved these
  // fractions to 10,240/20,480 instead, and no capture shows what produced
  // that 512,000 base (see the descriptor comment).
  const blocking = records.find(
    (record: { kind?: string; trigger?: string }) =>
      record.kind === "context_compaction_candidate" &&
      record.trigger === "hard_threshold_blocking",
  );
  expect(blocking.strategy).toMatchObject({
    strategy_id: "prefix-extension-freeform-checkpoint-with-suffix/v2",
    config_fingerprint:
      "prefix-extension-freeform-checkpoint-with-suffix/v2;base=summary-preserved-suffix/v1;soft=0.0200;hard=0.0400;calls=2",
    soft_threshold_tokens: 20159,
    hard_threshold_tokens: 40319,
  });
  const events = (file: string) =>
    read(file, current)
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
  expect(events("tool-history-recall.ndjson")).toContainEqual({
    kind: "message",
    role: "assistant",
    text: "MARIGOLD-1425B",
  });
  expect(events("tool-history-recall.ndjson").at(-1)).toMatchObject({
    kind: "done",
    cause: "clean",
  });
  expect(read("build.txt", current).trim()).toBe("1.4.25-R9361.1");
});

test("the 1.4.2 prior anchor: soft install, later recall, non-convergence and native threshold failure", () => {
  // Prior-anchor evidence (1.4.2, 2026-10-03): both trigger paths
  // installed replacements, a later process recalled the marker, a soft
  // non-convergence stayed a task failure, and a startup prompt past the
  // hard threshold stayed a native crash - the pre-1.4.24 behavior the
  // current anchor above moved off.
  const prior = "muse-1.4.2-R4684.1";
  const records = JSON.parse(read("tool-history-compaction-records.snapshot.json", prior));
  for (const trigger of ["hard_threshold_blocking", "soft_threshold_async"]) {
    expect(records).toContainEqual(
      expect.objectContaining({
        kind: "context_compaction_candidate",
        trigger,
        status: "succeeded",
      }),
    );
    expect(records).toContainEqual(
      expect.objectContaining({ kind: "context_compaction_installed", trigger }),
    );
  }
  expect(records).toContainEqual(
    expect.objectContaining({
      kind: "context_compaction_candidate",
      trigger: "soft_threshold_async",
      timing: "mid_turn",
      status: "succeeded",
    }),
  );
  const events = (file: string) =>
    read(file, prior)
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
  expect(events("tool-history-recall.ndjson")).toContainEqual({
    kind: "message",
    role: "assistant",
    text: "MARIGOLD-903",
  });
  expect(events("tool-history-recall.ndjson").at(-1)).toMatchObject({
    kind: "done",
    cause: "clean",
  });
  expect(events("tool-history-soft.ndjson").at(-1)).toMatchObject({
    kind: "done",
    cause: "failed",
    failure: { class: "task", retryable: false },
  });
  expect(events("tool-history-soft.ndjson").at(-1).failure.message).toContain("not converging");
  expect(events("tool-history-threshold.ndjson").at(-1)).toMatchObject({
    kind: "done",
    cause: "crash",
    failure: { class: "native", nativeExitCode: 1 },
  });
  expect(read("build.txt", prior).trim()).toBe("1.4.2-R4684.1");
});

test.each([
  ["muse-1.5.5-R11585.1", "1.5.5"],
  ["muse-1.4.25-R9361.1", "1.4.25"],
])(
  "MSP attachment on %s initializes and preserves the original missing-limit refusal",
  (dir, version) => {
    const lines = read("msp-missing-limit.ndjson", dir)
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(lines[0].result.serverInfo).toEqual({ name: "muse", version });
    expect(lines.find((line) => line.id === "pending").result).toEqual({
      approvals: [],
      userInputs: [],
    });
    expect(lines.find((line) => line.id === "view-0").error).toMatchObject({
      code: -32602,
      message: "invalid view/page params: missing field `limit`",
    });
  },
);

test("Muse's verification anchor has passing native capability and question captures", () => {
  const seven = JSON.parse(read("seven.snapshot.json", "muse-1.5.5-R11585.1"));
  expect(Object.keys(seven.results.muse)).toHaveLength(7);
  for (const [name, cell] of Object.entries(seven.results.muse)) {
    expect(cell).toMatchObject({ status: name === "session-cont(1proc)" ? "skip" : "pass" });
  }
  const questions = JSON.parse(read("questions.snapshot.json", "muse-1.5.5-R11585.1"));
  expect(questions.results.muse.status).toBe("pass");
  expect(questions.observations.muse).toEqual(museCode.escalation.observedOn);
  expect(questions.observations.muse.version).toBe(museCode.verifiedAgainst);
  expect(museCode.contextInspection).toBeNull();
  expect(museCode.nativeContextManagement).toEqual({
    kind: "auto-compaction",
    modes: ["headless-turn"],
  });
});

test("native Muse launch, streaming, tools and both kinds of resume still decode", () => {
  const message = (file: string, text: string): void => {
    expect(decoded(file)).toContainEqual(expect.objectContaining({ kind: "message", text }));
  };
  message("01.ndjson", "alpha");
  expect(decoded("02.ndjson").some((event) => event.kind === "token")).toBe(true);
  expect(decoded("03.ndjson").some((event) => event.kind === "tool")).toBe(true);
  message("04.ndjson", "OK");
  message("05.ndjson", "marlin");
  message("06.ndjson", "OK");
  expect(decoded("07.ndjson").some((event) => event.kind === "identity")).toBe(true);
  message("08.ndjson", "otter");
  const text = decoded("question.ndjson")
    .filter((event) => event.kind === "message")
    .map((event) => event.text)
    .join("\n");
  expect(detectQuestionBlock(text)).not.toBeNull();
});

test("Muse installed automatic compaction and a later process recalled the marker", () => {
  const records = JSON.parse(read("compaction-records.json"));
  expect(records).toContainEqual(
    expect.objectContaining({
      kind: "context_compaction_candidate",
      trigger: "hard_threshold_blocking",
      status: "succeeded",
    }),
  );
  expect(records).toContainEqual(
    expect.objectContaining({
      kind: "context_compaction_candidate",
      trigger: "soft_threshold_async",
      status: "succeeded",
    }),
  );
  expect(records).toContainEqual(
    expect.objectContaining({
      kind: "context_compaction_installed",
      trigger: "soft_threshold_async",
    }),
  );
  const events = read("post-compaction.ndjson")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(events).toContainEqual({ kind: "message", role: "assistant", text: "MARIGOLD-742" });
  expect(events.at(-1)).toMatchObject({ kind: "done", cause: "clean", exitCode: 0 });
});

test("the approval observer's MSP helper answers on the verified Muse", () => {
  const [initialize] = read("msp-missing-limit.ndjson", "muse-1.5.5-R11585.1")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(initialize.result.serverInfo).toEqual({ name: "muse", version: museCode.verifiedAgainst });
});

test("only muse declares a pending-approval observer (issue #179)", () => {
  // muse exec omits pending approvals from stdout, so the runner observes
  // them through the read-only MSP listPending operation. No other
  // harness needs (or has) that channel.
  expect(museCode.approvalObserver).toBe("msp-list-pending");
  expect(claudeCode.approvalObserver).toBeUndefined();
  expect(codexCli.approvalObserver).toBeUndefined();
  expect(piCli.approvalObserver).toBeUndefined();
  expect(cursorCli.approvalObserver).toBeUndefined();
});

test("native compaction failure remains a failure, not successful accounting", () => {
  // 1.1.1 recorded a rejected hard-threshold replacement; 1.3.0 installed one
  // at the same thresholds, and 1.4.1 re-observes the rejection live (its
  // compaction-records.json carries candidate rejected + fallback), so the
  // 1.1.1 record stays the oldest fallback evidence.
  const records = JSON.parse(read("compaction-records.json", "muse-1.1.1"));
  expect(records).toContainEqual(
    expect.objectContaining({
      kind: "context_compaction_candidate",
      trigger: "hard_threshold_blocking",
      status: "rejected",
    }),
  );
  expect(records).toContainEqual(
    expect.objectContaining({
      kind: "context_compaction_fallback",
      can_continue: false,
      reason: "hard_threshold_failed",
    }),
  );
});

test.each([
  // 1.5.5: 0.002 of a 512,000 base; 1.4.25: 0.002 of 1,007,997.
  ["muse-1.5.5-R11585.1", "29101 reaches hard threshold 1024"],
  ["muse-1.4.25-R9361.1", "25694 reaches hard threshold 2015"],
])("a threshold the startup prompt already exceeds stays a native failure (%s)", (dir, numbers) => {
  const events = read("threshold-failure.ndjson", dir)
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(events).toContainEqual(
    expect.objectContaining({ kind: "failure", class: "native", nativeExitCode: 1 }),
  );
  expect(events.some((event) => event.kind === "message")).toBe(false);
  expect(events.at(-1)).toMatchObject({ kind: "done", cause: "crash" });
  expect(events.at(-1).failure.message).toContain("reaches hard threshold");
  expect(events.at(-1).failure.message).toContain(numbers);
  // The text still names the catalog limit on both anchors.
  expect(events.at(-1).failure.message).toContain("model catalog context limit (1007997)");
});

// Latest-harness compatibility validation, updated 2026-12-25 against
// build 1.5.5-R11585.1. Historical Muse tests above stay on 1.4.1 by
// default; the 1.4.25, 1.4.24 and 1.4.2 prior anchors remain in their own
// directories. The seven files are the 1.5.5 fixtures `bun run
// smoke:seven` produced (2026-12-25, muse-spark-1.3); their snapshot says
// every cell is pass (session-cont(1proc) is the intentional skip for
// `sessionMode: null`).

const CURRENT = "muse-1.5.5-R11585.1";
const PRIOR = "muse-1.4.25-R9361.1";
/** The model each anchor's smoke runs selected. */
const anchorModel = (dir: string): string =>
  dir === PRIOR ? "muse-spark-1.3-contributor" : "muse-spark-1.3";
const decodedCurrent = (file: string, dir = CURRENT): HarnessEvent[] => {
  const state = freshDecodeState(null, "muse");
  return read(file, dir)
    .trim()
    .split("\n")
    .flatMap((line) => decodeLine(museCode, line, state, anchorModel(dir)));
};
const identityOf = (file: string, dir = CURRENT): Extract<HarnessEvent, { kind: "identity" }> => {
  const identity = decodedCurrent(file, dir).find(
    (event): event is Extract<HarnessEvent, { kind: "identity" }> => event.kind === "identity",
  );
  if (identity === undefined) throw new Error(`no identity in ${file}`);
  return identity;
};
const messageText = (file: string, dir = CURRENT): string | null => {
  const message = decodedCurrent(file, dir).find(
    (event): event is Extract<HarnessEvent, { kind: "message" }> => event.kind === "message",
  );
  return message?.text ?? null;
};

test("the 1.4.25 prior anchor: seven captures decode to the named turn outcomes", () => {
  // single-turn: the run produces a token "alpha" and a final assistant
  // message of "alpha". The decoder emits identity once (no requestedId,
  // first session record), then the run_output_delta text and the
  // run_terminal message.
  const single = decodedCurrent("seven-01.ndjson", PRIOR);
  expect(identityOf("seven-01.ndjson", PRIOR).sessionId).toBe(
    "01a234aa-1317-7282-a7aa-c8cbb405ec75",
  );
  expect(single).toContainEqual(expect.objectContaining({ kind: "token", text: "alpha" }));
  expect(single).toContainEqual(
    expect.objectContaining({ kind: "message", role: "assistant", text: "alpha" }),
  );

  // streaming: the model counts from one to three and the run emits
  // run_output_delta tokens that join to "one two three" plus the
  // terminal message with the same text.
  const streaming = decodedCurrent("seven-03.ndjson", PRIOR);
  expect(
    streaming
      .filter((event): event is Extract<HarnessEvent, { kind: "token" }> => event.kind === "token")
      .map((event) => event.text)
      .join(""),
  ).toBe("one two three");
  expect(streaming).toContainEqual(
    expect.objectContaining({ kind: "message", role: "assistant", text: "one two three" }),
  );

  // tool-use: one bash tool event plus the assistant message reporting
  // its output.
  const toolUse = decodedCurrent("seven-05.ndjson", PRIOR);
  expect(toolUse).toContainEqual(expect.objectContaining({ kind: "tool", name: "bash" }));
  expect(messageText("seven-05.ndjson", PRIOR)).toBe("Output: `seventest`");

  // resume-continuity: seven-09's session id is the one seven-07
  // announced. The current fixture encodes the resumption via
  // `run.model.configured.source: "replay"`, which the decoder drops as
  // a non-identity record - the resumption surfaces only as the
  // repeated session id and the resumed message.
  expect(identityOf("seven-09.ndjson", PRIOR).sessionId).toBe(
    identityOf("seven-07.ndjson", PRIOR).sessionId,
  );
  expect(messageText("seven-09.ndjson", PRIOR)).toBe("marlin");

  // kill-and-resume: seven-11, seven-13 and seven-15 share the killed
  // session id. seven-13 is the captured kill at 2 events: the decoder
  // sees only the session start, so a non-converging turn is non-
  // converging in the decoded events - no token, no message, no done.
  const killedSession = identityOf("seven-11.ndjson", PRIOR).sessionId;
  expect(identityOf("seven-13.ndjson", PRIOR).sessionId).toBe(killedSession);
  expect(identityOf("seven-15.ndjson", PRIOR).sessionId).toBe(killedSession);
  const killed = decodedCurrent("seven-13.ndjson", PRIOR);
  expect(killed.some((event) => event.kind === "token")).toBe(false);
  expect(killed.some((event) => event.kind === "message")).toBe(false);
  expect(killed.some((event) => event.kind === "error")).toBe(false);
  expect(messageText("seven-15.ndjson", PRIOR)).toBe("otter");
});

test("the 1.4.25 prior anchor: native question is detected from the assistant turn", () => {
  // The 1.4.25 question stream still ends in a terminal record with the
  // hcn-question block as the run's full text, so detectQuestionBlock
  // must pick it out. The tool use includes `bash`; the capture ran on
  // muse-spark-1.3-contributor.
  const question = decodedCurrent("question.ndjson", PRIOR);
  expect(question).toContainEqual(expect.objectContaining({ kind: "tool", name: "bash" }));
  const text = question
    .filter(
      (event): event is Extract<HarnessEvent, { kind: "message" }> => event.kind === "message",
    )
    .map((event) => event.text)
    .join("\n");
  const block = detectQuestionBlock(text);
  expect(block).not.toBeNull();
  if (block === null || !("block" in block)) throw new Error("Missing current native question");
  expect(typeof block.block.question).toBe("string");
  // Independent check: the question's text starts with the staging vs
  // production conflict the prompt staged, and the options list is
  // exactly the two environments.
  expect(block.block.question).toContain("environment");
  expect(block.block.options).toEqual(["staging", "production"]);
  // The decoded identity echoes the current descriptor's observedOn, not
  // the capture run's: decoding an older capture reports today's anchor.
  expect(identityOf("question.ndjson", PRIOR).capabilities.escalation).toMatchObject({
    source: "runtime-verified",
    confidence: "high",
    observedOn: museCode.escalation.observedOn,
  });
});

test("the 1.4.2 HCN helper replays the 13 ordered outcomes through the current MSP adapter", () => {
  // Prior-anchor fold evidence (1.4.2, 2026-10-03): the live helper's
  // view pages carried 13 terminal compaction outcomes. On 1.4.24 the
  // live view read fails instead (see the 1.4.24 helper test below).
  const summary = JSON.parse(read("hcn-observer-summary.snapshot.json", "muse-1.4.2-R4684.1"));
  const seen = new Set<string>();
  const observed: MuseCompaction[] = [];
  for (const line of read("hcn-helper.ndjson", "muse-1.4.2-R4684.1").trim().split("\n")) {
    const response = JSON.parse(line);
    const page = museViewPageOf(response.result);
    for (const compaction of page?.compactions ?? []) {
      if (seen.has(compaction.itemId)) continue;
      seen.add(compaction.itemId);
      observed.push(compaction);
    }
  }
  expect(summary).toMatchObject({
    sessionId: "b5f7fa80-a473-48fa-ad5a-8fc7a782cb6e",
    blocked: 0,
    unavailable: 0,
    incompatible: [],
  });
  expect(observed).toHaveLength(13);
  expect(observed).toEqual(summary.compactions);
  expect(
    observed.reduce((counts: Record<string, number>, event) => {
      counts[event.state] = (counts[event.state] ?? 0) + 1;
      return counts;
    }, {}),
  ).toEqual({ compacted: 7, noop: 3, failed: 2, aborted: 1 });
});

test("the 1.4.24 prior anchor: the live helper folds no compactions because every view page fails while the session is held", () => {
  // Issue #491 (2026-11-20): on 1.4.24 every live `view/page` reply during
  // a held session is a -32603 "view range read failed" error, so the
  // observer reports nothing even while the durable log records
  // candidates and installs. Kept as prior-anchor evidence beside the
  // 1.4.25 helper test below, where the compacting case still fails.
  const replies = read("hcn-helper.ndjson", "muse-1.4.24-R9131.1")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const views = replies.filter((reply) => typeof reply.id === "string" && reply.id.startsWith("v"));
  expect(views.length).toBeGreaterThan(0);
  for (const view of views) {
    expect(view.error).toMatchObject({ code: -32603, message: "view range read failed" });
  }
  const compactions: MuseCompaction[] = [];
  for (const view of views) {
    const page = museViewPageOf(view.result);
    if (page !== null) compactions.push(...page.compactions);
  }
  expect(compactions).toEqual([]);
});

test("the 1.4.24 prior anchor: the view still carries the terminal compaction item once the session ends", () => {
  // A `muse serve` started after the compacting session ended pages the
  // last terminal compaction item fine on 1.4.24: the view source still
  // exists, it is the live held-session read that fails. The item is the
  // mid-turn no_progress_exhausted failure from the read turn; successful
  // installs collapse out of the rebuilt view projection.
  const replies = read("msp-view-posthoc.ndjson", "muse-1.4.24-R9131.1")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const page = museViewPageOf(replies.find((reply) => reply.id === "view-0").result);
  expect(page).not.toBeNull();
  expect(page?.compactions).toEqual([
    {
      itemId: "01a1fc19-3bde-7f60-9abe-f7b23ef77706",
      state: "failed",
      trigger: "auto",
      tokensBefore: 86317,
      detail: "no_progress_exhausted",
    },
  ]);
});

test("the 1.4.25 prior anchor: the live helper folds no compactions during a compacting turn", () => {
  // The #494 behavior persists on 1.4.25 in the compacting case: while
  // the read turn ran at 0.02/0.04 with compaction in flight, all 60
  // consecutive live `view/page` replies are -32603 "view range read
  // failed" errors naming the held session, so the observer folds
  // nothing (fixture hcn-helper.ndjson, session 01a234b5-bc2a).
  const replies = read("hcn-helper.ndjson", PRIOR)
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const views = replies.filter((reply) => typeof reply.id === "string" && reply.id.startsWith("v"));
  expect(views.length).toBe(60);
  for (const view of views) {
    expect(view.error).toMatchObject({ code: -32603, message: "view range read failed" });
    expect(view.error.data).toMatchObject({
      sessionId: "01a234b5-bc2a-7eb0-8c34-a1c64d3020fc",
    });
  }
  const compactions: MuseCompaction[] = [];
  for (const view of views) {
    const page = museViewPageOf(view.result);
    if (page !== null) compactions.push(...page.compactions);
  }
  expect(compactions).toEqual([]);
});

test("the 1.4.25 prior anchor: the view carries the failed terminal compaction pairs once the session ends", () => {
  // A `muse serve` started after the compacting read turn pages the view
  // successfully on 1.4.25: the projection carries this session's two
  // failed compaction pairs (inProgress plus terminal failed). The two
  // successful installs from the same turn do not appear: an install
  // moves the boundary the no-cursor read starts from, so only
  // post-boundary terminal items page out.
  const replies = read("msp-view-posthoc.ndjson", PRIOR)
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const page = museViewPageOf(replies.find((reply) => reply.id === "view-0").result);
  expect(page).not.toBeNull();
  expect(page?.compactions).toEqual([
    {
      itemId: "01a234b6-b64c-71a1-aad8-696625c2d40a",
      state: "failed",
      trigger: "auto",
      tokensBefore: 52521,
      detail: "no_progress_exhausted",
    },
    {
      itemId: "01a234b6-c7af-71e3-817f-f029cfa55d95",
      state: "failed",
      trigger: "auto",
      tokensBefore: 85787,
      detail: "no_progress_exhausted",
    },
  ]);
});

test("the 1.4.25 prior anchor: the held resumed session serves the view and the observer folds the prior failures late", () => {
  // New on 1.4.25: a held resumed session whose last compaction
  // installed a replacement answers the live `view/page` read, and the
  // observer folds the post-boundary terminal items into the live event
  // stream. The recall turn (tool-history-recall.ndjson) emits the read
  // turn's two failed compactions as mid-turn `compaction` events -
  // before the recalled MARIGOLD-1425B token - while the descriptor's
  // compactionReporting stays null: the signal is late (a prior
  // process's compactions), failure-biased, and silent exactly while a
  // compaction runs, so it cannot observe an actual compaction.
  const events = read("tool-history-recall.ndjson", PRIOR)
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const compactionIndex = events.findIndex((event) => event.kind === "compaction");
  const messageIndex = events.findIndex((event) => event.kind === "message");
  expect(compactionIndex).toBeGreaterThan(-1);
  expect(messageIndex).toBeGreaterThan(compactionIndex);
  expect(events.filter((event) => event.kind === "compaction")).toEqual([
    {
      kind: "compaction",
      state: "failed",
      trigger: "auto",
      tokensBefore: 52521,
      detail: "no_progress_exhausted",
    },
    {
      kind: "compaction",
      state: "failed",
      trigger: "auto",
      tokensBefore: 85787,
      detail: "no_progress_exhausted",
    },
  ]);
  expect(museCode.compactionReporting).toBeNull();
});

test("current 1.5.5 seven captures decode to the named turn outcomes", () => {
  const single = decodedCurrent("seven-01.ndjson");
  expect(identityOf("seven-01.ndjson").sessionId).toBe("01a2ab33-0696-7f11-a83b-a0ef1a9ca001");
  expect(single).toContainEqual(expect.objectContaining({ kind: "token", text: "alpha" }));
  expect(single).toContainEqual(
    expect.objectContaining({ kind: "message", role: "assistant", text: "alpha" }),
  );
  const streaming = decodedCurrent("seven-03.ndjson");
  expect(
    streaming
      .filter((event): event is Extract<HarnessEvent, { kind: "token" }> => event.kind === "token")
      .map((event) => event.text)
      .join(""),
  ).toBe("one two three");
  const toolUse = decodedCurrent("seven-05.ndjson");
  expect(toolUse).toContainEqual(expect.objectContaining({ kind: "tool", name: "bash" }));
  expect(toolUse.some((event) => event.kind === "tool-result")).toBe(true);
  expect(messageText("seven-05.ndjson")).toBe(
    "The output is `seventest`:\n\n```\necho seventest\nseventest\n```",
  );
  expect(identityOf("seven-09.ndjson").sessionId).toBe(identityOf("seven-07.ndjson").sessionId);
  expect(messageText("seven-09.ndjson")).toBe("marlin");
  const killedSession = identityOf("seven-11.ndjson").sessionId;
  expect(identityOf("seven-13.ndjson").sessionId).toBe(killedSession);
  expect(identityOf("seven-15.ndjson").sessionId).toBe(killedSession);
  const killed = decodedCurrent("seven-13.ndjson");
  expect(killed.some((event) => event.kind === "token")).toBe(false);
  expect(killed.some((event) => event.kind === "message")).toBe(false);
  expect(killed.some((event) => event.kind === "error")).toBe(false);
  expect(messageText("seven-15.ndjson")).toBe("otter");
});

test("the current 1.5.5 native question is detected from the assistant turn", () => {
  const question = decodedCurrent("question.ndjson");
  expect(question).toContainEqual(expect.objectContaining({ kind: "tool", name: "bash" }));
  const text = question
    .filter(
      (event): event is Extract<HarnessEvent, { kind: "message" }> => event.kind === "message",
    )
    .map((event) => event.text)
    .join("\n");
  const block = detectQuestionBlock(text);
  if (block === null || !("block" in block)) throw new Error("Missing current native question");
  expect(block.block.question).toContain("environment");
  expect(block.block.options).toEqual(["staging", "production"]);
  expect(identityOf("question.ndjson").capabilities.escalation).toMatchObject({
    source: "runtime-verified",
    confidence: "high",
    observedOn: { harness: "muse", model: "muse-spark-1.3", version: "1.5.5" },
  });
});

test("the 1.5.5 live helper folds no compactions while the session is held", () => {
  // Every live `view/page` reply during the compacting read turn (0.07 /
  // 0.09) is the -32603 "view range read failed" error naming the held
  // session, so the observer folds nothing.
  const replies = read("hcn-helper.ndjson", CURRENT)
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const views = replies.filter((reply) => typeof reply.id === "string" && reply.id.startsWith("v"));
  expect(views.length).toBe(57);
  for (const view of views) {
    expect(view.error).toMatchObject({ code: -32603, message: "view range read failed" });
    expect(view.error.data).toMatchObject({ sessionId: "01a2ab34-63b3-7d82-8924-83774cc58b51" });
  }
  expect(views.flatMap((view) => museViewPageOf(view.result)?.compactions ?? [])).toEqual([]);
});

test("the 1.5.5 view carries the six failed terminal compaction pairs once the session ends", () => {
  // A `muse serve` started after the session ended pages the view. The two
  // successful installs do not appear; the six later failures do.
  const replies = read("msp-view-posthoc.ndjson", CURRENT)
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const page = museViewPageOf(replies.find((reply) => reply.id === "view-0").result);
  expect(
    page?.compactions.map((compaction) => [compaction.state, compaction.tokensBefore]),
  ).toEqual([
    ["failed", 50514],
    ["failed", 59013],
    ["failed", 67842],
    ["failed", 76101],
    ["failed", 85519],
    ["failed", 94098],
  ]);
  for (const compaction of page?.compactions ?? []) {
    expect(compaction).toMatchObject({ trigger: "auto", detail: "no_progress_exhausted" });
  }
});

test("the 1.5.5 later recall folds no compaction: the held resumed view read fails too", () => {
  // 1.4.25 served the view to a held resumed session that had installed a
  // replacement and folded the prior failures late. On 1.5.5 that read
  // fails like every other held read (recall-helper.ndjson: the helper of a
  // second recall turn on the same session), so the recall stream holds no
  // compaction event, and compactionReporting stays null.
  const helper = read("recall-helper.ndjson", CURRENT)
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const views = helper.filter((reply) => typeof reply.id === "string" && reply.id.startsWith("v"));
  expect(views.length).toBe(8);
  for (const view of views) {
    expect(view.error).toMatchObject({ code: -32603, message: "view range read failed" });
    expect(view.error.data).toMatchObject({ sessionId: "01a2ab34-63b3-7d82-8924-83774cc58b51" });
  }
  const records = JSON.parse(read("compaction-records.snapshot.json", CURRENT));
  expect(
    records.some((record: { kind?: string }) => record.kind === "context_compaction_installed"),
  ).toBe(true);
  const events = read("tool-history-recall.ndjson", CURRENT)
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(events.some((event) => event.kind === "compaction")).toBe(false);
  expect(events).toContainEqual({ kind: "message", role: "assistant", text: "MARIGOLD-155" });
  expect(museCode.compactionReporting).toBeNull();
});
