// Capture receipts for the issue-420 harness fixtures.
//
// Each receipt ties one committed fixture file to the original native capture it
// was excerpted from: the source's digest, the source line of every selected
// record, and each record's digest on both sides. The generator re-derives the
// selection from the original capture and compares the fixture to it byte for
// byte, allowing only the operator-configuration redactions AGENTS.md permits.
// It refuses to write a receipt for a fixture that reorders, drops, adds or edits
// native records. test/knowledge/capture-integrity.test.ts then holds the
// committed fixtures to these receipts without the original captures.
//
// Usage (on the capture machine, with the original evidence tree):
//   node scripts/capture-receipts.ts --evidence <harness-refresh evidence root> [--check]
// --check verifies and compares with the committed receipts without writing.

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const fixtureRoot = join(repositoryRoot, "test/fixtures");
export const receiptsPath = join(fixtureRoot, "capture-receipts.snapshot.json");
export const coveredDirectories = [
  "claude-2.1.312",
  "codex-0.165.0",
  "pi-1.4.0",
  "codex-0.171.0",
  "codex-0.172.0",
  "codex-0.173.0",
  "codex-0.174.0",
  "codex-0.177.3",
  "codex-0.180.0",
  "antigravity-1.5.13",
  "pi-1.6.0",
  "pi-1.7.0",
  "pi-1.8.0",
  "pi-1.11.0",
  "pi-1.12.0",
  "claude-2.1.329",
  "claude-2.1.330",
  "claude-2.1.333",
  "claude-2.1.334",
  "claude-2.1.336",
  "claude-2.1.358",
  "muse-1.4.24-R9131.1",
  "antigravity-1.5.21",
  "antigravity-1.5.24",
  "antigravity-1.6.4",
  "antigravity-1.6.5",
  "antigravity-1.6.7",
  "muse-1.4.25-R9361.1",
  "muse-1.5.5-R11585.1",
] as const;

// ---------------------------------------------------------------------------
// Approved redactions
// ---------------------------------------------------------------------------

// Any redaction-looking text counts as a marker, so a malformed one cannot pass
// as native text; its label and length are parsed separately.
const MARKER = /<redacted[^>]*>/g;
const MARKER_PARTS = /^<redacted: operator agent configuration \((.*)\), (\d+) chars>$/;

export const marker = (label: string, characters: number): string =>
  `<redacted: operator agent configuration (${label}), ${characters} chars>`;

/** A marker's label and reported length; a malformed marker has no label. */
const markerParts = (text: string): { label: string; characters: number } => {
  const parts = MARKER_PARTS.exec(text);
  return parts
    ? { label: parts[1] ?? "", characters: Number(parts[2]) }
    : { label: `malformed marker ${text}`, characters: Number.NaN };
};

const wholeMarker = (text: string) => (/^<redacted[^>]*>$/.test(text) ? markerParts(text) : null);

/** Every redaction marker in a text, with its label and reported length. */
export const markersIn = (text: string): { label: string; characters: number }[] =>
  [...text.matchAll(MARKER)].map((match) => markerParts(match[0]));

export const PI_QUOTE_LABEL = "message.content[].thinking operator quote";

/**
 * Exact quotes of the operator's global instructions and task board that the
 * model echoed inside Pi thinking. Only their digests are committed; a thinking
 * span may be masked only when its text hashes to one of these.
 */
export const APPROVED_PI_QUOTES: readonly { sha256: string; characters: number }[] = [
  { sha256: "06eb6aa9ea623986cccd823bceceedce0afc7a4dc6172a3dc7e3215e24e87d0c", characters: 40 },
  { sha256: "6fa7370888b2d07dc0da642c860fb1274f1d1c5280f6f30bc472d1f618a13b65", characters: 109 },
  { sha256: "89ed19778be21ae61d31ca5a73298858b03e1b673d460147eed6f874f4440401", characters: 56 },
  { sha256: "36ace6cfbb7817aea28d512ab8fac7b30c9a937712efd8f8dac1fc9eab2f4aba", characters: 40 },
  { sha256: "9430aa1803e5eb1cea52c6c2eab5007729c4453288623949274d0408f481939c", characters: 40 },
  { sha256: "2c29d778a4de96f110e2f5209b3f14e9b770180236133cd2410b5eaada48a7a7", characters: 99 },
  // Pi 1.11.0 question probe (test/fixtures/pi-1.11.0/question.ndjson).
  { sha256: "9346af0c3892ab758a53726662fb4b8e60931b3d1a800cb88a0eb7157bad64f6", characters: 72 },
  { sha256: "bafb4890656ada352cc9b5b2cddca2fafa97e690fca309ac414b6e74f71d4b34", characters: 54 },
  { sha256: "56c27fb2dde8f25f4796da17bd6e4bdd791b5c932ff93254cf88cadbb4466252", characters: 24 },
];

/**
 * Native evidence, @earendil-works/pi-coding-agent 1.4.0: digests of the read,
 * bash, edit and write descriptions defined in its dist/core/tools/*.js, which
 * match the captured descriptions byte for byte. They are SDK data, never
 * operator configuration. A core tool whose description has another digest has
 * unknown provenance and may not be masked either.
 */
export const PI_NATIVE_TOOL_DESCRIPTIONS: Readonly<Record<string, string>> = {
  read: "b15dd29794ef5562ddee30a6282387ee7b40b9806c10ae2616daf75514ddc1f6",
  bash: "2342e7705e926b8d953d482a7e82b7a4fd7103bb1f202f64c005460843c180cb",
  edit: "c498a85576e187d069e8e8ea4f70f81bddd57829600d385ef61c4359fd634c9e",
  write: "cdb1c46027b22d1f1b923b47bfe297821d9fe589a9f9d92994961948060a4d89",
};

/** Skills Claude Code 2.1.312 bundles itself; masking one is never approved. */
export const NATIVE_CLAUDE_SKILLS: readonly string[] = [
  "deep-research",
  "design",
  "design-sync",
  "dataviz",
  "update-config",
  "verify",
  "debug",
  "code-review",
  "simplify",
  "batch",
  "fewer-permission-prompts",
  "doctor",
  "loop",
  "schedule",
  "claude-api",
  "workflow-authoring",
  "run",
  "run-skill-generator",
  "plugin-authoring",
];

/** The 2.1.325 generation adds these bundled skills to the 2.1.312 set; the
 * 2.1.329 generation lists them too. */
export const NATIVE_CLAUDE_SKILLS_2_1_325: readonly string[] = [
  ...NATIVE_CLAUDE_SKILLS,
  "slides",
  "artifact-diagramming",
  "whiteboard",
  "artifact-capabilities",
];

/** The 2.1.333 generation adds this bundled skill to the 2.1.325 set; the
 * 2.1.334 generation lists it too. */
export const NATIVE_CLAUDE_SKILLS_2_1_333: readonly string[] = [
  ...NATIVE_CLAUDE_SKILLS_2_1_325,
  "claude-approvals",
];

/** The 2.1.358 generation no longer lists design, slides,
 * artifact-diagramming, whiteboard or artifact-capabilities, and adds
 * eval-builder (Claude Code 2.1.347 release notes). */
export const NATIVE_CLAUDE_SKILLS_2_1_358: readonly string[] = [
  ...NATIVE_CLAUDE_SKILLS.filter((name) => name !== "design"),
  "claude-approvals",
  "eval-builder",
];

/** Every bundled skill any covered Claude generation lists; masking one is
 * never approved on any capture, whichever generation lists it. */
const NATIVE_CLAUDE_SKILLS_ANY: readonly string[] = [
  ...new Set([...NATIVE_CLAUDE_SKILLS_2_1_333, ...NATIVE_CLAUDE_SKILLS_2_1_358]),
];

/** Claude init arrays whose contiguous operator entries collapse to one marker. */
const CLAUDE_RUN_FIELDS = ["tools", "slash_commands", "agents", "skills"] as const;
type ClaudeRunField = (typeof CLAUDE_RUN_FIELDS)[number];

/**
 * Positive operator ownership of a bare (unnamespaced) name: a skill, agent or
 * command file the operator configured where Claude discovers them.
 */
export type OwnerLookup = (kind: "skill" | "agent" | "command", name: string) => boolean;

export const sha256 = (bytes: string | Buffer): string =>
  createHash("sha256").update(bytes).digest("hex");

// ---------------------------------------------------------------------------
// Raw JSON spans
// ---------------------------------------------------------------------------

type Span = { start: number; end: number };
type JsonNode =
  | (Span & { kind: "object"; entries: { key: string; value: JsonNode }[] })
  | (Span & { kind: "array"; items: JsonNode[] })
  | (Span & { kind: "string"; value: string })
  | (Span & { kind: "scalar" });

/** Parse JSON text keeping each value's byte span. */
export const parseSpans = (raw: string): JsonNode => {
  let at = 0;
  const space = () => {
    while (at < raw.length && " \t\n\r".includes(raw[at] ?? "")) at++;
  };
  const string = (): JsonNode => {
    const start = at;
    at++;
    while (at < raw.length && raw[at] !== '"') at += raw[at] === "\\" ? 2 : 1;
    if (at >= raw.length) throw new Error(`unterminated string at ${start}`);
    at++;
    return { kind: "string", start, end: at, value: JSON.parse(raw.slice(start, at)) as string };
  };
  const value = (): JsonNode => {
    space();
    const start = at;
    const char = raw[at];
    if (char === '"') return string();
    if (char === "{") {
      at++;
      const entries: { key: string; value: JsonNode }[] = [];
      space();
      if (raw[at] === "}") return { kind: "object", start, end: ++at, entries };
      for (;;) {
        space();
        const key = string();
        space();
        if (raw[at++] !== ":") throw new Error(`expected ':' at ${at - 1}`);
        entries.push({ key: (key as { value: string }).value, value: value() });
        space();
        const next = raw[at++];
        if (next === "}") return { kind: "object", start, end: at, entries };
        if (next !== ",") throw new Error(`expected ',' or '}' at ${at - 1}`);
      }
    }
    if (char === "[") {
      at++;
      const items: JsonNode[] = [];
      space();
      if (raw[at] === "]") return { kind: "array", start, end: ++at, items };
      for (;;) {
        items.push(value());
        space();
        const next = raw[at++];
        if (next === "]") return { kind: "array", start, end: at, items };
        if (next !== ",") throw new Error(`expected ',' or ']' at ${at - 1}`);
      }
    }
    while (at < raw.length && !",]} \t\n\r".includes(raw[at] ?? "")) at++;
    if (at === start) throw new Error(`unexpected character at ${start}`);
    JSON.parse(raw.slice(start, at));
    return { kind: "scalar", start, end: at };
  };
  const root = value();
  space();
  if (at !== raw.length) throw new Error(`trailing bytes at ${at}`);
  return root;
};

const childSpans = (node: JsonNode): Span[] =>
  node.kind === "object"
    ? node.entries.map((entry) => entry.value)
    : node.kind === "array"
      ? node.items
      : [];

/** The node's bytes with every direct child value cut out: keys, order, punctuation, spacing. */
const skeleton = (raw: string, node: JsonNode): string[] => {
  const parts: string[] = [];
  let from = node.start;
  for (const child of childSpans(node)) {
    parts.push(raw.slice(from, child.start));
    from = child.end;
  }
  parts.push(raw.slice(from, node.end));
  return parts;
};

// ---------------------------------------------------------------------------
// Record comparison
// ---------------------------------------------------------------------------

/** Which redactions a record may carry. */
export type RedactionPolicy =
  | { kind: "none" }
  | { kind: "claude-init"; owners: OwnerLookup }
  // approvedQuotes defaults to APPROVED_PI_QUOTES; only synthetic tests set it.
  | { kind: "pi-assistant"; approvedQuotes?: readonly { sha256: string; characters: number }[] }
  | { kind: "pi-installed-compactions" };

const positiveCount = (characters: number) => Number.isSafeInteger(characters) && characters > 0;

/** Raw offset, inside a JSON string literal, of each decoded UTF-16 unit and of the closing quote. */
const rawOffsets = (literal: string): number[] => {
  const offsets: number[] = [];
  let at = 1;
  while (at < literal.length - 1) {
    offsets.push(at);
    at += literal[at] !== "\\" ? 1 : literal[at + 1] === "u" ? 6 : 2;
  }
  offsets.push(at);
  return offsets;
};

export type RedactionCounts = Record<string, { markers: number; entries: number }>;

class Mismatch extends Error {}

const count = (counts: RedactionCounts, label: string, entries: number) => {
  const current = counts[label] ?? { markers: 0, entries: 0 };
  counts[label] = { markers: current.markers + 1, entries: current.entries + entries };
};

const normalize = (path: (string | number)[]): string =>
  path
    .map((segment) => (typeof segment === "number" ? "[]" : `.${segment}`))
    .join("")
    .replace(/^\./, "");

const PI_INSTALLED_FIELDS: Record<string, string> = {
  "[].systemMessage.sections.project_context": "sections.project_context",
  "[].systemMessage.sections.docs": "sections.docs",
  "[].systemMessage.sections.skills": "sections.skills",
  "[].systemMessage.sections.rules": "sections.rules",
  "[].systemMessage.sections.tools": "sections.tools",
  "[].systemMessage.toolsAdded[].description": "toolsAdded.description",
};

/** Operator entries the 2026-10-29 Claude capture redacted that the live
 * operator configuration no longer confirms (the command was deleted after
 * the capture). Ownership is pinned from the capture-time machine state so
 * regeneration does not reclassify a captured operator entry as native.
 * Extensible only with a name that the original capture redacted and whose
 * marker length already proves it existed. */
const PINNED_OPERATOR_ENTRIES: ReadonlySet<string> = new Set(["bff-fix", "bff-pr"]);

/** Whether a Claude init entry may be masked, and why not when it may not. */
const claudeEntryOwned = (
  field: ClaudeRunField,
  name: string,
  record: { plugins?: { name?: string; path?: string }[]; skills?: string[] },
  owners: OwnerLookup,
): string | null => {
  if (field === "tools")
    return name.startsWith("mcp__") ? null : "only mcp__ tools are configuration";
  // An mcp__-prefixed slash command is a configured MCP server's contributed
  // command, so it is operator configuration the same way an mcp__ tool is.
  if (field === "slash_commands" && name.startsWith("mcp__")) return null;
  if (NATIVE_CLAUDE_SKILLS_ANY.includes(name)) {
    if (field === "skills") return "a native bundled skill";
    if (field === "slash_commands") return "the command of a native bundled skill";
  }
  const separator = name.indexOf(":");
  if (separator > 0) {
    const namespace = name.slice(0, separator);
    if (namespace === "anthropic-skills" && field !== "agents") return null;
    const plugin = record.plugins?.find((candidate) => candidate.name === namespace);
    if (plugin === undefined) return `namespace ${namespace} is not a configured plugin`;
    return plugin.path === "builtin" ? `namespace ${namespace} is a native builtin plugin` : null;
  }
  if (field === "skills") return owners("skill", name) ? null : "no operator skill of that name";
  if (field === "agents") return owners("agent", name) ? null : "no operator agent of that name";
  if (PINNED_OPERATOR_ENTRIES.has(name)) return null;
  return owners("command", name) || owners("skill", name)
    ? null
    : "no operator command or skill of that name";
};

/**
 * Compare one fixture record with its native source record. Every byte outside
 * an approved redaction must match; returns the redactions found.
 */
export const compareRecord = (
  sourceRaw: string,
  fixtureRaw: string,
  policy: RedactionPolicy,
): RedactionCounts => {
  const counts: RedactionCounts = {};
  if (sourceRaw === fixtureRaw) return counts;
  const source = parseSpans(sourceRaw);
  const fixture = parseSpans(fixtureRaw);
  const record = JSON.parse(sourceRaw) as Record<string, unknown> & {
    plugins?: { name?: string; path?: string }[];
  };
  const text = (raw: string, node: JsonNode) => raw.slice(node.start, node.end);
  const errors: string[] = [];
  const child = (left: JsonNode, right: JsonNode, path: (string | number)[]) => {
    try {
      walk(left, right, path);
    } catch (error) {
      if (!(error instanceof Mismatch)) throw error;
      errors.push(error.message);
    }
  };

  const walk = (left: JsonNode, right: JsonNode, path: (string | number)[]): void => {
    if (text(sourceRaw, left) === text(fixtureRaw, right)) return;
    const where = normalize(path) || "<record>";
    if (right.kind === "string" && left.kind === "string") {
      const whole = wholeMarker(right.value);
      if (whole) {
        wholeValue(left, path, whole.label, whole.characters);
        return;
      }
      if (policy.kind === "pi-assistant" && where === "message.content[].thinking") {
        quoteMask(left, right, policy.approvedQuotes ?? APPROVED_PI_QUOTES);
        return;
      }
      throw new Mismatch(`native text changed at ${where}`);
    }
    if (left.kind !== right.kind) throw new Mismatch(`native value type changed at ${where}`);
    if (left.kind === "object" && right.kind === "object") {
      const leftKeys = left.entries.map((entry) => entry.key).join(",");
      const rightKeys = right.entries.map((entry) => entry.key).join(",");
      if (leftKeys !== rightKeys)
        throw new Mismatch(`native fields or field order changed at ${where}`);
      if (skeleton(sourceRaw, left).join("\0") !== skeleton(fixtureRaw, right).join("\0"))
        throw new Mismatch(`native formatting changed at ${where}`);
      left.entries.forEach((entry, index) => {
        const other = right.entries[index];
        if (other) child(entry.value, other.value, [...path, entry.key]);
      });
      return;
    }
    if (left.kind === "array" && right.kind === "array") {
      const field = path.length === 1 ? path[0] : undefined;
      if (policy.kind === "claude-init" && CLAUDE_RUN_FIELDS.includes(field as ClaudeRunField)) {
        runs(left, right, field as ClaudeRunField, policy.owners);
        return;
      }
      if (left.items.length !== right.items.length)
        throw new Mismatch(`native records added or removed at ${where}`);
      if (skeleton(sourceRaw, left).join("\0") !== skeleton(fixtureRaw, right).join("\0"))
        throw new Mismatch(`native formatting changed at ${where}`);
      left.items.forEach((item, index) => {
        const other = right.items[index];
        if (other) child(item, other, [...path, index]);
      });
      return;
    }
    throw new Mismatch(`native value changed at ${where}`);
  };

  const wholeValue = (
    left: JsonNode & { kind: "string" },
    path: (string | number)[],
    label: string,
    characters: number,
  ) => {
    const where = normalize(path);
    let expected: string | undefined;
    if (policy.kind === "claude-init") {
      if (where === "mcp_servers[].name") expected = "mcp_servers.name";
      if (/^plugins\[\]\.(name|path|source)$/.test(where)) {
        const plugin = record.plugins?.[path[1] as number];
        if (plugin?.path === "builtin")
          throw new Mismatch(`native builtin plugin ${plugin.name} was redacted at ${where}`);
        expected = `plugins.${String(path[2])}`;
      }
    }
    if (policy.kind === "pi-installed-compactions") {
      expected = PI_INSTALLED_FIELDS[where];
      if (where === "[].systemMessage.toolsAdded[].description") {
        const entries = record as unknown as {
          systemMessage?: { toolsAdded?: { name?: string }[] };
        }[];
        const name =
          entries[path[0] as number]?.systemMessage?.toolsAdded?.[path[3] as number]?.name;
        if (name !== undefined && Object.hasOwn(PI_NATIVE_TOOL_DESCRIPTIONS, name))
          throw new Mismatch(
            PI_NATIVE_TOOL_DESCRIPTIONS[name] === sha256(left.value)
              ? `native Pi 1.4.0 SDK description of ${name} was redacted at ${where}`
              : `core Pi tool ${name} has a description of unknown provenance at ${where}; it may not be redacted until its source is established`,
          );
      }
    }
    if (policy.kind === "pi-assistant" && where === "message.content[].thinking")
      throw new Mismatch(
        `a whole Pi thinking block was replaced at ${where}; mask only approved operator quotes inside it`,
      );
    if (expected === undefined)
      throw new Mismatch(
        `native text changed at ${where}: ${label} is not an approved redaction here`,
      );
    if (label !== expected)
      throw new Mismatch(`redaction at ${where} must be labelled ${expected}, not ${label}`);
    if (characters !== left.value.length)
      throw new Mismatch(
        `redaction at ${where} reports ${characters} chars; the native value has ${left.value.length}`,
      );
    count(counts, label, 1);
  };

  // Locates each quote in the decoded text, then requires the fixture's raw
  // string to be the source's raw string with only those quotes' wire spans
  // replaced by their markers, so native escape bytes cannot be rewritten.
  const quoteMask = (
    left: JsonNode & { kind: "string" },
    right: JsonNode & { kind: "string" },
    approvedQuotes: readonly { sha256: string; characters: number }[],
  ) => {
    const native = left.value;
    const masked = right.value;
    const sourceLiteral = text(sourceRaw, left);
    const offsets = rawOffsets(sourceLiteral);
    if (offsets.length !== native.length + 1)
      throw new Error("raw string offsets disagree with the decoded string");
    let expected = "";
    let rawFrom = 0;
    let at = 0;
    let last = 0;
    let found = 0;
    for (const match of masked.matchAll(MARKER)) {
      const segment = masked.slice(last, match.index);
      if (!native.startsWith(segment, at))
        throw new Mismatch("native thinking text changed outside a masked quote");
      at += segment.length;
      const parts = markerParts(match[0]);
      if (parts.label !== PI_QUOTE_LABEL)
        throw new Mismatch(
          `thinking redaction must be labelled ${PI_QUOTE_LABEL}, not ${parts.label}`,
        );
      if (!positiveCount(parts.characters))
        throw new Mismatch("thinking redaction must report a safe positive character count");
      if (at + parts.characters > native.length)
        throw new Mismatch("thinking redaction reports more characters than the native text holds");
      const quote = native.slice(at, at + parts.characters);
      if (
        !approvedQuotes.some(
          (approved) =>
            approved.characters === parts.characters && approved.sha256 === sha256(quote),
        )
      )
        throw new Mismatch("masked thinking text is not an approved operator quote");
      expected += sourceLiteral.slice(rawFrom, offsets[at]) + JSON.stringify(match[0]).slice(1, -1);
      at += parts.characters;
      rawFrom = offsets[at] ?? sourceLiteral.length;
      last = (match.index ?? 0) + match[0].length;
      found++;
    }
    if (found === 0 || native.slice(at) !== masked.slice(last))
      throw new Mismatch("native thinking text changed outside a masked quote");
    expected += sourceLiteral.slice(rawFrom);
    if (text(fixtureRaw, right) !== expected)
      throw new Mismatch("native thinking bytes changed outside a masked quote");
    for (let index = 0; index < found; index++) count(counts, PI_QUOTE_LABEL, 1);
  };

  const runs = (
    left: JsonNode & { kind: "array" },
    right: JsonNode & { kind: "array" },
    field: ClaudeRunField,
    owners: OwnerLookup,
  ) => {
    const leftSkeleton = skeleton(sourceRaw, left);
    const rightSkeleton = skeleton(fixtureRaw, right);
    const separators = new Set([...leftSkeleton.slice(1, -1), ...rightSkeleton.slice(1, -1)]);
    if (
      leftSkeleton[0] !== rightSkeleton[0] ||
      leftSkeleton.at(-1) !== rightSkeleton.at(-1) ||
      separators.size > 1
    )
      throw new Mismatch(`native formatting changed at ${field}`);
    let next = 0;
    let previousMasked = false;
    for (const item of right.items) {
      const whole = item.kind === "string" ? wholeMarker(item.value) : null;
      if (!whole) {
        const native = left.items[next];
        if (!native || text(sourceRaw, native) !== text(fixtureRaw, item))
          throw new Mismatch(
            `native ${field} entry changed, dropped or reordered at position ${next}`,
          );
        next++;
        previousMasked = false;
        continue;
      }
      if (whole.label !== field)
        throw new Mismatch(`redaction in ${field} must be labelled ${field}, not ${whole.label}`);
      if (previousMasked) throw new Mismatch(`adjacent ${field} redactions must be one run`);
      const target = whole.characters;
      // A positive count consumes at least one native entry, so a mask cannot insert one.
      if (!positiveCount(target))
        throw new Mismatch(`${field} redaction must report a safe positive character count`);
      let total = 0;
      let entries = 0;
      while (total < target) {
        const native = left.items[next];
        if (native?.kind !== "string")
          throw new Mismatch(
            `${field} redaction reports more characters than the native entries hold`,
          );
        const refusal = claudeEntryOwned(field, native.value, record, owners);
        if (refusal)
          throw new Mismatch(`native ${field} entry was redacted (${refusal}) at position ${next}`);
        total += native.value.length;
        entries++;
        next++;
      }
      if (total !== target)
        throw new Mismatch(`${field} redaction length does not end on an entry boundary`);
      count(counts, field, entries);
      previousMasked = true;
    }
    if (next !== left.items.length)
      throw new Mismatch(`native ${field} entries were dropped after position ${next}`);
  };

  child(source, fixture, []);
  if (errors.length > 0) throw new Mismatch(errors.join("; "));
  return counts;
};

// ---------------------------------------------------------------------------
// Selection: exactly the capture map
// ---------------------------------------------------------------------------

type NativeRecord = {
  type?: string;
  subtype?: string;
  message?: { role?: string };
  // MSP wire replies (muse helper captures): the request id and, for error
  // replies, the JSON-RPC error the helper received.
  id?: string | number;
  error?: { code?: number; message?: string; data?: { sessionId?: string } };
};

export type Selection =
  | "claude"
  | "claude-compaction"
  | "codex"
  | "pi"
  | "pi-last-assistant"
  | "pi-compaction"
  | "pi-compaction-rpc"
  | "muse-helper";

/** Per-selection context: the muse helper selection drops view-read
 * failures polled for a session other than the capture's own session. */
export type SelectionContext = { session?: string };

const piAssistantEnd = (record: NativeRecord) =>
  record.type === "message_end" && record.message?.role === "assistant";

/** Source line indices (0-based) the capture map selects, in source order. */
export const select = (
  selection: Selection,
  records: NativeRecord[],
  context: SelectionContext = {},
): number[] => {
  const keep = (predicate: (record: NativeRecord) => boolean) =>
    records.flatMap((record, index) => (predicate(record) ? [index] : []));
  switch (selection) {
    case "claude":
    case "claude-compaction":
      return keep(
        (record) =>
          record.type === "stream_event" ||
          record.type === "assistant" ||
          record.type === "result" ||
          (record.type === "system" &&
            (record.subtype === "init" ||
              record.subtype === "status" ||
              (selection === "claude-compaction" && record.subtype === "compact_boundary"))),
      );
    case "codex":
      return keep((record) =>
        ["thread.started", "turn.started", "item.completed", "turn.completed"].includes(
          record.type ?? "",
        ),
      );
    case "pi":
      return keep((record) => record.type === "session" || piAssistantEnd(record));
    case "pi-last-assistant": {
      const last = records.findLastIndex(piAssistantEnd);
      return keep((record) => record.type === "session")
        .concat(last >= 0 ? [last] : [])
        .sort((a, b) => a - b);
    }
    case "pi-compaction":
      return keep(
        (record) =>
          record.type === "session" ||
          record.type === "compaction_start" ||
          record.type === "compaction_end" ||
          piAssistantEnd(record),
      );
    case "pi-compaction-rpc":
      return keep(
        (record) =>
          record.type === "compaction_start" ||
          record.type === "compaction_end" ||
          piAssistantEnd(record),
      );
    case "muse-helper": {
      // The #491 helper capture interleaves one other session's failed view
      // polling with the capture's own; the fixture keeps every reply except
      // `view range read failed` errors polled for a foreign session.
      const session = context.session;
      if (session === undefined)
        throw new Mismatch("muse-helper selection needs the capture's session id");
      return keep((record) => {
        const error = record.error;
        return !(
          error?.code === -32603 &&
          error.message === "view range read failed" &&
          error.data?.sessionId !== undefined &&
          error.data.sessionId !== session
        );
      });
    }
  }
};

const policyFor = (
  selection: Selection,
  record: NativeRecord,
  owners: OwnerLookup,
): RedactionPolicy => {
  if (selection.startsWith("claude") && record.type === "system" && record.subtype === "init")
    return { kind: "claude-init", owners };
  if (selection.startsWith("pi") && piAssistantEnd(record)) return { kind: "pi-assistant" };
  return { kind: "none" };
};

const recordKind = (record: NativeRecord) =>
  [record.type, record.subtype, record.message?.role].filter(Boolean).join("/") ||
  (record.id !== undefined ? `${record.error ? "error" : "reply"}/${record.id}` : "");

const lines = (text: string, what: string): string[] => {
  if (!text.endsWith("\n")) throw new Mismatch(`${what} does not end with a newline`);
  return text.slice(0, -1).split("\n");
};

export type RecordReceipt = {
  sourceLine: number;
  type: string;
  sourceSha256: string;
  sha256: string;
  redactions?: RedactionCounts;
};

/** Verify an NDJSON excerpt against its original capture; one receipt per record. */
export const verifyExcerpt = (
  sourceText: string,
  fixtureText: string,
  selection: Selection,
  owners: OwnerLookup,
  context: SelectionContext = {},
): RecordReceipt[] => {
  const sourceLines = lines(sourceText, "source capture");
  const records = sourceLines.map((line) => JSON.parse(line) as NativeRecord);
  const selected = select(selection, records, context);
  const fixtureLines = lines(fixtureText, "fixture");
  const receipts: RecordReceipt[] = [];
  fixtureLines.forEach((line, position) => {
    const expected = selected[position];
    if (expected === undefined)
      throw new Mismatch(`fixture line ${position + 1} is not a record the capture map selects`);
    const sourceLine = sourceLines[expected] ?? "";
    const record = records[expected] ?? {};
    let redactions: RedactionCounts;
    try {
      redactions = compareRecord(sourceLine, line, policyFor(selection, record, owners));
    } catch (error) {
      if (!(error instanceof Mismatch)) throw error;
      const elsewhere = selected.find(
        (index) =>
          index !== expected &&
          sameRecord(sourceLines[index] ?? "", line, selection, records[index] ?? {}, owners),
      );
      if (elsewhere !== undefined)
        throw new Mismatch(
          `fixture line ${position + 1} is source line ${elsewhere + 1}, but the capture map selects source line ${expected + 1} there: selected records must keep source order`,
        );
      throw new Mismatch(
        `fixture line ${position + 1} (source line ${expected + 1}, ${recordKind(record)}): ${error.message}`,
      );
    }
    receipts.push({
      sourceLine: expected + 1,
      type: recordKind(record),
      sourceSha256: sha256(sourceLine),
      sha256: sha256(line),
      ...(Object.keys(redactions).length > 0 ? { redactions } : {}),
    });
  });
  if (fixtureLines.length < selected.length)
    throw new Mismatch(
      `fixture omits selected source line ${(selected[fixtureLines.length] ?? 0) + 1}; it holds ${fixtureLines.length} of ${selected.length} selected records`,
    );
  return receipts;
};

const sameRecord = (
  sourceLine: string,
  line: string,
  selection: Selection,
  record: NativeRecord,
  owners: OwnerLookup,
) => {
  try {
    compareRecord(sourceLine, line, policyFor(selection, record, owners));
    return true;
  } catch {
    return false;
  }
};

// ---------------------------------------------------------------------------
// The capture map
// ---------------------------------------------------------------------------

type Transform =
  | { kind: "excerpt"; selection: Selection; session?: string }
  | { kind: "native-line" }
  | { kind: "copied" }
  | { kind: "snapshot"; policy: "none" | "pi-installed-compactions" }
  | { kind: "version-anchor" }
  // Muse #491: the durable session log's primary context-compaction
  // events, projected to their payload.event, and the version strings the
  // capture run recorded in its summary.
  | { kind: "muse-durable-compactions" }
  | { kind: "muse-version-line"; which: "print" | "build" };

type MapEntry = { file: string; scenario: string; source?: string; transform: Transform };

const excerpt = (selection: Selection): Transform => ({ kind: "excerpt", selection });
const snapshot: Transform = { kind: "snapshot", policy: "none" };

/** Fixture -> original capture, relative to the harness-refresh evidence root. */
export const CAPTURE_MAP: readonly MapEntry[] = [
  {
    file: "claude-2.1.312/fresh.ndjson",
    scenario: "seven/01",
    source: "legacy-420/claude/seven-captures/01.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.312/question.ndjson",
    scenario: "questions/01",
    source: "legacy-420/claude/questions-captures/01.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.312/compaction.ndjson",
    scenario: "compaction/turn-05",
    source: "legacy-420/claude/compaction/turn-05.ndjson",
    transform: excerpt("claude-compaction"),
  },
  {
    file: "claude-2.1.312/later-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "legacy-420/claude/compaction/later-recall.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.312/accounting-fresh.native.ndjson",
    scenario: "context/accounting-fresh",
    source: "legacy-420/claude/context/accounting-fresh.native.ndjson",
    transform: { kind: "native-line" },
  },
  {
    file: "claude-2.1.312/accounting-resume.native.ndjson",
    scenario: "context/accounting-resume",
    source: "legacy-420/claude/context/accounting-resume.native.ndjson",
    transform: { kind: "native-line" },
  },
  {
    file: "claude-2.1.312/accounting-fresh.proof.snapshot.json",
    scenario: "context/accounting-fresh",
    source: "legacy-420/claude/context/accounting-fresh.proof.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.312/accounting-resume.proof.snapshot.json",
    scenario: "context/accounting-resume",
    source: "legacy-420/claude/context/accounting-resume.proof.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.312/accounting-source-hashes.snapshot.json",
    scenario: "context/source-hashes",
    source: "legacy-420/claude/context/accounting-source-hashes.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.312/seven.snapshot.json",
    scenario: "seven",
    source: "legacy-420/claude/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.312/questions.snapshot.json",
    scenario: "questions",
    source: "legacy-420/claude/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.312/version-source.snapshot.json",
    scenario: "version-source",
    source: "legacy-420/claude/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "claude-2.1.312/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  {
    file: "codex-0.165.0/fresh.ndjson",
    scenario: "seven/01",
    source: "legacy-420/codex/seven-captures/01.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.165.0/question.ndjson",
    scenario: "questions/01",
    source: "legacy-420/codex/questions-captures/01.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.165.0/later-recall.ndjson",
    scenario: "compaction/turn-03",
    source: "legacy-420/codex/compaction/turn-03.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.165.0/native-store-metadata.snapshot.json",
    scenario: "compaction/native-store-metadata",
    source: "legacy-420/codex/compaction/native-store-metadata.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.165.0/models.rpc.ndjson",
    scenario: "app-server/model-list",
    source: "legacy-420/codex/app-server/models.rpc.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "codex-0.165.0/models-all.rpc.ndjson",
    scenario: "app-server/model-list-include-hidden",
    source: "legacy-420/codex/app-server/models-all.rpc.ndjson",
    transform: { kind: "copied" },
  },
  ...["ThreadStartParams", "ThreadResumeParams", "TurnStartParams", "TurnSteerParams"].map(
    (type): MapEntry => ({
      file: `codex-0.165.0/${type}.schema.snapshot.json`,
      scenario: `app-server/schema/${type}`,
      source: `legacy-420/codex/schemas/${type}.schema.snapshot.json`,
      transform: { kind: "copied" },
    }),
  ),
  {
    file: "codex-0.165.0/seven.snapshot.json",
    scenario: "seven",
    source: "legacy-420/codex/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.165.0/questions.snapshot.json",
    scenario: "questions",
    source: "legacy-420/codex/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.165.0/version-source.snapshot.json",
    scenario: "version-source",
    source: "legacy-420/codex/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "codex-0.165.0/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  {
    file: "codex-0.171.0/fresh.ndjson",
    scenario: "seven/01",
    source: "codex/seven-captures/01.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.171.0/question.ndjson",
    scenario: "questions/01",
    source: "codex/questions-captures/01.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.171.0/later-recall.ndjson",
    scenario: "compaction/turn-03",
    source: "codex/compaction/turn-03.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.171.0/native-store-metadata.snapshot.json",
    scenario: "compaction/native-store-metadata",
    source: "codex/compaction/native-store-metadata.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.171.0/models.rpc.ndjson",
    scenario: "app-server/model-list",
    source: "codex/app-server/models.rpc.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "codex-0.171.0/models-all.rpc.ndjson",
    scenario: "app-server/model-list-include-hidden",
    source: "codex/app-server/models-all.rpc.ndjson",
    transform: { kind: "copied" },
  },
  ...["ThreadStartParams", "ThreadResumeParams", "TurnStartParams", "TurnSteerParams"].map(
    (type): MapEntry => ({
      file: `codex-0.171.0/${type}.schema.snapshot.json`,
      scenario: `app-server/schema/${type}`,
      source: `codex/schemas/${type}.schema.snapshot.json`,
      transform: { kind: "copied" },
    }),
  ),
  {
    file: "codex-0.171.0/seven.snapshot.json",
    scenario: "seven",
    source: "codex/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.171.0/questions.snapshot.json",
    scenario: "questions",
    source: "codex/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.171.0/version-source.snapshot.json",
    scenario: "version-source",
    source: "codex/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "codex-0.171.0/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  {
    file: "codex-0.172.0/fresh.ndjson",
    scenario: "seven/01",
    source: "codex-172/seven-captures/01.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.172.0/question.ndjson",
    scenario: "questions/01",
    source: "codex-172/questions-captures/01.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.172.0/later-recall.ndjson",
    scenario: "compaction/turn-03",
    source: "codex-172/compaction/turn-03.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.172.0/native-store-metadata.snapshot.json",
    scenario: "compaction/native-store-metadata",
    source: "codex-172/compaction/native-store-metadata.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.172.0/resume-sandbox-summary.snapshot.json",
    scenario: "resume-sandbox/summary",
    source: "codex-172/resume-sandbox/resume-sandbox-summary.json",
    transform: snapshot,
  },
  {
    file: "codex-0.172.0/resume-sandbox-a2.ndjson",
    scenario: "resume-sandbox/a2-bare-resume",
    source: "codex-172/resume-sandbox/a2-bare-resume.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.172.0/resume-sandbox-a3.ndjson",
    scenario: "resume-sandbox/a3-override-resume",
    source: "codex-172/resume-sandbox/a3-override-resume.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.172.0/models.rpc.ndjson",
    scenario: "app-server/model-list",
    source: "codex-172/app-server/models.rpc.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "codex-0.172.0/models-all.rpc.ndjson",
    scenario: "app-server/model-list-include-hidden",
    source: "codex-172/app-server/models-all.rpc.ndjson",
    transform: { kind: "copied" },
  },
  ...["ThreadStartParams", "ThreadResumeParams", "TurnStartParams", "TurnSteerParams"].map(
    (type): MapEntry => ({
      file: `codex-0.172.0/${type}.schema.snapshot.json`,
      scenario: `app-server/schema/${type}`,
      source: `codex-172/schemas/${type}.schema.snapshot.json`,
      transform: { kind: "copied" },
    }),
  ),
  {
    file: "codex-0.172.0/seven.snapshot.json",
    scenario: "seven",
    source: "codex-172/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.172.0/questions.snapshot.json",
    scenario: "questions",
    source: "codex-172/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.172.0/version-source.snapshot.json",
    scenario: "version-source",
    source: "codex-172/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "codex-0.172.0/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  {
    file: "codex-0.173.0/fresh.ndjson",
    scenario: "seven/01",
    source: "codex-173/seven-captures/01.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.173.0/question.ndjson",
    scenario: "questions/01",
    source: "codex-173/questions-captures/01.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.173.0/later-recall.ndjson",
    scenario: "compaction/turn-03",
    source: "codex-173/compaction/turn-03.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.173.0/native-store-metadata.snapshot.json",
    scenario: "compaction/native-store-metadata",
    source: "codex-173/compaction/native-store-metadata.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.173.0/resume-sandbox-summary.snapshot.json",
    scenario: "resume-sandbox/summary",
    source: "codex-173/resume-sandbox/resume-sandbox-summary.json",
    transform: snapshot,
  },
  {
    file: "codex-0.173.0/resume-sandbox-a2.ndjson",
    scenario: "resume-sandbox/a2-bare-resume",
    source: "codex-173/resume-sandbox/a2-bare-resume.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.173.0/resume-sandbox-a3.ndjson",
    scenario: "resume-sandbox/a3-override-resume",
    source: "codex-173/resume-sandbox/a3-override-resume.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.173.0/models.rpc.ndjson",
    scenario: "app-server/model-list",
    source: "codex-173/app-server/models.rpc.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "codex-0.173.0/models-all.rpc.ndjson",
    scenario: "app-server/model-list-include-hidden",
    source: "codex-173/app-server/models-all.rpc.ndjson",
    transform: { kind: "copied" },
  },
  ...["ThreadStartParams", "ThreadResumeParams", "TurnStartParams", "TurnSteerParams"].map(
    (type): MapEntry => ({
      file: `codex-0.173.0/${type}.schema.snapshot.json`,
      scenario: `app-server/schema/${type}`,
      source: `codex-173/schemas/${type}.schema.snapshot.json`,
      transform: { kind: "copied" },
    }),
  ),
  {
    file: "codex-0.173.0/seven.snapshot.json",
    scenario: "seven",
    source: "codex-173/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.173.0/questions.snapshot.json",
    scenario: "questions",
    source: "codex-173/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.173.0/version-source.snapshot.json",
    scenario: "version-source",
    source: "codex-173/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "codex-0.173.0/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  {
    file: "codex-0.174.0/fresh.ndjson",
    scenario: "seven/01",
    source: "codex-174/seven-captures/01.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.174.0/question.ndjson",
    scenario: "questions/01",
    source: "codex-174/questions-captures/01.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.174.0/later-recall.ndjson",
    scenario: "compaction/turn-03",
    source: "codex-174/compaction/turn-03.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.174.0/native-store-metadata.snapshot.json",
    scenario: "compaction/native-store-metadata",
    source: "codex-174/compaction/native-store-metadata.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.174.0/resume-sandbox-summary.snapshot.json",
    scenario: "resume-sandbox/summary",
    source: "codex-174/resume-sandbox/resume-sandbox-summary.json",
    transform: snapshot,
  },
  {
    file: "codex-0.174.0/resume-sandbox-a2.ndjson",
    scenario: "resume-sandbox/a2-bare-resume",
    source: "codex-174/resume-sandbox/a2-bare-resume.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.174.0/resume-sandbox-a3.ndjson",
    scenario: "resume-sandbox/a3-override-resume",
    source: "codex-174/resume-sandbox/a3-override-resume.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.174.0/models.rpc.ndjson",
    scenario: "app-server/model-list",
    source: "codex-174/app-server/models.rpc.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "codex-0.174.0/models-all.rpc.ndjson",
    scenario: "app-server/model-list-include-hidden",
    source: "codex-174/app-server/models-all.rpc.ndjson",
    transform: { kind: "copied" },
  },
  ...["ThreadStartParams", "ThreadResumeParams", "TurnStartParams", "TurnSteerParams"].map(
    (type): MapEntry => ({
      file: `codex-0.174.0/${type}.schema.snapshot.json`,
      scenario: `app-server/schema/${type}`,
      source: `codex-174/schemas/${type}.schema.snapshot.json`,
      transform: { kind: "copied" },
    }),
  ),
  {
    file: "codex-0.174.0/seven.snapshot.json",
    scenario: "seven",
    source: "codex-174/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.174.0/questions.snapshot.json",
    scenario: "questions",
    source: "codex-174/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.174.0/version-source.snapshot.json",
    scenario: "version-source",
    source: "codex-174/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "codex-0.174.0/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  {
    file: "codex-0.177.3/models.rpc.ndjson",
    scenario: "app-server/model-list",
    source: "codex-1773/app-server/models.rpc.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "codex-0.177.3/models-all.rpc.ndjson",
    scenario: "app-server/model-list-include-hidden",
    source: "codex-1773/app-server/models-all.rpc.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "codex-0.180.0/fresh.ndjson",
    scenario: "seven/01",
    source: "codex-180/seven-captures/01.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.180.0/question.ndjson",
    scenario: "questions/01",
    source: "codex-180/questions-captures/01.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.180.0/later-recall.ndjson",
    scenario: "compaction/turn-03",
    source: "codex-180/compaction/turn-03.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.180.0/native-store-metadata.snapshot.json",
    scenario: "compaction/native-store-metadata",
    source: "codex-180/compaction/native-store-metadata.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.180.0/resume-sandbox-summary.snapshot.json",
    scenario: "resume-sandbox/summary",
    source: "codex-180/resume-sandbox/resume-sandbox-summary.json",
    transform: snapshot,
  },
  {
    file: "codex-0.180.0/resume-sandbox-a2.ndjson",
    scenario: "resume-sandbox/a2-bare-resume",
    source: "codex-180/resume-sandbox/a2-bare-resume.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.180.0/resume-sandbox-a3.ndjson",
    scenario: "resume-sandbox/a3-override-resume",
    source: "codex-180/resume-sandbox/a3-override-resume.ndjson",
    transform: excerpt("codex"),
  },
  {
    file: "codex-0.180.0/models.rpc.ndjson",
    scenario: "app-server/model-list",
    source: "codex-180/app-server/models.rpc.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "codex-0.180.0/models-all.rpc.ndjson",
    scenario: "app-server/model-list-include-hidden",
    source: "codex-180/app-server/models-all.rpc.ndjson",
    transform: { kind: "copied" },
  },
  ...["ThreadStartParams", "ThreadResumeParams", "TurnStartParams", "TurnSteerParams"].map(
    (type): MapEntry => ({
      file: `codex-0.180.0/${type}.schema.snapshot.json`,
      scenario: `app-server/schema/${type}`,
      source: `codex-180/schemas/${type}.schema.snapshot.json`,
      transform: { kind: "copied" },
    }),
  ),
  {
    file: "codex-0.180.0/seven.snapshot.json",
    scenario: "seven",
    source: "codex-180/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.180.0/questions.snapshot.json",
    scenario: "questions",
    source: "codex-180/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "codex-0.180.0/version-source.snapshot.json",
    scenario: "version-source",
    source: "codex-180/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "codex-0.180.0/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  {
    file: "pi-1.4.0/fresh.ndjson",
    scenario: "seven/01",
    source: "legacy-420/pi/seven-captures/01.ndjson",
    transform: excerpt("pi"),
  },
  {
    file: "pi-1.4.0/question.ndjson",
    scenario: "questions/01",
    source: "legacy-420/pi/questions-captures/01.ndjson",
    transform: excerpt("pi-last-assistant"),
  },
  {
    file: "pi-1.4.0/compaction.ndjson",
    scenario: "json/r950000/turn-01",
    source: "legacy-420/pi/json/r950000/turn-01.ndjson",
    transform: excerpt("pi-compaction"),
  },
  {
    file: "pi-1.4.0/later-recall.ndjson",
    scenario: "json/r950000/later-recall",
    source: "legacy-420/pi/json/r950000/later-recall.ndjson",
    transform: excerpt("pi"),
  },
  {
    file: "pi-1.4.0/compaction-rpc.ndjson",
    scenario: "rpc/rpc-stream",
    source: "legacy-420/pi/rpc/rpc-stream.ndjson",
    transform: excerpt("pi-compaction-rpc"),
  },
  {
    file: "pi-1.4.0/installed-compactions.snapshot.json",
    scenario: "json/installed-compactions",
    source: "legacy-420/pi/json/installed-compactions.snapshot.json",
    transform: { kind: "snapshot", policy: "pi-installed-compactions" },
  },
  {
    file: "pi-1.4.0/seven.snapshot.json",
    scenario: "seven",
    source: "legacy-420/pi/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "pi-1.4.0/questions.snapshot.json",
    scenario: "questions",
    source: "legacy-420/pi/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "pi-1.4.0/version-source.snapshot.json",
    scenario: "version-source",
    source: "legacy-420/pi/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "pi-1.4.0/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  {
    file: "antigravity-1.5.13/fresh.ndjson",
    scenario: "seven/01",
    source: "antigravity/seven-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.5.13/question.ndjson",
    scenario: "questions/01",
    source: "antigravity/questions-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.5.13/compaction.ndjson",
    scenario: "compaction/session-capture",
    source: "antigravity/compaction/captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.5.13/later-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "antigravity/compaction/captures/02.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.5.13/models.txt",
    scenario: "models",
    source: "antigravity/models.txt",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.5.13/seven.snapshot.json",
    scenario: "seven",
    source: "antigravity/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.5.13/questions.snapshot.json",
    scenario: "questions",
    source: "antigravity/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.5.13/version-source.snapshot.json",
    scenario: "version-source",
    source: "antigravity/version-source.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.5.13/version.txt",
    scenario: "anchor",
    transform: { kind: "version-anchor" },
  },
  {
    file: "antigravity-1.5.21/fresh.ndjson",
    scenario: "seven/01",
    source: "antigravity-1-5-21/seven-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.5.21/question.ndjson",
    scenario: "questions/01",
    source: "antigravity-1-5-21/questions-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.5.21/compaction.ndjson",
    scenario: "compaction/session-capture",
    source: "antigravity-1-5-21/mini-verify-post-signin/compaction/compaction.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.5.21/later-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "antigravity-1-5-21/mini-verify-post-signin/compaction/later-recall.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.5.21/models.txt",
    scenario: "models",
    source: "antigravity-1-5-21/models.txt",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.5.21/seven.snapshot.json",
    scenario: "seven",
    source: "antigravity-1-5-21/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.5.21/questions.snapshot.json",
    scenario: "questions",
    source: "antigravity-1-5-21/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.5.21/version-source.snapshot.json",
    scenario: "version-source",
    source: "antigravity-1-5-21/version-source.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.5.21/version.txt",
    scenario: "anchor",
    transform: { kind: "version-anchor" },
  },
  {
    file: "antigravity-1.5.24/fresh.ndjson",
    scenario: "seven/01",
    source: "antigravity-1-5-24/seven-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.5.24/question.ndjson",
    scenario: "questions/01",
    source: "antigravity-1-5-24/questions-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.5.24/compaction.ndjson",
    scenario: "compaction/session-capture",
    source: "antigravity-1-5-24/compaction/captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.5.24/later-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "antigravity-1-5-24/compaction/captures/02.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.5.24/models.txt",
    scenario: "models",
    source: "antigravity-1-5-24/models.txt",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.5.24/seven.snapshot.json",
    scenario: "seven",
    source: "antigravity-1-5-24/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.5.24/questions.snapshot.json",
    scenario: "questions",
    source: "antigravity-1-5-24/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.5.24/version-source.snapshot.json",
    scenario: "version-source",
    source: "antigravity-1-5-24/version-source.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.5.24/version.txt",
    scenario: "anchor",
    transform: { kind: "version-anchor" },
  },
  {
    file: "antigravity-1.6.4/fresh.ndjson",
    scenario: "seven/01",
    source: "antigravity-1-6-4/seven-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.6.4/question.ndjson",
    scenario: "questions/01",
    source: "antigravity-1-6-4/questions-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.6.4/compaction.ndjson",
    scenario: "compaction/session-capture",
    source: "antigravity-1-6-4/compaction/captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.6.4/later-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "antigravity-1-6-4/compaction/captures/02.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.6.4/models.txt",
    scenario: "models",
    source: "antigravity-1-6-4/models.txt",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.6.4/seven.snapshot.json",
    scenario: "seven",
    source: "antigravity-1-6-4/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.6.4/questions.snapshot.json",
    scenario: "questions",
    source: "antigravity-1-6-4/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.6.4/version-source.snapshot.json",
    scenario: "version-source",
    source: "antigravity-1-6-4/version-source.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.6.4/version.txt",
    scenario: "anchor",
    transform: { kind: "version-anchor" },
  },
  {
    file: "antigravity-1.6.5/fresh.ndjson",
    scenario: "seven/01",
    source: "antigravity-1-6-5/seven-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.6.5/question.ndjson",
    scenario: "questions/01",
    source: "antigravity-1-6-5/questions-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.6.5/compaction.ndjson",
    scenario: "compaction/session-capture",
    source: "antigravity-1-6-5/compaction/captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.6.5/later-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "antigravity-1-6-5/compaction/captures/02.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.6.5/models.txt",
    scenario: "models",
    source: "antigravity-1-6-5/models.txt",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.6.5/seven.snapshot.json",
    scenario: "seven",
    source: "antigravity-1-6-5/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.6.5/questions.snapshot.json",
    scenario: "questions",
    source: "antigravity-1-6-5/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.6.5/version-source.snapshot.json",
    scenario: "version-source",
    source: "antigravity-1-6-5/version-source.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.6.5/version.txt",
    scenario: "anchor",
    transform: { kind: "version-anchor" },
  },
  {
    file: "antigravity-1.6.7/fresh.ndjson",
    scenario: "seven/01",
    source: "antigravity-1-6-7/seven-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.6.7/question.ndjson",
    scenario: "questions/01",
    source: "antigravity-1-6-7/questions-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.6.7/compaction.ndjson",
    scenario: "compaction/session-capture",
    source: "antigravity-1-6-7/compaction/captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.6.7/later-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "antigravity-1-6-7/compaction/captures/02.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.6.7/models.txt",
    scenario: "models",
    source: "antigravity-1-6-7/models.txt",
    transform: { kind: "copied" },
  },
  {
    file: "antigravity-1.6.7/seven.snapshot.json",
    scenario: "seven",
    source: "antigravity-1-6-7/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.6.7/questions.snapshot.json",
    scenario: "questions",
    source: "antigravity-1-6-7/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.6.7/version-source.snapshot.json",
    scenario: "version-source",
    source: "antigravity-1-6-7/version-source.snapshot.json",
    transform: snapshot,
  },
  {
    file: "antigravity-1.6.7/version.txt",
    scenario: "anchor",
    transform: { kind: "version-anchor" },
  },
  {
    file: "pi-1.6.0/fresh.ndjson",
    scenario: "seven/01",
    source: "pi-1.6.0/seven-captures/01.ndjson",
    transform: excerpt("pi"),
  },
  {
    file: "pi-1.6.0/question.ndjson",
    scenario: "questions/01",
    source: "pi-1.6.0/questions-captures/01.ndjson",
    transform: excerpt("pi-last-assistant"),
  },
  {
    file: "pi-1.6.0/compaction.ndjson",
    scenario: "json/r985000/turn-01",
    source: "pi-1.6.0/json/r985000/turn-01.ndjson",
    transform: excerpt("pi-compaction"),
  },
  {
    file: "pi-1.6.0/later-recall.ndjson",
    scenario: "json/r985000/later-recall-2",
    source: "pi-1.6.0/json/r985000/later-recall-2.ndjson",
    transform: excerpt("pi"),
  },
  {
    file: "pi-1.6.0/compaction-rpc.ndjson",
    scenario: "rpc/rpc-stream",
    source: "pi-1.6.0/rpc-final/rpc-stream.ndjson",
    transform: excerpt("pi-compaction-rpc"),
  },
  {
    file: "pi-1.6.0/installed-compactions.snapshot.json",
    scenario: "json/installed-compactions",
    source: "pi-1.6.0/json/installed-compactions.snapshot.json",
    transform: { kind: "snapshot", policy: "pi-installed-compactions" },
  },
  {
    file: "pi-1.6.0/seven.snapshot.json",
    scenario: "seven",
    source: "pi-1.6.0/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "pi-1.6.0/questions.snapshot.json",
    scenario: "questions",
    source: "pi-1.6.0/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "pi-1.6.0/version-source.snapshot.json",
    scenario: "version-source",
    source: "pi-1.6.0/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "pi-1.6.0/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  {
    file: "pi-1.7.0/fresh.ndjson",
    scenario: "seven/01",
    source: "pi-1.7.0/seven-captures/01.ndjson",
    transform: excerpt("pi"),
  },
  {
    file: "pi-1.7.0/question.ndjson",
    scenario: "questions/01",
    source: "pi-1.7.0/questions-captures/01.ndjson",
    transform: excerpt("pi-last-assistant"),
  },
  {
    file: "pi-1.7.0/compaction.ndjson",
    scenario: "json/r985000-k50/turn-02",
    source: "pi-1.7.0/json/r985000-k50/turn-02.ndjson",
    transform: excerpt("pi-compaction"),
  },
  {
    file: "pi-1.7.0/later-recall.ndjson",
    scenario: "json/r985000-k50/later-recall",
    source: "pi-1.7.0/json/r985000-k50/later-recall.ndjson",
    transform: excerpt("pi"),
  },
  {
    file: "pi-1.7.0/compaction-rpc.ndjson",
    scenario: "rpc/rpc-stream",
    source: "pi-1.7.0/rpc-final/rpc-stream.ndjson",
    transform: excerpt("pi-compaction-rpc"),
  },
  {
    file: "pi-1.7.0/installed-compactions.snapshot.json",
    scenario: "json/installed-compactions",
    source: "pi-1.7.0/json/installed-compactions.snapshot.json",
    transform: { kind: "snapshot", policy: "pi-installed-compactions" },
  },
  {
    file: "pi-1.7.0/seven.snapshot.json",
    scenario: "seven",
    source: "pi-1.7.0/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "pi-1.7.0/questions.snapshot.json",
    scenario: "questions",
    source: "pi-1.7.0/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "pi-1.7.0/version-source.snapshot.json",
    scenario: "version-source",
    source: "pi-1.7.0/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "pi-1.7.0/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  {
    file: "pi-1.8.0/fresh.ndjson",
    scenario: "seven/01",
    source: "pi/seven-captures/01.ndjson",
    transform: excerpt("pi"),
  },
  {
    file: "pi-1.8.0/question.ndjson",
    scenario: "questions/01",
    source: "pi/questions-captures/01.ndjson",
    transform: excerpt("pi-last-assistant"),
  },
  {
    file: "pi-1.8.0/compaction.ndjson",
    scenario: "json/r260000-k50/turn-02",
    source: "pi/json/r260000-k50/turn-02.ndjson",
    transform: excerpt("pi-compaction"),
  },
  {
    file: "pi-1.8.0/later-recall.ndjson",
    scenario: "json/r260000-k50/later-recall",
    source: "pi/json/r260000-k50/later-recall.ndjson",
    transform: excerpt("pi"),
  },
  {
    file: "pi-1.8.0/compaction-rpc.ndjson",
    scenario: "rpc/rpc-stream",
    source: "pi/rpc-final/rpc-stream.ndjson",
    transform: excerpt("pi-compaction-rpc"),
  },
  {
    file: "pi-1.8.0/later-recall-rpc.ndjson",
    scenario: "rpc/later-recall",
    source: "pi/rpc-final/later-recall.ndjson",
    transform: excerpt("pi"),
  },
  {
    file: "pi-1.8.0/installed-compactions.snapshot.json",
    scenario: "json/installed-compactions",
    source: "pi/json/installed-compactions.snapshot.json",
    transform: { kind: "snapshot", policy: "pi-installed-compactions" },
  },
  {
    file: "pi-1.8.0/installed-compactions-rpc.snapshot.json",
    scenario: "rpc/installed-compactions",
    source: "pi/rpc-final/installed-compactions.snapshot.json",
    transform: { kind: "snapshot", policy: "pi-installed-compactions" },
  },
  {
    file: "pi-1.8.0/seven.snapshot.json",
    scenario: "seven",
    source: "pi/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "pi-1.8.0/questions.snapshot.json",
    scenario: "questions",
    source: "pi/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "pi-1.8.0/version-source.snapshot.json",
    scenario: "version-source",
    source: "pi/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "pi-1.8.0/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  // The 1.11.0 sources live under the pi-1110 prefix of the nightly
  // evidence root (.scratch/pi-reverify-1.11.0).
  {
    file: "pi-1.11.0/fresh.ndjson",
    scenario: "seven/01",
    source: "pi-1110/seven-captures/01.ndjson",
    transform: excerpt("pi"),
  },
  {
    file: "pi-1.11.0/question.ndjson",
    scenario: "questions/01",
    source: "pi-1110/questions-captures/01.ndjson",
    transform: excerpt("pi-last-assistant"),
  },
  {
    file: "pi-1.11.0/compaction.ndjson",
    scenario: "json/r985000-k50/turn-02",
    source: "pi-1110/json/r985000-k50/turn-02.ndjson",
    transform: excerpt("pi-compaction"),
  },
  {
    file: "pi-1.11.0/later-recall.ndjson",
    scenario: "json/r985000-k50/later-recall",
    source: "pi-1110/json/r985000-k50/later-recall.ndjson",
    transform: excerpt("pi"),
  },
  {
    file: "pi-1.11.0/compaction-rpc.ndjson",
    scenario: "rpc/rpc-stream",
    source: "pi-1110/rpc-final/rpc-stream.ndjson",
    transform: excerpt("pi-compaction-rpc"),
  },
  {
    file: "pi-1.11.0/later-recall-rpc.ndjson",
    scenario: "rpc/later-recall",
    source: "pi-1110/rpc-final/later-recall.ndjson",
    transform: excerpt("pi"),
  },
  {
    file: "pi-1.11.0/installed-compactions.snapshot.json",
    scenario: "json/installed-compactions",
    source: "pi-1110/json/installed-compactions.snapshot.json",
    transform: { kind: "snapshot", policy: "pi-installed-compactions" },
  },
  {
    file: "pi-1.11.0/installed-compactions-rpc.snapshot.json",
    scenario: "rpc/installed-compactions",
    source: "pi-1110/rpc-final/installed-compactions.snapshot.json",
    transform: { kind: "snapshot", policy: "pi-installed-compactions" },
  },
  {
    file: "pi-1.11.0/seven.snapshot.json",
    scenario: "seven",
    source: "pi-1110/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "pi-1.11.0/questions.snapshot.json",
    scenario: "questions",
    source: "pi-1110/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "pi-1.11.0/version-source.snapshot.json",
    scenario: "version-source",
    source: "pi-1110/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "pi-1.11.0/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  // The 1.12.0 sources live under the pi-1120 prefix of the nightly
  // evidence root (.scratch/pi-reverify-1.12.0).
  {
    file: "pi-1.12.0/fresh.ndjson",
    scenario: "seven/01",
    source: "pi-1120/seven-captures/01.ndjson",
    transform: excerpt("pi"),
  },
  {
    file: "pi-1.12.0/question.ndjson",
    scenario: "questions/01",
    source: "pi-1120/questions-captures/01.ndjson",
    transform: excerpt("pi-last-assistant"),
  },
  {
    file: "pi-1.12.0/compaction.ndjson",
    scenario: "json/r985000-k50/turn-02",
    source: "pi-1120/json/r985000-k50/turn-02.ndjson",
    transform: excerpt("pi-compaction"),
  },
  {
    file: "pi-1.12.0/later-recall.ndjson",
    scenario: "json/r985000-k50/later-recall",
    source: "pi-1120/json/r985000-k50/later-recall.ndjson",
    transform: excerpt("pi"),
  },
  {
    file: "pi-1.12.0/compaction-rpc.ndjson",
    scenario: "rpc/rpc-stream",
    source: "pi-1120/rpc-final/rpc-stream.ndjson",
    transform: excerpt("pi-compaction-rpc"),
  },
  {
    file: "pi-1.12.0/later-recall-rpc.ndjson",
    scenario: "rpc/later-recall",
    source: "pi-1120/rpc-final/later-recall.ndjson",
    transform: excerpt("pi"),
  },
  {
    file: "pi-1.12.0/installed-compactions.snapshot.json",
    scenario: "json/installed-compactions",
    source: "pi-1120/json/installed-compactions.snapshot.json",
    transform: { kind: "snapshot", policy: "pi-installed-compactions" },
  },
  {
    file: "pi-1.12.0/installed-compactions-rpc.snapshot.json",
    scenario: "rpc/installed-compactions",
    source: "pi-1120/rpc-final/installed-compactions.snapshot.json",
    transform: { kind: "snapshot", policy: "pi-installed-compactions" },
  },
  {
    file: "pi-1.12.0/seven.snapshot.json",
    scenario: "seven",
    source: "pi-1120/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "pi-1.12.0/questions.snapshot.json",
    scenario: "questions",
    source: "pi-1120/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "pi-1.12.0/version-source.snapshot.json",
    scenario: "version-source",
    source: "pi-1120/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "pi-1.12.0/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  // The 2.1.329 sources live under the harness-330 evidence root's
  // claude-329 symlink, which points at the earlier evidence/harness/claude
  // tree; the claude/ prefix beside it is the 2.1.330 capture.
  // The 2.1.329 sources live under the claude-reverify-2.1.333 evidence
  // root's claude-329 symlink (the earlier evidence/harness/claude tree) and
  // the 2.1.330 sources under its claude-330 symlink (the harness-330 root's
  // claude tree); the claude/ prefix beside them is the 2.1.333 capture.
  {
    file: "claude-2.1.329/fresh.ndjson",
    scenario: "seven/01",
    source: "claude-329/seven-captures/01.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.329/question.ndjson",
    scenario: "questions/01",
    source: "claude-329/questions-captures/01.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.329/compaction.ndjson",
    scenario: "compaction/turn-05",
    source: "claude-329/compaction/turn-05.ndjson",
    transform: excerpt("claude-compaction"),
  },
  {
    file: "claude-2.1.329/later-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "claude-329/compaction/later-recall.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.329/accounting-fresh.native.ndjson",
    scenario: "context/accounting-fresh",
    source: "claude-329/context/accounting-fresh.native.ndjson",
    transform: { kind: "native-line" },
  },
  {
    file: "claude-2.1.329/accounting-resume.native.ndjson",
    scenario: "context/accounting-resume",
    source: "claude-329/context/accounting-resume.native.ndjson",
    transform: { kind: "native-line" },
  },
  {
    file: "claude-2.1.329/accounting-fresh.proof.snapshot.json",
    scenario: "context/accounting-fresh",
    source: "claude-329/context/accounting-fresh.proof.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.329/accounting-resume.proof.snapshot.json",
    scenario: "context/accounting-resume",
    source: "claude-329/context/accounting-resume.proof.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.329/accounting-source-hashes.snapshot.json",
    scenario: "context/source-hashes",
    source: "claude-329/context/accounting-source-hashes.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.329/seven.snapshot.json",
    scenario: "seven",
    source: "claude-329/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.329/questions.snapshot.json",
    scenario: "questions",
    source: "claude-329/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.329/version-source.snapshot.json",
    scenario: "version-source",
    source: "claude-329/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "claude-2.1.329/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  {
    file: "claude-2.1.330/fresh.ndjson",
    scenario: "seven/01",
    source: "claude-330/seven-captures/01.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.330/question.ndjson",
    scenario: "questions/01",
    source: "claude-330/questions-captures/01.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.330/compaction.ndjson",
    scenario: "compaction/turn-05",
    source: "claude-330/compaction/turn-05.ndjson",
    transform: excerpt("claude-compaction"),
  },
  {
    file: "claude-2.1.330/later-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "claude-330/compaction/later-recall.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.330/accounting-fresh.native.ndjson",
    scenario: "context/accounting-fresh",
    source: "claude-330/context/accounting-fresh.native.ndjson",
    transform: { kind: "native-line" },
  },
  {
    file: "claude-2.1.330/accounting-resume.native.ndjson",
    scenario: "context/accounting-resume",
    source: "claude-330/context/accounting-resume.native.ndjson",
    transform: { kind: "native-line" },
  },
  {
    file: "claude-2.1.330/accounting-fresh.proof.snapshot.json",
    scenario: "context/accounting-fresh",
    source: "claude-330/context/accounting-fresh.proof.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.330/accounting-resume.proof.snapshot.json",
    scenario: "context/accounting-resume",
    source: "claude-330/context/accounting-resume.proof.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.330/accounting-source-hashes.snapshot.json",
    scenario: "context/source-hashes",
    source: "claude-330/context/accounting-source-hashes.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.330/seven.snapshot.json",
    scenario: "seven",
    source: "claude-330/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.330/questions.snapshot.json",
    scenario: "questions",
    source: "claude-330/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.330/version-source.snapshot.json",
    scenario: "version-source",
    source: "claude-330/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "claude-2.1.330/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  {
    file: "claude-2.1.333/fresh.ndjson",
    scenario: "seven/01",
    source: "claude/seven-captures/01.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.333/question.ndjson",
    scenario: "questions/01",
    source: "claude/questions-captures/01.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.333/compaction.ndjson",
    scenario: "compaction/turn-05",
    source: "claude/compaction/turn-05.ndjson",
    transform: excerpt("claude-compaction"),
  },
  {
    file: "claude-2.1.333/later-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "claude/compaction/later-recall.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.333/accounting-fresh.native.ndjson",
    scenario: "context/accounting-fresh",
    source: "claude/context/accounting-fresh.native.ndjson",
    transform: { kind: "native-line" },
  },
  {
    file: "claude-2.1.333/accounting-resume.native.ndjson",
    scenario: "context/accounting-resume",
    source: "claude/context/accounting-resume.native.ndjson",
    transform: { kind: "native-line" },
  },
  {
    file: "claude-2.1.333/accounting-fresh.proof.snapshot.json",
    scenario: "context/accounting-fresh",
    source: "claude/context/accounting-fresh.proof.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.333/accounting-resume.proof.snapshot.json",
    scenario: "context/accounting-resume",
    source: "claude/context/accounting-resume.proof.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.333/accounting-source-hashes.snapshot.json",
    scenario: "context/source-hashes",
    source: "claude/context/accounting-source-hashes.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.333/seven.snapshot.json",
    scenario: "seven",
    source: "claude/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.333/questions.snapshot.json",
    scenario: "questions",
    source: "claude/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.333/version-source.snapshot.json",
    scenario: "version-source",
    source: "claude/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "claude-2.1.333/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  // The 2.1.334 sources live under the claude-reverify-2.1.334 evidence
  // root's claude-334 symlink (its own claude tree); the claude/ entries
  // above resolve to the 2.1.333 tree in that root instead.
  {
    file: "claude-2.1.334/fresh.ndjson",
    scenario: "seven/01",
    source: "claude-334/seven-captures/01.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.334/question.ndjson",
    scenario: "questions/01",
    source: "claude-334/questions-captures/01.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.334/compaction.ndjson",
    scenario: "compaction/turn-05",
    source: "claude-334/compaction/turn-05.ndjson",
    transform: excerpt("claude-compaction"),
  },
  {
    file: "claude-2.1.334/later-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "claude-334/compaction/later-recall.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.334/accounting-fresh.native.ndjson",
    scenario: "context/accounting-fresh",
    source: "claude-334/context/accounting-fresh.native.ndjson",
    transform: { kind: "native-line" },
  },
  {
    file: "claude-2.1.334/accounting-resume.native.ndjson",
    scenario: "context/accounting-resume",
    source: "claude-334/context/accounting-resume.native.ndjson",
    transform: { kind: "native-line" },
  },
  {
    file: "claude-2.1.334/accounting-fresh.proof.snapshot.json",
    scenario: "context/accounting-fresh",
    source: "claude-334/context/accounting-fresh.proof.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.334/accounting-resume.proof.snapshot.json",
    scenario: "context/accounting-resume",
    source: "claude-334/context/accounting-resume.proof.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.334/accounting-source-hashes.snapshot.json",
    scenario: "context/source-hashes",
    source: "claude-334/context/accounting-source-hashes.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.334/seven.snapshot.json",
    scenario: "seven",
    source: "claude-334/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.334/questions.snapshot.json",
    scenario: "questions",
    source: "claude-334/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.334/version-source.snapshot.json",
    scenario: "version-source",
    source: "claude-334/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "claude-2.1.334/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  // The 2.1.336 sources live under the claude-reverify-2.1.336 evidence
  // root's claude-336 symlink (its own claude tree).
  {
    file: "claude-2.1.336/fresh.ndjson",
    scenario: "seven/01",
    source: "claude-336/seven-captures/01.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.336/question.ndjson",
    scenario: "questions/01",
    source: "claude-336/questions-captures/01.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.336/compaction.ndjson",
    scenario: "compaction/turn-05",
    source: "claude-336/compaction/turn-05.ndjson",
    transform: excerpt("claude-compaction"),
  },
  {
    file: "claude-2.1.336/later-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "claude-336/compaction/later-recall.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.336/accounting-fresh.native.ndjson",
    scenario: "context/accounting-fresh",
    source: "claude-336/context/accounting-fresh.native.ndjson",
    transform: { kind: "native-line" },
  },
  {
    file: "claude-2.1.336/accounting-resume.native.ndjson",
    scenario: "context/accounting-resume",
    source: "claude-336/context/accounting-resume.native.ndjson",
    transform: { kind: "native-line" },
  },
  {
    file: "claude-2.1.336/accounting-fresh.proof.snapshot.json",
    scenario: "context/accounting-fresh",
    source: "claude-336/context/accounting-fresh.proof.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.336/accounting-resume.proof.snapshot.json",
    scenario: "context/accounting-resume",
    source: "claude-336/context/accounting-resume.proof.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.336/accounting-source-hashes.snapshot.json",
    scenario: "context/source-hashes",
    source: "claude-336/context/accounting-source-hashes.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.336/seven.snapshot.json",
    scenario: "seven",
    source: "claude-336/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.336/questions.snapshot.json",
    scenario: "questions",
    source: "claude-336/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.336/version-source.snapshot.json",
    scenario: "version-source",
    source: "claude-336/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "claude-2.1.336/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  // The 2.1.358 sources live under the claude-reverify-2.1.358 evidence
  // root's claude-358 symlink (its own claude tree).
  {
    file: "claude-2.1.358/fresh.ndjson",
    scenario: "seven/01",
    source: "claude-358/seven-captures/01.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.358/question.ndjson",
    scenario: "questions/01",
    source: "claude-358/questions-captures/01.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.358/compaction.ndjson",
    scenario: "compaction/turn-05",
    source: "claude-358/compaction/turn-05.ndjson",
    transform: excerpt("claude-compaction"),
  },
  {
    file: "claude-2.1.358/later-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "claude-358/compaction/later-recall.ndjson",
    transform: excerpt("claude"),
  },
  {
    file: "claude-2.1.358/accounting-fresh.native.ndjson",
    scenario: "context/accounting-fresh",
    source: "claude-358/context/accounting-fresh.native.ndjson",
    transform: { kind: "native-line" },
  },
  {
    file: "claude-2.1.358/accounting-resume.native.ndjson",
    scenario: "context/accounting-resume",
    source: "claude-358/context/accounting-resume.native.ndjson",
    transform: { kind: "native-line" },
  },
  {
    file: "claude-2.1.358/accounting-fresh.proof.snapshot.json",
    scenario: "context/accounting-fresh",
    source: "claude-358/context/accounting-fresh.proof.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.358/accounting-resume.proof.snapshot.json",
    scenario: "context/accounting-resume",
    source: "claude-358/context/accounting-resume.proof.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.358/accounting-source-hashes.snapshot.json",
    scenario: "context/source-hashes",
    source: "claude-358/context/accounting-source-hashes.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.358/seven.snapshot.json",
    scenario: "seven",
    source: "claude-358/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.358/questions.snapshot.json",
    scenario: "questions",
    source: "claude-358/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "claude-2.1.358/version-source.snapshot.json",
    scenario: "version-source",
    source: "claude-358/version-source.snapshot.json",
    transform: snapshot,
  },
  { file: "claude-2.1.358/version.txt", scenario: "anchor", transform: { kind: "version-anchor" } },
  {
    file: "muse-1.4.24-R9131.1/seven-01.ndjson",
    scenario: "seven/01",
    source: "muse/seven-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.24-R9131.1/seven-03.ndjson",
    scenario: "seven/03",
    source: "muse/seven-captures/03.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.24-R9131.1/seven-05.ndjson",
    scenario: "seven/05",
    source: "muse/seven-captures/05.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.24-R9131.1/seven-07.ndjson",
    scenario: "seven/07",
    source: "muse/seven-captures/07.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.24-R9131.1/seven-09.ndjson",
    scenario: "seven/09",
    source: "muse/seven-captures/09.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.24-R9131.1/seven-11.ndjson",
    scenario: "seven/11",
    source: "muse/seven-captures/11.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.24-R9131.1/seven-13.ndjson",
    scenario: "seven/13",
    source: "muse/seven-captures/13.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.24-R9131.1/seven-15.ndjson",
    scenario: "seven/15",
    source: "muse/seven-captures/15.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.24-R9131.1/question.ndjson",
    scenario: "questions/01",
    source: "muse/questions-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.24-R9131.1/seven.snapshot.json",
    scenario: "seven",
    source: "muse/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "muse-1.4.24-R9131.1/questions.snapshot.json",
    scenario: "questions",
    source: "muse/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "muse-1.4.24-R9131.1/msp-missing-limit.ndjson",
    scenario: "msp/missing-limit",
    source: "muse-491/msp-missing-limit.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.24-R9131.1/tool-history-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "muse-491/H-adapter/recall.normalized.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.24-R9131.1/threshold-failure.ndjson",
    scenario: "compaction/threshold-failure",
    source: "muse-491/threshold-failure-adapter/events.normalized.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.24-R9131.1/hcn-helper.ndjson",
    scenario: "compaction/held-session-helper",
    source: "muse-491/H-adapter/captures/04.ndjson",
    transform: {
      kind: "excerpt",
      selection: "muse-helper",
      session: "01a1fc18-9e26-7083-a3bd-6d2897d2f90f",
    },
  },
  {
    file: "muse-1.4.24-R9131.1/compaction-records.snapshot.json",
    scenario: "compaction/durable-log",
    source: "muse-491/H-adapter/session.jsonl",
    transform: { kind: "muse-durable-compactions" },
  },
  {
    file: "muse-1.4.24-R9131.1/version.txt",
    scenario: "version-print",
    source: "muse/compaction/summary.json",
    transform: { kind: "muse-version-line", which: "print" },
  },
  {
    file: "muse-1.4.24-R9131.1/build.txt",
    scenario: "version-build",
    source: "muse/compaction/summary.json",
    transform: { kind: "muse-version-line", which: "build" },
  },
  {
    file: "muse-1.4.25-R9361.1/seven-01.ndjson",
    scenario: "seven/01",
    source: "muse-1425/seven-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.25-R9361.1/seven-03.ndjson",
    scenario: "seven/03",
    source: "muse-1425/seven-captures/03.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.25-R9361.1/seven-05.ndjson",
    scenario: "seven/05",
    source: "muse-1425/seven-captures/05.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.25-R9361.1/seven-07.ndjson",
    scenario: "seven/07",
    source: "muse-1425/seven-captures/07.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.25-R9361.1/seven-09.ndjson",
    scenario: "seven/09",
    source: "muse-1425/seven-captures/09.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.25-R9361.1/seven-11.ndjson",
    scenario: "seven/11",
    source: "muse-1425/seven-captures/11.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.25-R9361.1/seven-13.ndjson",
    scenario: "seven/13",
    source: "muse-1425/seven-captures/13.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.25-R9361.1/seven-15.ndjson",
    scenario: "seven/15",
    source: "muse-1425/seven-captures/15.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.25-R9361.1/question.ndjson",
    scenario: "questions/01",
    source: "muse-1425/questions-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.25-R9361.1/seven.snapshot.json",
    scenario: "seven",
    source: "muse-1425/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "muse-1.4.25-R9361.1/questions.snapshot.json",
    scenario: "questions",
    source: "muse-1425/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "muse-1.4.25-R9361.1/msp-missing-limit.ndjson",
    scenario: "msp/missing-limit",
    source: "muse-1425/msp-missing-limit.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.25-R9361.1/tool-history-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "muse-1425/recall.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.25-R9361.1/threshold-failure.ndjson",
    scenario: "compaction/threshold-failure",
    source: "muse-1425/threshold-failure.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.25-R9361.1/hcn-helper.ndjson",
    scenario: "compaction/held-session-helper",
    source: "muse-1425/H-adapter/captures/02.ndjson",
    transform: {
      kind: "excerpt",
      selection: "muse-helper",
      session: "01a234b5-bc2a-7eb0-8c34-a1c64d3020fc",
    },
  },
  {
    file: "muse-1.4.25-R9361.1/msp-view-posthoc.ndjson",
    scenario: "compaction/post-session-view",
    source: "muse-1425/posthoc-view.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.25-R9361.1/compaction-records.snapshot.json",
    scenario: "compaction/durable-log",
    source: "muse-1425/session.jsonl",
    transform: { kind: "muse-durable-compactions" },
  },
  {
    file: "muse-1.4.25-R9361.1/version.txt",
    scenario: "version-print",
    source: "muse-1425/compaction/summary.json",
    transform: { kind: "muse-version-line", which: "print" },
  },
  {
    file: "muse-1.4.25-R9361.1/build.txt",
    scenario: "version-build",
    source: "muse-1425/compaction/summary.json",
    transform: { kind: "muse-version-line", which: "build" },
  },
  {
    file: "muse-1.4.25-R9361.1/help.txt",
    scenario: "version-help",
    source: "muse-1425/help.txt",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.4.25-R9361.1/exec-help.txt",
    scenario: "version-exec-help",
    source: "muse-1425/exec-help.txt",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.5.5-R11585.1/seven-01.ndjson",
    scenario: "seven/01",
    source: "muse-155/seven-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.5.5-R11585.1/seven-03.ndjson",
    scenario: "seven/03",
    source: "muse-155/seven-captures/03.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.5.5-R11585.1/seven-05.ndjson",
    scenario: "seven/05",
    source: "muse-155/seven-captures/05.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.5.5-R11585.1/seven-07.ndjson",
    scenario: "seven/07",
    source: "muse-155/seven-captures/07.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.5.5-R11585.1/seven-09.ndjson",
    scenario: "seven/09",
    source: "muse-155/seven-captures/09.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.5.5-R11585.1/seven-11.ndjson",
    scenario: "seven/11",
    source: "muse-155/seven-captures/11.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.5.5-R11585.1/seven-13.ndjson",
    scenario: "seven/13",
    source: "muse-155/seven-captures/13.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.5.5-R11585.1/seven-15.ndjson",
    scenario: "seven/15",
    source: "muse-155/seven-captures/15.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.5.5-R11585.1/question.ndjson",
    scenario: "questions/01",
    source: "muse-155/questions-captures/01.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.5.5-R11585.1/seven.snapshot.json",
    scenario: "seven",
    source: "muse-155/seven.snapshot.json",
    transform: snapshot,
  },
  {
    file: "muse-1.5.5-R11585.1/questions.snapshot.json",
    scenario: "questions",
    source: "muse-155/questions.snapshot.json",
    transform: snapshot,
  },
  {
    file: "muse-1.5.5-R11585.1/msp-missing-limit.ndjson",
    scenario: "msp/missing-limit",
    source: "muse-155/msp-missing-limit.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.5.5-R11585.1/tool-history-recall.ndjson",
    scenario: "compaction/later-recall",
    source: "muse-155/recall.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.5.5-R11585.1/threshold-failure.ndjson",
    scenario: "compaction/threshold-failure",
    source: "muse-155/threshold-failure.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.5.5-R11585.1/hcn-helper.ndjson",
    scenario: "compaction/held-session-helper",
    source: "muse-155/H-adapter/captures/02.ndjson",
    transform: {
      kind: "excerpt",
      selection: "muse-helper",
      session: "01a2ab34-63b3-7d82-8924-83774cc58b51",
    },
  },
  {
    file: "muse-1.5.5-R11585.1/recall-helper.ndjson",
    scenario: "compaction/resumed-session-helper",
    source: "muse-155/recall-helper/02.ndjson",
    transform: {
      kind: "excerpt",
      selection: "muse-helper",
      session: "01a2ab34-63b3-7d82-8924-83774cc58b51",
    },
  },
  {
    file: "muse-1.5.5-R11585.1/msp-view-posthoc.ndjson",
    scenario: "compaction/post-session-view",
    source: "muse-155/posthoc-view.ndjson",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.5.5-R11585.1/compaction-records.snapshot.json",
    scenario: "compaction/durable-log",
    source: "muse-155/session.jsonl",
    transform: { kind: "muse-durable-compactions" },
  },
  {
    file: "muse-1.5.5-R11585.1/version.txt",
    scenario: "version-print",
    source: "muse-155/compaction/summary.json",
    transform: { kind: "muse-version-line", which: "print" },
  },
  {
    file: "muse-1.5.5-R11585.1/build.txt",
    scenario: "version-build",
    source: "muse-155/compaction/summary.json",
    transform: { kind: "muse-version-line", which: "build" },
  },
  {
    file: "muse-1.5.5-R11585.1/help.txt",
    scenario: "version-help",
    source: "muse-155/help.txt",
    transform: { kind: "copied" },
  },
  {
    file: "muse-1.5.5-R11585.1/exec-help.txt",
    scenario: "version-exec-help",
    source: "muse-155/exec-help.txt",
    transform: { kind: "copied" },
  },
];

// ---------------------------------------------------------------------------
// Receipts
// ---------------------------------------------------------------------------

export type FileReceipt = {
  file: string;
  harness: string;
  version: string;
  scenario: string;
  transform: string;
  sha256: string;
  bytes: number;
  source: { sha256: string; bytes: number; lines: number } | null;
  records?: RecordReceipt[];
  redactions?: RedactionCounts;
};

export type Receipts = { description: string; files: FileReceipt[] };

/** Files the gate covers: every file in the covered directories but the hand-written notes and the captures whose original is gone. */

/** Covered-directory files with no surviving original capture, so no
 * receipt can tie them to one. The muse 1.4.24 help texts were captured
 * straight into the fixture tree during the #491 probes with no raw copy
 * kept, and msp-view-posthoc.ndjson was written directly by its capture
 * script (evidence muse-491/msp-view-posthoc.ts) with no separate raw.
 * They stay uncovered until the next harness refresh captures their raws
 * beside them; every other file in a covered directory must be receipted. */
const UNRECEIPTED: readonly string[] = [
  "muse-1.4.24-R9131.1/help.txt",
  "muse-1.4.24-R9131.1/exec-help.txt",
  "muse-1.4.24-R9131.1/msp-view-posthoc.ndjson",
];

export const coveredFiles = (root: string = fixtureRoot): string[] =>
  coveredDirectories.flatMap((directory) =>
    readdirSync(join(root, directory))
      .filter((name) => name !== "VERIFICATION.md" && !UNRECEIPTED.includes(`${directory}/${name}`))
      .sort()
      .map((name) => `${directory}/${name}`),
  );

/** Operator ownership resolved where Claude discovers skills, agents and commands. */
export const claudeConfigOwners = (captureCwd: string): OwnerLookup => {
  const roots = [process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude")];
  for (let directory = resolve(captureCwd); ; directory = dirname(directory)) {
    roots.push(join(directory, ".claude"));
    if (dirname(directory) === directory) break;
  }
  return (kind, name) =>
    roots.some((root) =>
      kind === "skill"
        ? existsSync(join(root, "skills", name, "SKILL.md"))
        : existsSync(join(root, kind === "agent" ? "agents" : "commands", `${name}.md`)),
    );
};

const formatSnapshot = (text: string) => `${JSON.stringify(JSON.parse(text), null, 2)}\n`;

/** Verify one covered fixture against its original capture and build its receipt. */
export const receiptFor = (
  entry: MapEntry,
  evidenceRoot: string,
  fixtureText: string,
): FileReceipt => {
  const [directory = ""] = entry.file.split("/");
  const separator = directory.indexOf("-");
  const harness = directory.slice(0, separator);
  // The version is everything after the harness name, so build-tagged
  // directories like muse-1.4.24-R9131.1 keep their full version triple.
  const version = directory.slice(separator + 1);
  const base = {
    file: entry.file,
    harness,
    version,
    scenario: entry.scenario,
    transform:
      entry.transform.kind === "excerpt"
        ? `excerpt:${entry.transform.selection}`
        : entry.transform.kind === "muse-version-line"
          ? `muse-version-line:${entry.transform.which}`
          : entry.transform.kind,
    sha256: sha256(fixtureText),
    bytes: Buffer.byteLength(fixtureText),
  };
  if (entry.transform.kind === "version-anchor") {
    if (fixtureText !== `${version}\n`)
      throw new Mismatch(`must hold exactly the anchor version ${version}`);
    return { ...base, source: null };
  }
  if (entry.source === undefined) throw new Mismatch("has no original capture in the capture map");
  const sourceText = readFileSync(join(evidenceRoot, entry.source), "utf8");
  const source = {
    sha256: sha256(sourceText),
    bytes: Buffer.byteLength(sourceText),
    lines: sourceText.split("\n").length - (sourceText.endsWith("\n") ? 1 : 0),
  };
  switch (entry.transform.kind) {
    case "copied":
      if (fixtureText !== sourceText)
        throw new Mismatch("must be a byte-for-byte copy of its capture");
      return { ...base, source };
    case "native-line": {
      const native = `${(JSON.parse(sourceText.trim()) as string).replace(/\n+$/, "")}\n`;
      if (fixtureText !== native)
        throw new Mismatch("must be the decoded native line of its capture");
      return { ...base, source };
    }
    case "snapshot": {
      const formatted = formatSnapshot(sourceText);
      if (entry.transform.policy === "none") {
        if (fixtureText !== sourceText && fixtureText !== formatted)
          throw new Mismatch(
            "must be its probe snapshot, as captured or in two-space snapshot formatting",
          );
        return { ...base, source };
      }
      const redactions = compareRecord(formatted.trimEnd(), fixtureText.trimEnd(), {
        kind: entry.transform.policy,
      });
      if (!fixtureText.endsWith("}\n") && !fixtureText.endsWith("]\n"))
        throw new Mismatch("must end with one newline");
      return { ...base, source, redactions };
    }
    case "muse-durable-compactions": {
      // The durable session log's primary context-compaction records,
      // projected to their payload.event and two-space formatted. The
      // resume_state copies a resume writes are replays of earlier records,
      // not primary ones, so they never enter the selection.
      const events: unknown[] = [];
      for (const line of lines(sourceText, "source session log")) {
        let record: unknown;
        try {
          record = JSON.parse(line);
        } catch {
          continue;
        }
        const event = (record as { payload?: { event?: unknown } }).payload?.event;
        if (
          typeof event === "object" &&
          event !== null &&
          typeof (event as { kind?: unknown }).kind === "string" &&
          (event as { kind: string }).kind.startsWith("context_compaction")
        ) {
          events.push(event);
        }
      }
      if (fixtureText !== JSON.stringify(events, null, 2))
        throw new Mismatch(
          "must be the durable log's primary context_compaction payload events, two-space formatted",
        );
      return { ...base, source };
    }
    case "muse-version-line": {
      const recorded = (JSON.parse(sourceText) as { version?: string }).version;
      if (typeof recorded !== "string" || !recorded.includes("(") || !recorded.endsWith(")"))
        throw new Mismatch("source summary records no `... (build)` version string");
      const build = recorded.slice(recorded.indexOf("(") + 1, -1);
      const expected = entry.transform.which === "print" ? recorded : build;
      if (fixtureText !== `${expected}\n`)
        throw new Mismatch(`must hold the capture run's recorded ${entry.transform.which} version`);
      return { ...base, source };
    }
    case "excerpt": {
      const owners = (() => {
        let lookup: OwnerLookup | undefined;
        return ((kind, name) => {
          if (lookup === undefined) {
            const init = sourceText
              .split("\n")
              .find(
                (line) => line.includes('"subtype":"init"') && line.includes('"type":"system"'),
              );
            lookup = claudeConfigOwners(
              init ? (JSON.parse(init) as { cwd: string }).cwd : repositoryRoot,
            );
          }
          return lookup(kind, name);
        }) satisfies OwnerLookup;
      })();
      return {
        ...base,
        source,
        records: verifyExcerpt(sourceText, fixtureText, entry.transform.selection, owners, {
          session: entry.transform.session,
        }),
      };
    }
  }
};

/** Verify every covered fixture against its original capture. */
export const buildReceipts = (evidenceRoot: string): Receipts => {
  const covered = coveredFiles();
  const mapped = new Set(CAPTURE_MAP.map((entry) => entry.file));
  const errors: string[] = [];
  for (const file of covered)
    if (!mapped.has(file))
      errors.push(
        `${file}: not in the capture map; add its original capture before it can be approved`,
      );
  const files: FileReceipt[] = [];
  for (const entry of CAPTURE_MAP) {
    const path = join(fixtureRoot, entry.file);
    if (!existsSync(path)) {
      errors.push(`${entry.file}: missing fixture`);
      continue;
    }
    try {
      files.push(receiptFor(entry, evidenceRoot, readFileSync(path, "utf8")));
    } catch (error) {
      if (!(error instanceof Mismatch)) throw error;
      errors.push(`${entry.file}: ${error.message}`);
    }
  }
  if (errors.length > 0)
    throw new Error(`capture receipts refused:\n${errors.map((line) => `  ${line}`).join("\n")}`);
  return {
    description:
      "Receipts tying each issue-420 fixture to its original native capture. Regenerate only with scripts/capture-receipts.ts against the original captures.",
    files,
  };
};

export const formatReceipts = (receipts: Receipts): string =>
  `${JSON.stringify(receipts, null, 2)}\n`;

const main = () => {
  const args = process.argv.slice(2);
  const evidenceAt = args.indexOf("--evidence");
  const evidenceRoot = evidenceAt >= 0 ? args[evidenceAt + 1] : undefined;
  if (!evidenceRoot) {
    console.error(
      "usage: node scripts/capture-receipts.ts --evidence <harness-refresh evidence root> [--check]",
    );
    process.exit(2);
  }
  let receipts: Receipts;
  try {
    receipts = buildReceipts(resolve(evidenceRoot));
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
  const text = formatReceipts(receipts);
  if (args.includes("--check")) {
    const committed = existsSync(receiptsPath) ? readFileSync(receiptsPath, "utf8") : "";
    if (committed !== text) {
      console.error(
        `${receiptsPath} does not match the original captures; regenerate it without --check`,
      );
      process.exit(1);
    }
    console.log(`verified ${receipts.files.length} fixtures against their original captures`);
    return;
  }
  writeFileSync(receiptsPath, text);
  console.log(`wrote receipts for ${receipts.files.length} fixtures`);
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
