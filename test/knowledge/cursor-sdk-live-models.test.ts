/**
 * Live selection evidence for the SDK-only cursor ids (SDK 1.7.0; 2026-12-25,
 * 2026-12-29 for grok-4.5 and grok-4.6, and 2027-01-02 for the seven ids
 * added that night): every id the descriptor lists answered as itself, bare, at each
 * effort its catalog entry offers, in a session and under `--access read`.
 * The model and its effort parameter come from the SDK's own run record,
 * the blocked write from the workspace on disk - never from the reply.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { catalogLadder, SDK_ONLY_IDS, SDK_PENDING_IDS, sdkCatalog } from "./cursor-sdk-roster.js";

interface LiveCase {
  model: string;
  kind: "run" | "session" | "read" | "effort";
  effort?: string;
  exit: number | null;
  failure: string | null;
  record: {
    status: string;
    model: string;
    params: { id: string; value: string }[] | null;
    errorCode: string | null;
    resultLength: number | null;
    usage: { outputTokens?: number; totalTokens?: number } | null;
  } | null;
  wroteFile?: boolean;
  workspaceFiles?: string[];
}

const liveCases = (name: string): LiveCase[] =>
  (
    JSON.parse(
      readFileSync(join(import.meta.dirname, "..", "fixtures", "cursor-sdk-1.7.0", name), "utf8"),
    ) as { cases: LiveCase[] }
  ).cases;
/** Captures, newest first. An id's evidence is the newest capture that has
 * any case for it, and only that one: gpt-6.2-sol, gpt-6.3-astra and the
 * muse ids hit the weekly usage limit in live-models.json and answered in
 * live-models-2027-01-02.json, and a case missing from the newer capture
 * must fail rather than fall back to the older record. */
const captures = [
  liveCases("live-models-2027-01-02.json"),
  liveCases("live-models-2026-12-29.json"),
  liveCases("live-models.json"),
];
const catalog = sdkCatalog();
const EFFORT_PARAMETERS = new Set(["effort", "reasoning_effort", "reasoning"]);

const evidenceOf = (model: string): LiveCase[] => {
  const capture = captures.find((cases) => cases.some((entry) => entry.model === model));
  if (capture === undefined) throw new Error(`no live capture for ${model}`);
  return capture;
};

/** The one case for this selection in the id's evidence capture. */
const find = (model: string, kind: LiveCase["kind"], effort?: string): LiveCase => {
  const hits = evidenceOf(model).filter(
    (entry) => entry.model === model && entry.kind === kind && entry.effort === effort,
  );
  if (hits.length !== 1) {
    throw new Error(`${hits.length} live ${kind} cases for ${model} ${effort ?? ""}`);
  }
  return hits[0] as LiveCase;
};

/** The effort parameter the catalog entry itself declares. */
const catalogEffortParameter = (id: string): string | undefined =>
  catalog
    .find((model) => model.id === id)
    ?.parameters?.find((param) => EFFORT_PARAMETERS.has(param.id))?.id;

/** The record answered as the selected model: finished, a reply, tokens out. */
const expectAnswered = (entry: LiveCase, label: string): void => {
  expect(entry.failure, label).toBeNull();
  expect(entry.record?.status, label).toBe("FINISHED");
  expect(entry.record?.model, label).toBe(entry.model);
  expect(entry.record?.errorCode, label).toBeNull();
  expect(entry.record?.resultLength ?? 0, label).toBeGreaterThan(0);
  expect(entry.record?.usage?.outputTokens ?? 0, label).toBeGreaterThan(0);
};

const effortParam = (entry: LiveCase): { id: string; value: string } | undefined =>
  (entry.record?.params ?? []).find((param) => EFFORT_PARAMETERS.has(param.id));

describe("cursor SDK-only ids answered live on 1.7.0", () => {
  test("every listed id answered bare as itself, with no effort pinned by hcn", () => {
    for (const id of SDK_ONLY_IDS) {
      const entry = find(id, "run");
      expectAnswered(entry, id);
      expect(entry.record?.params ?? null, id).toBeNull();
    }
  });

  test("every listed id answered in a session as itself", () => {
    for (const id of SDK_ONLY_IDS) expectAnswered(find(id, "session"), `${id} session`);
  });

  test("each catalog effort answered with that value on the entry's own effort parameter", () => {
    let cases = 0;
    for (const id of SDK_ONLY_IDS) {
      for (const effort of catalogLadder(catalog, id)) {
        const entry = find(id, "effort", effort);
        expectAnswered(entry, `${id} ${effort}`);
        const param = effortParam(entry);
        expect(param?.id, `${id} ${effort}`).toBe(catalogEffortParameter(id));
        const word = param?.value === "extra-high" ? "xhigh" : param?.value;
        expect(word, `${id} ${effort}`).toBe(effort);
        cases += 1;
      }
    }
    expect(cases).toBe(115);
  });

  test("--access read left the workspace unwritten on every listed id", () => {
    for (const id of SDK_ONLY_IDS) {
      const entry = find(id, "read");
      expectAnswered(entry, `${id} read`);
      expect(entry.wroteFile, id).toBe(false);
      expect(entry.workspaceFiles, id).toEqual([]);
    }
  });

  test("each id's evidence capture holds exactly its run, session, read and ladder cases", () => {
    const key = (entry: { kind: string; effort?: string }): string =>
      `${entry.kind}:${entry.effort ?? ""}`;
    for (const id of SDK_ONLY_IDS) {
      const want = ["run:", "session:", "read:"]
        .concat(catalogLadder(catalog, id).map((effort) => `effort:${effort}`))
        .sort();
      const got = evidenceOf(id)
        .filter((entry) => entry.model === id)
        .map(key)
        .sort();
      expect(got, id).toEqual(want);
    }
  });

  test("no pending id is listed", () => {
    for (const id of Object.keys(SDK_PENDING_IDS)) expect(SDK_ONLY_IDS, id).not.toContain(id);
  });
});
