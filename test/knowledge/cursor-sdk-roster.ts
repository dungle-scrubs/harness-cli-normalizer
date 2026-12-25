/**
 * The SDK-only part of the cursor model roster, derived from the committed
 * `Cursor.models.list()` capture (test-only). The descriptor transcribes
 * the same catalog by hand; this helper reads the capture itself, so the
 * two can only agree when the transcription is right. The native CLI part
 * of the roster stays pinned to `cursor-2026.10.01-e373342/models.txt`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CursorSdkModelCatalog } from "../../src/interpretation/cursor-sdk.js";

/** The catalog capture the SDK-only roster comes from. */
export const SDK_CATALOG_PATH = join(
  import.meta.dirname,
  "..",
  "fixtures",
  "cursor-sdk-1.7.0",
  "models.json",
);

export const sdkCatalog = (): CursorSdkModelCatalog =>
  (JSON.parse(readFileSync(SDK_CATALOG_PATH, "utf8")) as { models: CursorSdkModelCatalog }).models;

/** Catalog ids no native CLI slug names that hcn does not list yet: each
 * failed its live selection on 2026-12-25 for an account or provider reason,
 * not a model reason, so it stays refused until a later run selects it. The
 * reason is the native error the turn ended with: in live-models.json for
 * gpt-6.2-sol, gpt-6.3-astra and the muse ids, and in the uncommitted
 * one-turn sweep for the rest (fixtures/cursor-sdk-1.7.0/VERIFICATION.md). */
export const SDK_PENDING_IDS: Readonly<Record<string, string>> = {
  "aws-bedrock-ergo-1-0": "weekly usage limit",
  "claude-fable-5-2": "account has not acknowledged the model's data retention policy",
  "claude-opus-5-6": "weekly usage limit",
  "claude-sonnet-4": "provider error, reported as possibly temporary",
  "claude-sonnet-5-6": "weekly usage limit",
  "gpt-6.2-sol":
    "weekly usage limit (answered bare and at low and medium; high, xhigh and max hit the limit)",
  "gpt-6.3-astra": "weekly usage limit",
  "grok-4.5": "weekly usage limit",
  "grok-4.6": "weekly usage limit",
  "muse-ember-1.1": "weekly usage limit",
  "muse-wonder-1.0": "weekly usage limit",
};

/** Catalog ids no native CLI slug names, added after the 1.7.0 catalog
 * capture (2026-12-25), each selected live (fixtures/cursor-sdk-1.7.0/
 * live-models.json). */
export const SDK_ONLY_IDS: readonly string[] = [
  "claude-haiku-4-5",
  "claude-haiku-5-5",
  "claude-opus-4-5",
  "claude-opus-4-6",
  "claude-sonnet-4-6",
  "deepseek-v41-flash-1017",
  "gemini-2.5-flash",
  "gemini-4-argon",
  "gemini-4-carbon",
  "gemini-4-hydrogen",
  "gemini-4-neon",
  "gemini-helium",
  "glm-5p3",
  "glm-5p3-flash",
  "gpt-6-astra",
  "gpt-6-luna",
  "gpt-6-sol",
  "gpt-6.1-sol",
  "gpt-6.1-terra",
  "gpt-6.2-astra",
];

/** The parameter ids catalogs use for effort; the spelling varies by model. */
const EFFORT_PARAMETERS: ReadonlySet<string> = new Set(["effort", "reasoning_effort", "reasoning"]);
const HCN_EFFORTS: ReadonlySet<string> = new Set([
  "minimal",
  "none",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
]);

/** The hcn effort words one catalog entry offers, in catalog order. GPT
 * catalogs spell the top tier `extra-high`; hcn says `xhigh`. */
export const catalogLadder = (catalog: CursorSdkModelCatalog, id: string): string[] => {
  const entry = catalog.find((model) => model.id === id);
  if (entry === undefined) throw new Error(`catalog has no ${id}`);
  const parameter = (entry.parameters ?? []).find((param) => EFFORT_PARAMETERS.has(param.id));
  return (parameter?.values ?? [])
    .map((value) => (value.value === "extra-high" ? "xhigh" : value.value))
    .filter((word) => HCN_EFFORTS.has(word));
};

/** The slugs the SDK-only ids contribute to the roster. */
export const sdkOnlySlugs = (catalog: CursorSdkModelCatalog = sdkCatalog()): string[] =>
  SDK_ONLY_IDS.flatMap((id) => {
    const ladder = catalogLadder(catalog, id);
    return ladder.length === 0 ? [id] : ladder.map((effort) => `${id}-${effort}`);
  });

/** The native CLI part of the descriptor roster: every model minus the
 * SDK-only slugs. */
export const cliRosterOf = (models: readonly string[]): string[] => {
  const sdk = new Set(sdkOnlySlugs());
  return models.filter((model) => !sdk.has(model));
};
