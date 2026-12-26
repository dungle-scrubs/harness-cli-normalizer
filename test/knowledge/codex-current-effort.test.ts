import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { validateEffort, validateModel } from "../../src/interpretation/vocabulary.js";
import { codexCli } from "../../src/knowledge/codex.js";

const read = (file: string): string =>
  readFileSync(new URL(`../fixtures/codex-0.160.0/${file}`, import.meta.url), "utf8");

test("Codex retains historical effort contracts and matches the current native ladders", () => {
  for (const [model, effort] of [
    ["gpt-5.6-sol", "low"],
    ["gpt-5.6-terra", "low"],
    ["gpt-5.6-luna", "low"],
    ["gpt-5.5", "xhigh"],
  ] as const) {
    const native = read(`effort-${model}-${effort}.ndjson`);
    expect(native).toContain('"type":"turn.completed"');
    expect(native).toContain('"text":"alpha"');
    expect(validateEffort(codexCli, effort, model)).toEqual({ ok: true, id: effort });
  }
  expect(read("effort-gpt-5.5-minimal-no-web.ndjson")).toContain("unsupported_value");
  expect(validateEffort(codexCli, "minimal", "gpt-5.5").ok).toBe(false);
  expect(validateEffort(codexCli, "max", "gpt-5.5").ok).toBe(false);
  expect(validateEffort(codexCli, "ultra", "gpt-6.1-sol").ok).toBe(false);
  const readCatalog = (file: string): string =>
    readFileSync(new URL(`../fixtures/codex-0.180.0/${file}`, import.meta.url), "utf8");
  const roster = JSON.parse(readCatalog("models-all.rpc.ndjson")).result.data;
  const visible = JSON.parse(readCatalog("models.rpc.ndjson")).result.data;
  const astra = "gpt-6.3-astra";
  expect(validateModel(codexCli, astra)).toEqual({ ok: true, id: astra });
  expect(codexCli.vocabulary.effortsByModel?.[astra]).toEqual([
    "low",
    "medium",
    "high",
    "xhigh",
    "max",
  ]);
  // The 0.165.0 catalog omitted gpt-5.5 (visible and hidden); the descriptor
  // retains its historical ladder for older compatible codex installs.
  // The catalog is not demanded to equal the descriptor: the legacy model
  // outlives its listing.
  expect(codexCli.vocabulary.models).toContain("gpt-5.5");
  expect(codexCli.vocabulary.effortsByModel?.["gpt-5.5"]).toEqual([
    "low",
    "medium",
    "high",
    "xhigh",
  ]);
  expect(roster.find((entry: { model: string }) => entry.model === "gpt-5.5")).toBeUndefined();
  // Every curated model except the historical gpt-5.5 is still in the native
  // catalog - visible or hidden, since the 0.173.0 through 0.180.0 catalogs
  // list gpt-5.6-sol and gpt-5.6-terra as hidden, with a 2026-12-23
  // retirement date (both still answered a live turn on 0.180.0 on
  // 2026-12-26) - and the curated effort ladder matches the native one.
  const nativeOnly = ["ultra", "persistent", "none"];
  for (const model of codexCli.vocabulary.models.filter((entry) => entry !== "gpt-5.5")) {
    const entry = roster.find((candidate: { model: string }) => candidate.model === model);
    expect(entry, `${model} must be in the native roster`).toBeDefined();
    const efforts: string[] = entry.supportedReasoningEfforts
      .map((level: { reasoningEffort: string }) => level.reasoningEffort)
      .filter((effort: string) => !nativeOnly.includes(effort));
    expect([...(codexCli.vocabulary.effortsByModel?.[model] ?? [])].sort()).toEqual(
      [...efforts].sort(),
    );
    for (const effort of [...codexCli.vocabulary.efforts, ...nativeOnly]) {
      const result = validateEffort(codexCli, effort, model);
      if (efforts.includes(effort)) {
        expect(result).toEqual({ ok: true, id: effort });
      } else {
        expect(result.ok, `${model} must reject ${effort}`).toBe(false);
      }
    }
  }
  // The 0.180.0 catalog lists gpt-6.2-astra before gpt-6.2-sol (0.177.3 had
  // them the other way round); the set and the ladders are unchanged.
  expect(visible.map((entry: { model: string }) => entry.model)).toEqual([
    "gpt-6.3-astra",
    "gpt-6.2-astra",
    "gpt-6.2-sol",
    "gpt-6.1-terra",
    "gpt-6.1-sol",
    "gpt-6-astra",
    "gpt-6-sol",
    "gpt-6-luna",
    "gpt-5.6-luna",
  ]);
  const sol62 = visible.find((entry: { model: string }) => entry.model === "gpt-6.2-sol");
  expect(
    sol62.supportedReasoningEfforts.map(
      (level: { reasoningEffort: string }) => level.reasoningEffort,
    ),
  ).toEqual(["low", "medium", "high", "xhigh", "max", "ultra"]);
  expect(
    roster
      .filter((entry: { hidden: boolean }) => entry.hidden)
      .map((entry: { model: string }) => entry.model),
  ).toEqual(["gpt-reserve", "gpt-5.6-sol", "gpt-5.6-terra", "codex-auto-review"]);
  // Historical catalog evidence: 0.162.1 still listed gpt-5.5 as hidden
  // with a scheduled retirement date.
  const readPrior = (file: string): string =>
    readFileSync(new URL(`../fixtures/codex-0.162.1/${file}`, import.meta.url), "utf8");
  const priorRoster = JSON.parse(readPrior("models-all.rpc.ndjson")).result.data;
  expect(priorRoster.find((entry: { model: string }) => entry.model === "gpt-5.5")).toMatchObject({
    hidden: true,
    upgradeInfo: { retirementAt: 1792004400 },
  });
  const source = JSON.parse(
    readFileSync(
      new URL("../fixtures/codex-0.180.0/version-source.snapshot.json", import.meta.url),
      "utf8",
    ),
  );
  expect(source.version).toBe(codexCli.verifiedAgainst);
  // The standalone install and npm latest were both 0.180.0 at capture time,
  // so the installed version and the published latest agree at this anchor.
  expect(source.latest).toBe(codexCli.verifiedAgainst);
  expect(source.versionSource).toEqual(codexCli.versionSource);
});
