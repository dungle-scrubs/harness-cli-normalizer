// The shared token usage contract, reporter role. hcn passes on what a harness
// said and derives nothing (ADR 0012), so each case compares `reported`.
// usage.json is an invented fixture shared with other projects. Replace the
// whole file to adopt a new revision.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { type UsageEvent, usageEventsOf } from "../../src/interpretation/usage.js";

type Scope = "response" | "session";
interface NativeRecord {
  readonly counts: Readonly<
    Partial<Record<"cacheRead" | "cacheWrite" | "input" | "output", number>>
  >;
  readonly inputIncludesCache: boolean;
  readonly scope: Scope;
}
interface Reported {
  readonly cacheRead: number | null;
  readonly cacheWrite: number | null;
  readonly input: number | null;
  readonly inputIncludesCache: boolean | null;
  readonly output: number | null;
  readonly scope: string;
}
interface Case {
  readonly id: string;
  readonly records: readonly NativeRecord[];
  readonly reported: readonly Reported[] | null;
}

const contract: { readonly cases: readonly Case[]; readonly revision: number } = JSON.parse(
  readFileSync(new URL("./usage.json", import.meta.url), "utf8"),
);

/** Pi reports input without cache per message. Codex reports it with cache, as a session total. */
function eventsOf({ counts, inputIncludesCache }: NativeRecord): UsageEvent[] {
  if (inputIncludesCache)
    return usageEventsOf("codex", {
      type: "turn.completed",
      usage: {
        input_tokens: counts.input,
        cached_input_tokens: counts.cacheRead,
        cache_write_input_tokens: counts.cacheWrite,
        output_tokens: counts.output,
      },
    });
  return usageEventsOf("pi", {
    type: "message_end",
    message: { role: "assistant", usage: counts },
  });
}

function reportedBy(event: UsageEvent): Reported {
  return {
    cacheRead: event.cacheReadTokens ?? null,
    cacheWrite: event.cacheWriteTokens ?? null,
    input: event.inputTokens ?? null,
    inputIncludesCache: event.inputIncludesCache ?? null,
    output: event.outputTokens ?? null,
    scope: event.scope === "message" ? "response" : event.scope,
  };
}

test("the shared usage contract is the revision this adapter reads", () => {
  expect(contract.revision).toBe(1);
  // hcn stores nothing and sees only finished records.
  expect(contract.cases.filter((item) => item.reported === null).map((item) => item.id)).toEqual([
    "revised-response",
    "replayed-response",
  ]);
});

for (const { id, records, reported } of contract.cases) {
  if (reported === null) continue;
  test(`usage contract: ${id}`, () => {
    // Codex exec reports session totals only, so its cases read as that scope.
    const expected = reported.map((item) =>
      item.inputIncludesCache ? { ...item, scope: "session" } : item,
    );
    expect(records.flatMap(eventsOf).map(reportedBy)).toEqual(expected);
  });
}
