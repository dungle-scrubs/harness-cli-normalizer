import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { fixtureRoot, sha256 } from "../../scripts/capture-receipts.ts";

const root = join(fixtureRoot, "grok-2.0.15");
const read = (file: string) => readFileSync(join(root, file), "utf8");
const receipts = JSON.parse(read("receipts.snapshot.json")) as {
  file: string;
  sourceSha256: string;
  sha256: string;
  records?: { sourceLine: number; sourceSha256: string; sha256: string }[];
}[];
test("Grok excerpts keep the receipted records in capture order", () => {
  expect(receipts.map((r) => r.file).sort()).toEqual(
    readdirSync(root)
      .filter((f) => f !== "VERIFICATION.md" && f !== "receipts.snapshot.json")
      .sort(),
  );
  for (const receipt of receipts) {
    const text = read(receipt.file);
    expect(sha256(text), receipt.file).toBe(receipt.sha256);
    expect(receipt.sourceSha256).toMatch(/^[a-f0-9]{64}$/);
    if (!receipt.records) {
      expect(receipt.sha256).toBe(receipt.sourceSha256);
      continue;
    }
    const lines = text.trimEnd().split("\n");
    expect(lines.map(sha256)).toEqual(receipt.records.map((r) => r.sha256));
    let previous = 0;
    for (const record of receipt.records) {
      expect(record.sourceLine).toBeGreaterThan(previous);
      previous = record.sourceLine;
      if (receipt.file === "acp-session.ndjson" && previous === 3) {
        const handshake = JSON.parse(lines[1] ?? "");
        expect(handshake.line.result._meta.hostname).toBe("fixture-host");
      } else if (receipt.file !== "limit-wall.ndjson" || previous !== 1) {
        expect(record.sha256).toBe(record.sourceSha256);
      }
    }
  }
});
