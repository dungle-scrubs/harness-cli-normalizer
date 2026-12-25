#!/usr/bin/env node
/**
 * The leak check the nightly agent runs before it publishes an unattended change: does
 * anything the change adds repeat this machine's own agent configuration?
 * Several harnesses echo their discovered context into the stream, and this
 * repository is public (AGENTS.md, "operator's own agent configuration").
 *
 *   scripts/check-capture-redaction.ts <base> <head>
 *
 * It compares every file the change adds or edits, and its commit messages,
 * with the machine's instruction files and skills:
 *
 * - eight words in a row found in one of them, also where a stream spells them
 *   out across several records;
 * - a hyphenated skill name quoted as a string, as a harness lists it;
 * - an MCP tool name, or an email address;
 * - a hook's output left unredacted in a captured record;
 * - a binary file, which it cannot read.
 *
 * Anything the base already holds is public and does not count. A finding
 * names the file and what it matched, never the matched text. Exit 0 means
 * nothing was found, 1 that something was, and 2 that the check could not run,
 * which a caller treats as a finding. It knows only the configuration it
 * reads: a clean exit is not proof that a capture is clean.
 *
 * It imports only `node:` builtins, so plain Node runs it from any checkout.
 */
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, relative } from "node:path";

/** Words in a row that count as a quotation of the configuration. */
const RUN = 8;
/** Skills this repository is the source of: their text is already public here. */
const OWN_SKILLS = new Set(["hcn", "verify-hcn"]);
/** The instruction files a harness loads on its own; at least one must exist. */
const INSTRUCTIONS = [
  ".agents/GLOBAL.md",
  ".claude/CLAUDE.md",
  ".codex/AGENTS.md",
  ".pi/AGENTS.md",
  ".pi/CLAUDE.md",
  ".pi/agent/AGENTS.md",
  ".gemini/GEMINI.md",
  ".config/opencode/AGENTS.md",
];
/** Folders whose own Markdown files are configuration: only the top level is read. */
const TOP_DIRS = [".agents", ".claude", ".codex", ".pi"];
/**
 * Folders read in full: referenced documents, subagents, commands and memories.
 * The gemini and opencode roots are read whole, because the subfolders each
 * version keeps in them vary.
 */
const INSTRUCTION_DIRS = [
  ".agents/references",
  ".agents/agents",
  ".agents/commands",
  ".claude/agents",
  ".claude/commands",
  ".claude/rules",
  ".codex/agents",
  ".codex/memories",
  ".codex/rules",
  ".pi/agents",
  ".pi/agent/agents",
  ".pi/model-prompts",
  ".gemini",
  ".config/opencode",
];
const SKILL_DIRS = [".agents/skills", ".claude/skills", ".codex/skills", ".pi/agent/skills"];
/** Untracked instructions in the checkout the check runs from. */
const LOCAL_INSTRUCTIONS = ["AGENTS.local.md", "CLAUDE.local.md"];
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const PUBLIC_EMAIL =
  /@(?:example\.(?:com|org|net)|users\.noreply\.github\.com|anthropic\.com)$|^git@|^noreply@/i;
const MCP_TOOL = /mcp__[A-Za-z0-9_-]+?__[A-Za-z0-9_-]+/g;

function fail(why: string): never {
  process.stderr.write(`check-capture-redaction: ${why}\n`);
  process.exit(2);
}

function git(args: string[]): Buffer {
  const result = spawnSync("git", args, { maxBuffer: 512 * 1024 * 1024 });
  if (result.status !== 0) fail(`git ${args.join(" ")} failed: ${String(result.stderr).trim()}`);
  return result.stdout;
}

/** The text as words, with the escapes of a JSON string read as what they stand for. */
function words(text: string): string[] {
  return (
    text
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\[nrtbf]/g, " ")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

function runs(text: string): string[] {
  const all = words(text);
  const found: string[] = [];
  for (let i = 0; i + RUN <= all.length; i++) found.push(all.slice(i, i + RUN).join(" "));
  return found;
}

function read(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

function entries(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

interface Configuration {
  /** Each run of words, to the file it came from. */
  runs: Map<string, string>;
  skills: Set<string>;
}

/** Every Markdown file under a folder, following links. */
function markdown(dir: string, depth = 4): string[] {
  const found: string[] = [];
  for (const name of entries(dir)) {
    const path = join(dir, name);
    if (name.endsWith(".md")) found.push(path);
    else if (depth > 0 && name !== "node_modules") found.push(...markdown(path, depth - 1));
  }
  return found;
}

function configuration(home: string, checkout: string): Configuration {
  const found: Configuration = { runs: new Map(), skills: new Set() };
  let instructions = 0;
  const add = (path: string, label: string): boolean => {
    const text = read(path);
    if (text === undefined) return false;
    for (const run of runs(text)) if (!found.runs.has(run)) found.runs.set(run, label);
    return true;
  };
  const label = (path: string) => `~/${relative(home, path)}`;
  for (const file of INSTRUCTIONS) if (add(join(home, file), `~/${file}`)) instructions++;
  for (const dir of TOP_DIRS) {
    for (const name of entries(join(home, dir))) {
      if (name.endsWith(".md")) add(join(home, dir, name), `~/${dir}/${name}`);
    }
  }
  for (const dir of INSTRUCTION_DIRS) {
    for (const path of markdown(join(home, dir))) add(path, label(path));
  }
  for (const file of LOCAL_INSTRUCTIONS) add(join(checkout, file), file);
  let skills = 0;
  for (const dir of SKILL_DIRS) {
    for (const name of entries(join(home, dir))) {
      if (OWN_SKILLS.has(name)) continue;
      if (!add(join(home, dir, name, "SKILL.md"), `~/${dir}/${name}/SKILL.md`)) continue;
      for (const path of markdown(join(home, dir, name))) add(path, label(path));
      skills++;
      if (name.includes("-")) found.skills.add(name);
    }
  }
  // Nothing to compare with would pass everything.
  if (instructions === 0) fail(`no instruction file under ${home}`);
  if (skills === 0) fail(`no skill under ${home}`);
  return found;
}

/** The unredacted output of each captured hook record: the operator's hooks wrote it. */
function hookOutputs(text: string): string[] {
  const found: string[] = [];
  for (const line of text.split("\n")) {
    if (!line.includes('"hook')) continue;
    let record: unknown;
    try {
      record = JSON.parse(line);
    } catch {
      continue;
    }
    const fields = record as Record<string, unknown> | null;
    if (typeof fields?.subtype !== "string" || !fields.subtype.startsWith("hook")) continue;
    for (const value of [fields.output, fields.stdout, fields.stderr]) {
      if (typeof value === "string" && value !== "" && !value.startsWith("<redacted")) {
        found.push(value);
      }
    }
  }
  return found;
}

interface Streamed {
  /** All the strings at each place, joined in order. */
  places: string[];
  /** The strings of consecutive records at a place a stream is named after. */
  deltas: string[];
}

/**
 * The text a capture spells out in pieces: the strings at each place in its JSON
 * records, joined in order. A quotation cut across delta records is whole only
 * here. Two streams interleaved at one place are not told apart.
 *
 * A quotation is eight words, which joining unrelated strings does not invent,
 * so `places` joins across the whole capture. A name or address is one token,
 * which it would: `deltas` ends a join at the first record without a piece. A
 * record is a line, or an item of the outermost list in a one-document capture.
 */
function joined(content: string): Streamed {
  const places = new Map<string, string[]>();
  const open = new Map<string, { record: number; pieces: string[] }>();
  const segments: string[][] = [];
  let record = 0;
  const add = (path: string, value: string): void => {
    const all = places.get(path);
    if (all === undefined) places.set(path, [value]);
    else all.push(value);
    if (!/delta|partial|chunk/i.test(path)) return;
    const last = open.get(path);
    if (last !== undefined && record - last.record <= 1) {
      last.record = record;
      last.pieces.push(value);
    } else {
      const pieces = [value];
      open.set(path, { record, pieces });
      segments.push(pieces);
    }
  };
  const walk = (value: unknown, path: string, listsAreRecords: boolean): void => {
    if (typeof value === "string") {
      add(path, value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        walk(item, `${path}[]`, false);
        if (listsAreRecords) record++;
      }
    } else if (value !== null && typeof value === "object") {
      for (const [key, item] of Object.entries(value)) {
        walk(item, `${path}.${key}`, listsAreRecords);
      }
    }
  };
  const parse = (json: string, document: boolean): boolean => {
    let value: unknown;
    try {
      value = JSON.parse(json);
    } catch {
      return false;
    }
    walk(value, "", document);
    record++;
    return true;
  };
  // One document, or else one record to a line, with or without an SSE prefix.
  if (!parse(content, true)) {
    for (const line of content.split("\n")) parse(line.replace(/^data:\s*/, ""), false);
  }
  const join = (lists: Iterable<string[]>) =>
    [...lists].filter((list) => list.length > 1).map((list) => list.join(""));
  return { places: join(places.values()), deltas: join(segments) };
}

/**
 * What one text holds that the configuration does, or that is never public.
 * `name` is the file's path, which counts as part of what it publishes.
 */
function matches(content: string, config: Configuration, name = ""): Map<string, string> {
  const found = new Map<string, string>();
  const text = `${name}\n${content}`;
  const { places, deltas } = joined(content);
  for (const run of [text, ...places].flatMap(runs)) {
    const source = config.runs.get(run);
    if (source !== undefined) found.set(`run ${run}`, `${RUN} words in a row from ${source}`);
  }
  for (const whole of [text, ...deltas]) {
    for (const name of config.skills) {
      if (whole.includes(`"${name}"`) || whole.includes(`\\"${name}\\"`)) {
        found.set(`skill ${name}`, "the quoted name of an installed skill");
      }
    }
    for (const tool of whole.match(MCP_TOOL) ?? []) found.set(`mcp ${tool}`, "an MCP tool name");
    for (const email of whole.match(EMAIL) ?? []) {
      if (!PUBLIC_EMAIL.test(email)) found.set(`email ${email}`, "an email address");
    }
  }
  for (const output of hookOutputs(text)) found.set(`hook ${output}`, "a hook's output");
  return found;
}

const [base, head] = process.argv.slice(2);
if (base === undefined || head === undefined || process.argv.length !== 4) {
  fail("usage: check-capture-redaction.ts <base> <head>");
}

const config = configuration(process.env.HCN_GUARD_HOME ?? homedir(), process.cwd());

const changed = git(["diff", "--name-only", "-z", "--no-renames", "--diff-filter=AMT", base, head])
  .toString("utf8")
  .split("\0")
  .filter(Boolean);

/** The base's version of a file, empty when the file is new. */
const atBase = (path: string): string => {
  const result = spawnSync("git", ["show", `${base}:${path}`], { maxBuffer: 512 * 1024 * 1024 });
  return result.status === 0 ? result.stdout.toString("utf8") : "";
};

const candidates: { where: string; key: string; what: string }[] = [];
const collect = (where: string, content: string, before: string, name = ""): void => {
  const found = matches(content, config, name);
  if (found.size === 0) return;
  const old = matches(before, config);
  for (const [key, what] of found) if (!old.has(key)) candidates.push({ where, key, what });
};
for (const path of changed) {
  const content = git(["show", `${head}:${path}`]);
  // Nothing can be compared with bytes that are not text.
  if (content.includes(0)) {
    candidates.push({ where: path, key: "binary", what: "a binary file the check cannot read" });
  }
  collect(path, content.toString("utf8"), atBase(path), path);
}
collect("the commit message", git(["log", "--format=%B", `${base}..${head}`]).toString("utf8"), "");

// What the base already holds is public, wherever the change repeats it: a
// quoted run in any of its documents, a name or address in any of its files.
const inBase = (needle: string): boolean =>
  spawnSync("git", ["grep", "-q", "-a", "-F", "-e", needle, base]).status === 0;
for (let i = candidates.length - 1; i >= 0; i--) {
  const [kind, value] = (candidates[i]?.key ?? "").split(" ");
  if (kind === "run" || kind === "hook" || kind === "binary" || value === undefined) continue;
  const needle = kind === "skill" ? `"${value}"` : value;
  if (inBase(needle)) candidates.splice(i, 1);
}
if (candidates.some((c) => c.key.startsWith("run "))) {
  const documents = git(["ls-tree", "-r", "-z", "--name-only", base])
    .toString("utf8")
    .split("\0")
    .filter((path) => path.endsWith(".md") && !LOCAL_INSTRUCTIONS.includes(basename(path)));
  for (const path of documents) {
    const published = matches(atBase(path), config);
    for (let i = candidates.length - 1; i >= 0; i--) {
      const key = candidates[i]?.key ?? "";
      if (key.startsWith("run ") && published.has(key)) candidates.splice(i, 1);
    }
  }
}

if (candidates.length === 0) {
  process.stdout.write(`no operator configuration found in ${changed.length} changed file(s)\n`);
  process.exit(0);
}
const counts = new Map<string, number>();
for (const { where, what } of candidates) {
  const line = `${where}: ${what}`;
  counts.set(line, (counts.get(line) ?? 0) + 1);
}
for (const [line, count] of counts) process.stdout.write(`${line} (${count})\n`);
process.exit(1);
