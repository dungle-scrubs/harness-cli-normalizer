// Grok's originals form a separate capture set from the nightly refresh.
// node scripts/grok-capture-receipts.ts <originals> [--check]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fixtureRoot, marker, parseSpans, sha256 } from "./capture-receipts.ts";

const root = process.argv[2];
if (!root) throw new Error("Supply the original Grok capture directory");
const dir = join(fixtureRoot, "grok-2.0.15");
const check = process.argv.includes("--check");
function save(file: string, text: string) {
  const path = join(dir, file);
  if (!check) writeFileSync(path, text);
  if (readFileSync(path, "utf8") !== text)
    throw new Error(`${file} differs from the selected original records`);
}

function redactInit(line: string) {
  const node = parseSpans(line);
  if (node.kind !== "object" || JSON.parse(line).subtype !== "init")
    throw new Error("Expected init");
  for (const { key, value } of node.entries.reverse()) {
    if (key !== "skills" && key !== "slash_commands") continue;
    if (value.kind !== "array") throw new Error(`Unexpected ${key} shape`);
    if (!value.items.length) continue;
    line =
      line.slice(0, value.start) +
      JSON.stringify(marker(key, value.end - value.start)) +
      line.slice(value.end);
  }
  return line;
}
function redactHost(line: string) {
  let node = parseSpans(line);
  for (const key of ["line", "result", "_meta", "hostname"]) {
    if (node.kind !== "object") throw new Error("Unexpected ACP initialize shape");
    const child = node.entries.find((entry) => entry.key === key);
    if (!child) throw new Error(`Missing ACP initialize ${key}`);
    node = child.value;
  }
  if (node.kind !== "string") throw new Error("Unexpected hostname shape");
  return node.value ? `${line.slice(0, node.start)}"fixture-host"${line.slice(node.end)}` : line;
}

const files = [
  "version.txt",
  "help.txt",
  "agent-help.txt",
  "agent-stdio-help.txt",
  "acp-session.err",
  "acp-session.ndjson",
  ...["limit-wall", "auth-wall", "resume-unknown"].flatMap((name) =>
    ["ndjson", "err", "exit"].map((ext) => `${name}.${ext}`),
  ),
];
const receipts = files.map((file) => {
  const acp = file === "acp-session.ndjson";
  const source = acp
    ? "acp-session.raw"
    : file === "acp-session.err"
      ? "acp-session.raw.err"
      : file.replace(/\.ndjson$/, ".out");
  const original = readFileSync(join(root as string, source), "utf8");
  const lines = original.split("\n");
  // Keep the handshake, settings, negative probes, cancel and terminal
  // exchange. Omit command discovery and the unrelated session listing.
  const selected = acp ? [1, 3, 4, 6, 7, 10, 11, 12, 13, 16, 17, 18, 19, 23, 26, 27, 29] : [1, 2];
  const records = file.endsWith(".ndjson")
    ? selected.map((sourceLine) => {
        const raw = lines[sourceLine - 1];
        if (!raw) throw new Error(`${file}: missing source line ${sourceLine}`);
        const text = acp
          ? sourceLine === 3
            ? redactHost(raw)
            : raw
          : sourceLine === 1
            ? redactInit(raw)
            : raw;
        return { sourceLine, sourceSha256: sha256(raw), sha256: sha256(text), text };
      })
    : undefined;
  const text = records ? records.map((r) => `${r.text}\n`).join("") : original;
  save(file, text);
  return {
    file,
    source,
    sourceSha256: sha256(original),
    sha256: sha256(text),
    records: records?.map(({ text: _, ...record }) => record),
  };
});
save("receipts.snapshot.json", `${JSON.stringify(receipts, null, 2)}\n`);
