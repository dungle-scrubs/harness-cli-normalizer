/**
 * Nightly harness update: find each harness whose latest release is newer
 * than its descriptor's `verifiedAgainst`, upgrade it on this machine, and
 * write its re-verification as one request per harness. Nothing is sent
 * anywhere unless `HCN_UPDATE_HANDOFF=graybox` says to hand the requests to
 * graybox, whose questions and results reach the owner through chat.
 *
 *   bun scripts/nightly-harness-update.ts             # report; save the requests
 *   bun scripts/nightly-harness-update.ts --upgrade   # upgrade the harnesses first
 *   bun scripts/nightly-harness-update.ts --dry-run   # print the requests, send nothing
 *
 * Every upgrade run logs one `<harness>: install:` result per harness, and
 * anything unreadable, short of its target or deferred too long makes the run
 * exit 1: an unattended job that skips something has to say so.
 *
 * With the handoff on, each request carries a push target, so graybox builds, verifies and merges a
 * routine one through a pull request without approval, after this repository's
 * leak check passes; the owner is asked about the noteworthy part and told
 * about anything that did not merge.
 *
 * The script decides nothing about the update itself. graybox's Specify reads
 * the request, sorts the release into a routine anchor bump or a noteworthy
 * change, and asks the Owner about the noteworthy part. A harness already
 * handed off at the same target version is skipped until its target moves. A
 * newer target waits while graybox still has the harness's earlier request
 * open, so one harness never has two waiting.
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
const GRAYBOX = process.env.GRAYBOX_BIN ?? join(homedir(), "dev/graybox/bin/graybox");
const STATE_DIR = join(
  process.env.XDG_STATE_HOME ?? join(homedir(), ".local/state"),
  "hcn-nightly-harness-update",
);
const STATE_FILE = join(STATE_DIR, "handed-off.json");
/** Without the graybox handoff, each request waits here as `<harness>-<version>.md` for a session to carry out. */
const PENDING_DIR = join(STATE_DIR, "pending");
const HANDOFF = process.env.HCN_UPDATE_HANDOFF === "graybox";
const DEFERRED_FILE = join(STATE_DIR, "deferred.json");
/** Where a verified request lands, and the check graybox runs before publishing it. */
const TARGET = { remote: "origin", branch: "main", guard: "scripts/check-capture-redaction.ts" };
/** An upgrade deferred this many nights in a row fails the run. */
const DEFERRED_MAX = 3;
/** graybox refuses request text over 20,000 characters. */
const TEXT_MAX = 19_000;
/** The release-notes budget, spent newest release first; the rest of the request is about 3,000. */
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
    install: { kind: "upgrade", argv: () => ["brew", "upgrade", "--cask", "codex"] },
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

function requestText(row: Row, target: string, notes: string): string {
  const installedLine =
    row.harness === "cursor"
      ? `hcn runs Cursor through the \`@cursor/sdk\` dependency, so the update is that dependency: pin it to exactly ${target} in this repository and verify against it.`
      : `The installed \`${row.bin}\` on this machine is ${row.installed}. Verify against the installed version.${
          row.installed !== null && row.latest !== null && compare(row.installed, row.latest) < 0
            ? ` Its installer has not reached ${row.latest} yet; verify ${row.installed} and say so.`
            : ""
        }`;
  return `A scheduled job, not the Owner, sent this request. It runs nightly and found that ${row.harness} has moved past what hcn has verified.

hcn's ${row.harness} descriptor is verified against ${row.verifiedAgainst}. The latest published release is ${row.latest ?? "unknown"} (${row.source}). ${installedLine}

## What to do

Re-verify the ${row.harness} descriptor against ${target}, following docs/harness-updates.md and the rules in AGENTS.md: run \`bun run smoke:seven\` and \`bun run smoke:questions\` for ${row.harness}, test each context contract the descriptor declares, then update \`verifiedAgainst\`, \`versionSource\` and \`escalation.observedOn\` together from the probe output, capture new fixtures beside the old ones, audit skills/hcn, and finish with \`pnpm check\`, \`pnpm build\` and \`pnpm check:skill\`. Before committing a capture, grep it for the operator's own agent configuration and redact only that, as AGENTS.md says. graybox runs \`${TARGET.guard} <base> <head>\` over the change before publishing it, and a finding stops it: run it yourself before finishing and redact what it names. Commit with a Conventional Commit message such as \`fix: re-verify ${row.harness} against ${target}\`.

## Original captures

The Owner approved on 2026-12-01 one write outside the build's work copy, so no phase has to ask for it: keep the unredacted native recordings and probe reports under \`${REPO}/.scratch/${row.harness}-reverify-${target}/\`, which git ignores, because the work copy does not outlast the build. Nothing from that folder is committed. Every other change stays in the work copy. State this permission in the Ticket.

## Routine or noteworthy

Read the release notes below and sort what changed:

- Routine: bug fixes, model-catalog changes, and anything hcn does not normalize. The anchor bump above is the whole ticket.
- Noteworthy: a new flag, mode, event, session, resume, approval or context feature that hcn could express in its one vocabulary; or a tripwire that fails, or native behaviour that no longer matches the descriptor.

If anything is noteworthy, ask the Owner in Specify before drafting: list each noteworthy item with the release-note line it comes from and what hcn could do with it, and recommend keeping this ticket to the anchor bump with the rest as later tickets. A failed tripwire is never papered over: keep the previous anchor and report the failure. Apply AGENTS.md's scope test to any proposed capability.

## Release notes (${row.verifiedAgainst} to ${target})

${notes}`;
}

type HandedOff = Record<string, string>;
/** Nights in a row each harness's upgrade has waited, and the last of them. */
type Deferred = Record<string, { nights: number; last: string }>;

/** A missing state file is a first run; an unreadable one stops the run, so no handoff repeats. */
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
const behind = () =>
  rows.filter(
    (r) => r.status === "behind" && r.latest !== null && (ONLY === undefined || r.harness === ONLY),
  );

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

/** A request whose harness has moved on is stale. A run limited by --only sees only part of the list. */
function dropStalePending(keep: Set<string>): void {
  if (HANDOFF || DRY_RUN || ONLY !== undefined || !existsSync(PENDING_DIR)) return;
  for (const file of readdirSync(PENDING_DIR)) {
    if (!keep.has(file)) rmSync(join(PENDING_DIR, file), { force: true });
  }
}

if (behind().length === 0) {
  dropStalePending(new Set());
  say(
    problems.size > 0
      ? "no harness with a readable latest release is past its anchor"
      : "every harness is at its verified anchor; nothing to hand off",
  );
  finish();
}

const state = readState<HandedOff>(STATE_FILE);
const pending = new Set<string>();
for (const row of behind()) {
  // Already reported as a problem; a later run hands it off once it reads.
  if (row.harness !== "cursor" && row.installed === null) continue;
  const target = row.harness === "cursor" ? (row.latest as string) : (row.installed as string);
  if (compare(target, row.verifiedAgainst) <= 0) {
    say(
      `${row.harness}: ${row.latest} is out, but the installed ${row.installed} is not past the anchor; skipped`,
    );
    continue;
  }
  if (HANDOFF && state[row.harness] === target) {
    say(`${row.harness}: already handed off at ${target}; skipped`);
    continue;
  }
  let text = requestText(row, target, releaseNotes(row.harness, row.verifiedAgainst, target));
  if (text.length > TEXT_MAX) text = `${text.slice(0, TEXT_MAX)}\n\n[truncated]`;
  const title = `Re-verify ${row.harness} ${row.verifiedAgainst} -> ${target}`;
  if (DRY_RUN) {
    process.stdout.write(`===== ${title}\n${text}\n\n`);
    continue;
  }
  if (!HANDOFF) {
    const file = `${row.harness}-${target}.md`;
    pending.add(file);
    mkdirSync(PENDING_DIR, { recursive: true });
    const fresh = !existsSync(join(PENDING_DIR, file));
    writeFileSync(join(PENDING_DIR, file), `# ${title}\n\n${text}\n`);
    say(
      `${row.harness}: re-verification pending (${title}); request saved to ${join(PENDING_DIR, file)}${fresh ? "" : " (already there)"}`,
    );
    continue;
  }
  // The key stays the same across versions; graybox exits 3 while a request with it is open.
  const key = `reverify-${row.harness}`;
  const tracking = `refs/remotes/${TARGET.remote}/${TARGET.branch}`;
  const base = run(["git", "rev-parse", "--verify", tracking]);
  if (!base.ok) {
    problem(`${row.harness}: ${tracking} could not be read: ${base.stderr.trim()}`);
    continue;
  }
  const result = run(
    [
      GRAYBOX,
      "handoff",
      "--project",
      REPO,
      "--title",
      title,
      "--key",
      key,
      "--push",
      `${TARGET.remote}/${TARGET.branch}`,
      "--contains",
      base.stdout.trim(),
      "--via",
      "pr",
      "--guard",
      TARGET.guard,
    ],
    text,
  );
  if (result.status === 3) {
    say(`${row.harness}: not handed off, graybox still has its earlier request open`);
    continue;
  }
  if (!result.ok) {
    problem(`${row.harness}: graybox handoff failed: ${result.stderr.trim()}`);
    continue;
  }
  say(`${row.harness}: handed off (${title})`);
  state[row.harness] = target;
  writeState(STATE_FILE, state);
}
dropStalePending(pending);
finish();
