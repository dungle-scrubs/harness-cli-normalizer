/**
 * Nightly harness update: upgrade each harness on this machine, then find what
 * hcn has not caught up with - a release newer than its descriptor's
 * `verifiedAgainst`, or a model the harness offers and hcn refuses - and write
 * one request per harness. `nightly-harness-agent.ts` carries the requests out.
 *
 *   bun scripts/nightly-harness-update.ts             # report; save the requests
 *   bun scripts/nightly-harness-update.ts --upgrade   # upgrade the harnesses first
 *   bun scripts/nightly-harness-update.ts --dry-run   # print the requests, save nothing
 *
 * Every upgrade run logs one `<harness>: install:` result per harness, and
 * anything unreadable, short of its target or deferred too long makes the run
 * exit 1: an unattended job that skips something has to say so.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const STATE_DIR = join(
  process.env.XDG_STATE_HOME ?? join(homedir(), ".local/state"),
  "hcn-nightly-harness-update",
);
/** Each request waits here as `<harness>-<version>.md` until hcn has caught up. */
const PENDING_DIR = join(STATE_DIR, "pending");
/** The owner approved this folder for original captures; it outlasts every worktree. */
const CAPTURES = join(homedir(), "dev/harness-cli-normalizer/.scratch");
const DEFERRED_FILE = join(STATE_DIR, "deferred.json");
/** An upgrade deferred this many nights in a row fails the run. */
const DEFERRED_MAX = 3;
/** The release-notes budget, spent newest release first. */
const NOTES_MAX = 14_000;
/** The least a release's notes are cut to before older releases are left out instead. */
const RELEASE_MIN = 1_500;

/**
 * Everything that went wrong this run. An unattended job reads only the exit
 * code, so each problem makes the run exit 1 even when the rest succeeded.
 */
const problems = new Set<string>();
const problem = (text: string): void => {
  problems.add(text);
};

const USAGE = "usage: nightly-harness-update.ts [--upgrade] [--dry-run] [--only <harness>]";
let DRY_RUN = false;
let UPGRADE = false;
let ONLY: string | undefined;
{
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") DRY_RUN = true;
    else if (arg === "--upgrade") UPGRADE = true;
    else if (arg === "--only" && argv[i + 1] !== undefined && !argv[i + 1]?.startsWith("-"))
      ONLY = argv[++i];
    else {
      process.stderr.write(`unknown argument: ${arg}\n${USAGE}\n`);
      process.exit(2);
    }
  }
}

interface Row {
  harness: string;
  bin: string;
  verifiedAgainst: string;
  latest: string | null;
  source: string;
  status: string;
  installed: string | null;
}

/**
 * How a harness is brought to its latest release on this machine. An upgrade
 * replaces files a running copy may still load, so it waits for a night when
 * the binary is not running, unless the installer keeps versions side by side.
 */
type Install =
  | { kind: "upgrade"; argv: (latest: string) => string[]; whileRunning?: true }
  /** Something other than this job updates it. */
  | { kind: "elsewhere"; why: string };

/** Each harness's installer, and where its release notes are published: a
 * GitHub releases page, or a changelog command the CLI itself prints
 * (antigravity; antigravity's "latest" is whatever the installed binary
 * reports, so its notes come from the same binary). */
const HARNESSES: Record<
  string,
  {
    install: Install;
    notes?: { repo: string; tag: (v: string) => string } | { cli: readonly string[] };
  }
> = {
  claude: {
    // The native installer keeps each version in its own folder.
    install: {
      kind: "upgrade",
      argv: (latest) => ["claude", "install", latest],
      whileRunning: true,
    },
    notes: { repo: "anthropics/claude-code", tag: (v) => `v${v}` },
  },
  codex: {
    // The standalone installer keeps each version in its own folder.
    install: {
      kind: "upgrade",
      argv: () => ["/bin/bash", "scripts/update-standalone-codex.sh"],
      whileRunning: true,
    },
    notes: { repo: "openai/codex", tag: (v) => `rust-v${v}` },
  },
  pi: {
    // A managed install keeps the previous release beside the new one.
    install: { kind: "upgrade", argv: () => ["pi", "update", "self"], whileRunning: true },
    notes: { repo: "earendil-works/pi", tag: (v) => `v${v}` },
  },
  antigravity: {
    install: { kind: "upgrade", argv: () => ["agy", "update"] },
    notes: { cli: ["agy", "changelog"] },
  },
  // npm, not Homebrew: the formula is a major version ahead of the package hcn
  // verifies. ~/.local keeps it across Node upgrades and ahead of Homebrew on PATH.
  opencode: {
    install: {
      kind: "upgrade",
      argv: (latest) => [
        "npm",
        "install",
        "--global",
        "--prefix",
        join(homedir(), ".local"),
        `opencode-ai@${latest}`,
      ],
    },
  },
  cursor: { install: { kind: "elsewhere", why: "it is the @cursor/sdk dependency" } },
  muse: { install: { kind: "elsewhere", why: "its launcher updates itself" } },
};

function say(line: string): void {
  process.stderr.write(`${line}\n`);
}

interface Ran {
  ok: boolean;
  status: number | null;
  stdout: string;
  stderr: string;
}

function run(argv: string[], input?: string): Ran {
  const [cmd, ...rest] = argv;
  if (cmd === undefined) return { ok: false, status: null, stdout: "", stderr: "empty command" };
  const result = spawnSync(cmd, rest, {
    cwd: REPO,
    input,
    encoding: "utf8",
    timeout: 15 * 60_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  return {
    ok: result.status === 0,
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? (result.error ? String(result.error) : ""),
  };
}

function versionRows(): Row[] {
  const result = run(["bun", "scripts/check-versions.ts", "--json"]);
  // check-versions exits 1 when a harness is behind or a lookup failed; the
  // JSON is still whole, and a failed lookup shows as a row with no latest.
  let rows: Row[] | undefined;
  try {
    rows = (JSON.parse(result.stdout) as { rows?: Row[] }).rows;
  } catch {
    // reported below
  }
  if (!Array.isArray(rows)) {
    say(`check-versions gave no rows:\n${result.stderr}`);
    process.exit(1);
  }
  return rows;
}

/** The models each closed-list harness offers and hcn refuses. A failed listing is a problem, not a pass. */
function missingModels(): Map<string, string[]> {
  // check-models exits 1 when a listing failed; the JSON is still whole.
  const result = run(["bun", "scripts/check-models.ts", "--json"]);
  let found: { harness: string; missing: string[]; error: string | null }[] | undefined;
  try {
    found = JSON.parse(result.stdout).rows;
  } catch {
    // reported below
  }
  const missing = new Map<string, string[]>();
  if (!Array.isArray(found)) {
    problem("models: check-models gave no rows");
    for (const row of rows) unlisted.add(row.harness);
    return missing;
  }
  for (const { harness, missing: ids, error } of found) {
    if (ONLY !== undefined && harness !== ONLY) continue;
    if (error !== null) {
      problem(`${harness}: its models could not be listed (${error})`);
      unlisted.add(harness);
    } else say(`${harness}: models: ${ids.length === 0 ? "current" : `new: ${ids.join(", ")}`}`);
    missing.set(harness, ids);
  }
  return missing;
}

/** Harnesses whose models could not be listed, so nothing about them is known to be done. */
const unlisted = new Set<string>();

/** An unreadable version is a problem, not a pass: nothing can be decided from it. */
function reportUnreadable(rows: Row[]): void {
  for (const r of rows) {
    if (ONLY !== undefined && r.harness !== ONLY) continue;
    if (r.latest === null) {
      problem(`${r.harness}: latest release could not be read (${r.source})`);
    }
    // Cursor and Muse have no installer here, so their binary's version decides nothing.
    if (r.installed === null && HARNESSES[r.harness]?.install.kind !== "elsewhere") {
      problem(`${r.harness}: installed version could not be read (\`${r.bin} --version\`)`);
    }
  }
}

/** Numeric dotted comparison; a pre-release suffix sorts by its numeric core. */
function compare(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((p) => Number.parseInt(p, 10) || 0);
  const pb = b.split(/[.-]/).map((p) => Number.parseInt(p, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

interface Release {
  tag: string;
  prerelease: boolean;
  body: string | null;
}

/** Small pages: GitHub drops a 100-release response from a repository with long notes. */
const PAGE_SIZE = 20;
const PAGES_MAX = 25;

/** A repository's releases, newest first, as far back as the stable release `from`. */
function readReleases(repo: string, prefix: string, from: string): Release[] {
  const releases: Release[] = [];
  for (let page = 1; page <= PAGES_MAX; page++) {
    const result = run([
      "gh",
      "api",
      `repos/${repo}/releases?per_page=${PAGE_SIZE}&page=${page}`,
      "--jq",
      "[.[] | {tag: .tag_name, prerelease: .prerelease, body: .body}]",
    ]);
    if (!result.ok) throw new Error(result.stderr.trim());
    const found = JSON.parse(result.stdout) as Release[];
    releases.push(...found);
    const reached = found.some(
      (r) =>
        !r.prerelease &&
        r.tag.startsWith(prefix) &&
        /^\d/.test(r.tag.slice(prefix.length)) &&
        compare(r.tag.slice(prefix.length), from) <= 0,
    );
    if (reached || found.length < PAGE_SIZE) return releases;
  }
  throw new Error(`${from} is not within the newest ${PAGES_MAX * PAGE_SIZE} releases`);
}

/** The release notes for every stable release after `from`, up to `to`. */
function releaseNotes(harness: string, from: string, to: string): string {
  const source = HARNESSES[harness]?.notes;
  if (source === undefined) return "No release-notes source is known for this harness.";
  const where =
    "repo" in source ? `https://github.com/${source.repo}/releases` : `\`${source.cli.join(" ")}\``;
  let sections: { version: string; body: string }[];
  try {
    sections = "repo" in source ? githubSections(source, from) : changelogSections(source);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    problem(`${harness}: release notes from ${where} could not be read: ${why}`);
    const how = "repo" in source ? "Read them there." : "Run it yourself.";
    return `The job could not read the release notes from ${where} (${why}). ${how}`;
  }
  const inRange = sections
    .filter(
      (r) => /^\d/.test(r.version) && compare(r.version, from) > 0 && compare(r.version, to) <= 0,
    )
    .sort((a, b) => compare(b.version, a.version));
  if (inRange.length === 0) return `No stable release in ${where} between ${from} and ${to}.`;
  return budgetNotes(inRange, where);
}

/** GitHub releases newest-first, filtered to the source's stable tag,
 * paged back to `from` (the verified anchor) as before. */
function githubSections(
  source: { repo: string; tag: (v: string) => string },
  from: string,
): {
  version: string;
  body: string;
}[] {
  const releases = readReleases(source.repo, source.tag(""), from);
  const prefix = source.tag("");
  return releases
    .filter((r) => !r.prerelease && r.tag.startsWith(prefix))
    .map((r) => ({ version: r.tag.slice(prefix.length), body: r.body ?? "" }))
    .filter((r) => /^\d/.test(r.version));
}

/** One version section of a CLI changelog: a heading line that is exactly a
 * dotted numeric version and a colon, then every line until the next such
 * heading. A line that only starts like a heading (a bullet quoting a
 * version) stays body text, and a heading the format never uses - a
 * pre-release suffix, anything before or after the colon - is body text
 * too: a miss, never a misread. */
const CHANGELOG_HEADING = /^(\d+(?:\.\d+)+):$/;

function changelogSections(source: {
  cli: readonly string[];
}): { version: string; body: string }[] {
  const result = run([...source.cli]);
  if (!result.ok) throw new Error(result.stderr.trim() || `exit ${result.status}`);
  const sections: { version: string; body: string }[] = [];
  let version: string | null = null;
  const body: string[] = [];
  for (const line of result.stdout.split("\n")) {
    const heading = CHANGELOG_HEADING.exec(line);
    const next = heading?.[1];
    if (next === undefined) {
      if (version !== null) body.push(line);
      continue;
    }
    if (version !== null) sections.push({ version, body: body.join("\n").trim() });
    version = next;
    body.length = 0;
  }
  if (version !== null) sections.push({ version, body: body.join("\n").trim() });
  // Exit 0 with no recognizable section means the printed format changed,
  // not that nothing released: an empty range would silently drop every
  // note from the request.
  if (sections.length === 0) throw new Error("no version section could be parsed");
  return sections;
}

/** Newest first, so the release being verified is always in the request;
 * each release gets an even share of the budget, less room for its heading. */
function budgetNotes(inRange: { version: string; body: string }[], where: string): string {
  const sections: string[] = [];
  const share = Math.max(RELEASE_MIN, Math.floor(NOTES_MAX / inRange.length) - 100);
  let left = NOTES_MAX;
  let omitted = 0;
  for (const r of inRange) {
    let body = r.body.trim();
    if (body.length > share) body = `${body.slice(0, share)}\n[this release's notes are cut here]`;
    const section = `### ${r.version}\n${body}`;
    if (section.length > left) {
      omitted++;
      continue;
    }
    sections.push(section);
    left -= section.length;
  }
  if (omitted > 0) {
    sections.push(
      `[${omitted} older release(s) in the range left out for length; read them at ${where}]`,
    );
  }
  return sections.join("\n\n");
}

function requestText(row: Row, target: string, models: string[]): string {
  const behind = compare(target, row.verifiedAgainst) > 0;
  const parts = [
    `# Update hcn's ${row.harness}: ${[
      ...(behind ? [`${row.verifiedAgainst} -> ${target}`] : []),
      ...(models.length > 0 ? [`new models ${models.join(", ")}`] : []),
    ].join("; ")}`,
  ];
  if (behind) {
    const verify =
      row.harness === "cursor"
        ? `hcn runs Cursor through the \`@cursor/sdk\` dependency: pin it to exactly ${target} and verify against it.`
        : `The installed \`${row.bin}\` is ${row.installed}. Verify against the installed version.${
            row.installed !== null && row.latest !== null && compare(row.installed, row.latest) < 0
              ? ` Its installer has not reached ${row.latest} yet; verify ${row.installed} and say so.`
              : ""
          }`;
    parts.push(`## Version

hcn's ${row.harness} descriptor is verified against ${row.verifiedAgainst}. The latest published release is ${row.latest ?? "unknown"} (${row.source}). ${verify}`);
  }
  if (models.length > 0) {
    parts.push(`## Models

${row.harness} offers these models and hcn refuses them:

${models.map((id) => `- \`${id}\``).join("\n")}`);
  }
  parts.push(`## Original captures

Keep the unredacted native recordings and probe reports under \`${CAPTURES}/${row.harness}-reverify-${target}/\`. Nothing from that folder is committed.`);
  if (behind) {
    parts.push(`## Release notes (${row.verifiedAgainst} to ${target})

${releaseNotes(row.harness, row.verifiedAgainst, target)}`);
  }
  return `${parts.join("\n\n")}\n`;
}

/** Nights in a row each harness's upgrade has waited, and the last of them. */
type Deferred = Record<string, { nights: number; last: string }>;

/** A missing state file is a first run; an unreadable one stops the run. */
function readState<T extends object>(file: string): T {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return {} as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    say(`${file} is not valid JSON; fix or remove it before the next run`);
    process.exit(1);
  }
}

/** Written to a temporary file and renamed, so a crash never leaves half a file. */
function writeState(file: string, state: object): void {
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(temporary, file);
}

/** Whether the upgrader's latest is only what is already installed. */
const latestIsInstalled = (row: Row): boolean => row.source.startsWith("installed:");

/** Counts one night of waiting; a second run on the same day is the same night. */
function defer(row: Row, deferred: Deferred): void {
  const today = new Date().toISOString().slice(0, 10);
  const before = deferred[row.harness];
  const nights = before === undefined ? 1 : before.nights + (before.last === today ? 0 : 1);
  deferred[row.harness] = { nights, last: today };
  say(`${row.harness}: install: deferred, ${row.bin} is running (night ${nights})`);
  if (nights >= DEFERRED_MAX) {
    problem(`${row.harness}: install has been deferred for ${nights} nights`);
  }
}

/**
 * Runs, or says why it does not run, one harness's installer. Returns the
 * version it set out to reach when it ran one, for the check after the reread.
 */
function upgrade(row: Row, deferred: Deferred): { wanted: string | null } | undefined {
  const report = (result: string) => say(`${row.harness}: install: ${result}`);
  const install = HARNESSES[row.harness]?.install;
  if (install === undefined) {
    problem(`${row.harness}: no installer is declared for it`);
    return;
  }
  if (install.kind === "elsewhere") {
    report(`not managed here, ${install.why}`);
    return;
  }
  if (row.installed === null || row.latest === null) {
    report("skipped, a version could not be read");
    return;
  }
  // When the installed binary is the only source of "latest", only its updater knows more.
  const wanted = latestIsInstalled(row) ? null : row.latest;
  if (wanted !== null && compare(row.installed, wanted) >= 0) {
    delete deferred[row.harness];
    report(`current at ${row.installed}`);
    return;
  }
  if (install.whileRunning !== true && run(["pgrep", "-x", row.bin]).ok) {
    defer(row, deferred);
    return;
  }
  const argv = install.argv(row.latest);
  say(`${row.harness}: running ${argv.join(" ")}`);
  if (DRY_RUN) return;
  const result = run(argv);
  if (!result.ok) {
    problem(`${row.harness}: \`${argv.join(" ")}\` failed: ${result.stderr.trim()}`);
    report("failed");
    return;
  }
  delete deferred[row.harness];
  return { wanted };
}

/** What the installer actually left behind; a clean exit does not show that. */
function reportUpgrade(before: Row, after: Row | undefined, wanted: string | null): void {
  const report = (result: string) => say(`${before.harness}: install: ${result}`);
  const got = after?.installed ?? null;
  if (got === null) {
    report("unknown, the installed version could not be read afterwards");
    return;
  }
  // A release published between the two reads is as good as the one asked for.
  if (wanted !== null && got !== wanted && got !== after?.latest) {
    problem(`${before.harness}: install: wanted ${wanted} but ${got} is installed`);
    report(`wanted ${wanted} but ${got} is installed`);
    return;
  }
  report(got === before.installed ? `current at ${got}` : `upgraded ${before.installed} -> ${got}`);
}

function finish(): never {
  for (const text of problems) say(`problem: ${text}`);
  process.exit(problems.size > 0 ? 1 : 0);
}

let rows = versionRows();
if (ONLY !== undefined && !rows.some((r) => r.harness === ONLY)) {
  say(`--only ${ONLY}: no such harness (${rows.map((r) => r.harness).join(", ")})`);
  process.exit(2);
}
// Both reads are checked: a value missing from the first would otherwise skip
// an upgrade that the second read never mentions.
reportUnreadable(rows);

// Upgrade every harness installed below its latest release, not only those
// past their anchor: an installed copy older than the anchor is just as stale.
if (UPGRADE) {
  const deferred = readState<Deferred>(DEFERRED_FILE);
  const ran: { before: Row; wanted: string | null }[] = [];
  for (const row of rows) {
    if (ONLY !== undefined && row.harness !== ONLY) continue;
    const result = upgrade(row, deferred);
    if (result !== undefined) ran.push({ before: row, wanted: result.wanted });
  }
  if (DRY_RUN) {
    say("dry run: nothing was upgraded, so the requests below use the versions installed now");
  } else {
    writeState(DEFERRED_FILE, deferred);
    rows = versionRows();
    reportUnreadable(rows);
    for (const { before, wanted } of ran) {
      reportUpgrade(
        before,
        rows.find((r) => r.harness === before.harness),
        wanted,
      );
    }
  }
}

const models = missingModels();
const pending = new Set<string>();
/** Harnesses whose state could not be read keep the request they have. */
const unknown = new Set<string>(unlisted);
const saved = new Set<string>();
for (const row of rows) {
  if (ONLY !== undefined && row.harness !== ONLY) continue;
  const reached = row.harness === "cursor" ? row.latest : row.installed;
  if (row.latest === null || reached === null) {
    unknown.add(row.harness); // already reported as a problem
    continue;
  }
  const moved = row.status === "behind" && compare(reached, row.verifiedAgainst) > 0;
  if (row.status === "behind" && !moved) {
    say(
      `${row.harness}: ${row.latest} is out, but the installed ${row.installed} is not past the anchor`,
    );
  }
  const missing = models.get(row.harness) ?? [];
  if (!moved && missing.length === 0) continue;
  const target = moved ? reached : row.verifiedAgainst;
  const text = requestText(row, target, missing);
  if (DRY_RUN) {
    process.stdout.write(`${text}\n`);
    continue;
  }
  const file = `${row.harness}-${target}.md`;
  pending.add(file);
  saved.add(row.harness);
  mkdirSync(PENDING_DIR, { recursive: true });
  writeFileSync(join(PENDING_DIR, file), text);
  say(`${row.harness}: request saved to ${join(PENDING_DIR, file)}`);
}

// A request hcn has caught up with is stale. A run limited by --only sees only part of the list.
if (!DRY_RUN && ONLY === undefined && existsSync(PENDING_DIR)) {
  for (const file of readdirSync(PENDING_DIR)) {
    // A new request replaces the harness's older one, so a harness never has two.
    const kept = [...unknown].some((name) => !saved.has(name) && file.startsWith(`${name}-`));
    if (pending.has(file) || kept) continue;
    rmSync(join(PENDING_DIR, file), { force: true });
  }
}
if (pending.size === 0 && !DRY_RUN) say("no request to carry out");
finish();
