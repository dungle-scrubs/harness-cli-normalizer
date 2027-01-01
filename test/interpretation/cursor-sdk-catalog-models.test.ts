/**
 * The SDK-only cursor ids from the 1.7.0 catalog capture, at every layer
 * that decides a selection: hcn's vocabulary (curated or refused), the
 * effort row (each catalog effort resolves, every other effort refuses),
 * and the worker's catalog mapper (the slug lands on the entry's own
 * effort parameter with the catalog's wire value). The ladders come from
 * the capture itself, never from the descriptor.
 */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { resolveCursorSdkModel } from "../../src/interpretation/cursor-sdk.js";
import { ArgvRefusalError } from "../../src/interpretation/refusal.js";
import {
  resolveEffortSlug,
  resolveModel,
  validateModel,
} from "../../src/interpretation/vocabulary.js";
import { cursorCli } from "../../src/knowledge/cursor.js";
import {
  catalogLadder,
  SDK_ONLY_IDS,
  SDK_PENDING_IDS,
  sdkCatalog,
} from "../knowledge/cursor-sdk-roster.js";

const catalog = sdkCatalog();
const HCN_EFFORTS = cursorCli.vocabulary.efforts;
const skipped = (
  JSON.parse(
    readFileSync(new URL("../../scripts/skipped-models.json", import.meta.url), "utf8"),
  ) as Record<string, Record<string, string>>
).cursor as Record<string, string>;

/** The catalog wire value for one hcn effort word on one entry. */
const wireValue = (id: string, effort: string): { id: string; value: string } => {
  const entry = catalog.find((model) => model.id === id);
  for (const parameter of entry?.parameters ?? []) {
    for (const candidate of parameter.values) {
      const word = candidate.value === "extra-high" ? "xhigh" : candidate.value;
      if (word === effort && ["effort", "reasoning_effort", "reasoning"].includes(parameter.id)) {
        return { id: parameter.id, value: candidate.value };
      }
    }
  }
  throw new Error(`${id} has no ${effort}`);
};

const refusal = (thunk: () => unknown): ArgvRefusalError => {
  try {
    thunk();
  } catch (error) {
    if (error instanceof ArgvRefusalError) return error;
    throw error;
  }
  throw new Error("expected a refusal");
};

describe("cursor SDK catalog ids (1.7.0 capture)", () => {
  test("every catalog id is curated, deliberately skipped, or pending a live selection", () => {
    const refused = catalog
      .map((entry) => entry.id)
      .filter((id) => !resolveModel(cursorCli, id).curated && !Object.hasOwn(skipped, id));
    expect(refused.sort()).toEqual(Object.keys(SDK_PENDING_IDS).sort());
  });

  test("a pending or skipped catalog id refuses, bare and at any effort", () => {
    for (const id of [...Object.keys(SDK_PENDING_IDS), "composer-2"]) {
      expect(validateModel(cursorCli, id).ok, id).toBe(false);
      expect(refusal(() => resolveEffortSlug(cursorCli, id, undefined)).issue, id).toBe(
        "unknown-model",
      );
      expect(refusal(() => resolveEffortSlug(cursorCli, id, "high")).issue, id).toBe(
        "unknown-model",
      );
    }
    expect(Object.hasOwn(skipped, "composer-2")).toBe(true);
  });

  test("every SDK-only id validates as a model", () => {
    for (const id of SDK_ONLY_IDS)
      expect(validateModel(cursorCli, id), id).toEqual({ ok: true, id });
  });

  test("each id's effort row is exactly its catalog ladder", () => {
    const rows = cursorCli.vocabulary.effortSlugs ?? {};
    for (const id of SDK_ONLY_IDS) {
      const ladder = catalogLadder(catalog, id);
      if (ladder.length === 0) {
        expect(rows[id], id).toBeUndefined();
        continue;
      }
      expect(Object.keys(rows[id] ?? {}).sort(), id).toEqual([...ladder].sort());
    }
  });

  test("each catalog effort resolves through the row and lands on the entry's effort parameter", () => {
    let cases = 0;
    for (const id of SDK_ONLY_IDS) {
      for (const effort of catalogLadder(catalog, id)) {
        const slug = resolveEffortSlug(cursorCli, id, effort);
        expect(slug, `${id} ${effort}`).toBe(`${id}-${effort}`);
        // The slug on its own also names that tier.
        expect(resolveEffortSlug(cursorCli, slug, undefined), slug).toBe(slug);
        expect(resolveEffortSlug(cursorCli, slug, effort), slug).toBe(slug);
        const want = wireValue(id, effort);
        for (const selection of [
          resolveCursorSdkModel(catalog, slug),
          resolveCursorSdkModel(catalog, slug, effort),
          resolveCursorSdkModel(catalog, id, effort),
        ]) {
          expect(selection.id, slug).toBe(id);
          expect(selection.params, slug).toContainEqual(want);
          // One value per parameter: the effort is never doubled.
          const ids = (selection.params ?? []).map((param) => param.id);
          expect(new Set(ids).size, slug).toBe(ids.length);
        }
        cases += 1;
      }
    }
    expect(cases).toBe(115);
  });

  test("an effort the catalog does not offer refuses before any spawn", () => {
    for (const id of SDK_ONLY_IDS) {
      const ladder = catalogLadder(catalog, id);
      for (const effort of HCN_EFFORTS.filter((word) => !ladder.includes(word))) {
        const error = refusal(() => resolveEffortSlug(cursorCli, id, effort));
        expect(error.issue, `${id} ${effort}`).toBe("unknown-effort");
        expect([...error.supported].sort(), `${id} ${effort}`).toEqual([...ladder].sort());
      }
    }
    // Pinned to the cases a reader checks by hand: Opus 4.6 has no xhigh,
    // and claude-haiku-4-5 has no effort parameter at all.
    expect(
      refusal(() => resolveEffortSlug(cursorCli, "claude-opus-4-6", "xhigh")).message,
    ).toContain("claude-opus-4-6 offers no xhigh");
    expect(
      refusal(() => resolveEffortSlug(cursorCli, "claude-haiku-4-5", "low")).supported,
    ).toEqual([]);
    // grok-4.5 stops at high; grok-4.6 reaches xhigh but not max.
    expect(refusal(() => resolveEffortSlug(cursorCli, "grok-4.5", "xhigh")).supported).toEqual([
      "low",
      "medium",
      "high",
    ]);
    expect(refusal(() => resolveEffortSlug(cursorCli, "grok-4.6", "max")).issue).toBe(
      "unknown-effort",
    );
    // The 2027-01-02 ids: the 5.6 Claude and GPT ladders start at low, the
    // muse ones at minimal, and aws-bedrock-ergo-1-0 has no effort at all.
    expect(
      refusal(() => resolveEffortSlug(cursorCli, "claude-opus-5-6", "none")).supported,
    ).toEqual(["low", "medium", "high", "xhigh", "max"]);
    expect(refusal(() => resolveEffortSlug(cursorCli, "gpt-6.3-astra", "minimal")).issue).toBe(
      "unknown-effort",
    );
    expect(
      refusal(() => resolveEffortSlug(cursorCli, "muse-wonder-1.0", "none")).supported,
    ).toEqual(["minimal", "low", "medium", "high", "xhigh", "max"]);
    expect(
      refusal(() => resolveEffortSlug(cursorCli, "aws-bedrock-ergo-1-0", "high")).supported,
    ).toEqual([]);
  });

  test("the unprefixed grok ids and the CLI's cursor-prefixed slugs land on the same entry", () => {
    for (const [id, effort] of [
      ["grok-4.5", "high"],
      ["grok-4.6", "xhigh"],
    ] as const) {
      const direct = resolveCursorSdkModel(catalog, resolveEffortSlug(cursorCli, id, effort));
      const prefixed = resolveCursorSdkModel(
        catalog,
        resolveEffortSlug(cursorCli, `cursor-${id}`, effort),
      );
      expect(direct, id).toEqual(prefixed);
      expect(direct.id, id).toBe(id);
      expect(direct.params, id).toContainEqual(wireValue(id, effort));
    }
  });

  test("a bare id runs at the catalog defaults: its own id, no effort pinned by hcn", () => {
    for (const id of SDK_ONLY_IDS) {
      expect(resolveEffortSlug(cursorCli, id, undefined), id).toBe(id);
      expect(resolveCursorSdkModel(catalog, id), id).toEqual({ id });
    }
  });

  test("an id the catalog does not list still refuses", () => {
    expect(validateModel(cursorCli, "claude-opus-5-7").ok).toBe(false);
    expect(
      refusal(() => resolveEffortSlug(cursorCli, "claude-opus-4-6-ultra", undefined)).issue,
    ).toBe("unknown-model");
  });
});
