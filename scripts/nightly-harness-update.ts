/**
 * Nightly harness update: find each harness whose latest release is newer
 * than its descriptor's `verifiedAgainst`, upgrade it on this machine, and
 * hand its re-verification to graybox as one request per harness.
 *
 *   bun scripts/nightly-harness-update.ts             # report and hand off
 *   bun scripts/nightly-harness-update.ts --upgrade   # upgrade the harnesses first
 *   bun scripts/nightly-harness-update.ts --dry-run   # print the requests, send nothing
 *
 * The script decides nothing about the update itself. graybox's Specify reads
 * the request, sorts the release into a routine anchor bump or a noteworthy
 * change, and asks the Owner about the noteworthy part. A harness already
 * handed off at the same target version is skipped until its target moves.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const GRAYBOX = process.env.GRAYBOX_BIN ?? join(homedir(), "dev/graybox/bin/graybox");
const STATE_FILE = join(
  process.env.XDG_STATE_HOME ?? join(homedir(), ".local/state"),
  "hcn-nightly-harness-update/handed-off.json",
);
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
const problems: string[] = [];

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
 * How each harness is brought to its latest release on this machine, and
 * where its release notes are published. Cursor runs through `@cursor/sdk`,
 * a dependency of this repository, so its upgrade is the ticket's own work.
 * Muse's launcher updates itself; its version source is the installed build.
 *
 * An upgrade replaces files a running copy may still load, so it waits for a
 * night when the binary is not running. Claude's native installer is the
 * exception: each version lives in its own folder, and only a link moves.
 */
const HARNESSES: Record<
  string,
  {
    upgrade?: (latest: string) => string[];
    upgradesWhileRunning?: true;
    notes?: { repo: string; tag: (v: string) => string };
  }
> = {
  claude: {
    upgrade: (latest) => ["claude", "install", latest],
    upgradesWhileRunning: true,
    notes: { repo: "anthropics/claude-code", tag: (v) => `v${v}` },
  },
  codex: {
    upgrade: () => ["brew", "upgrade", "--cask", "codex"],
    notes: { repo: "openai/codex", tag: (v) => `rust-v${v}` },
  },
  pi: {
    upgrade: () => ["pi", "update", "self"],
    notes: { repo: "earendil-works/pi", tag: (v) => `v${v}` },
  },
  antigravity: { upgrade: () => ["agy", "update"] },
  opencode: { upgrade: () => ["brew", "upgrade", "opencode"] },
  cursor: {},
  muse: {},
};

function say(line: string): void {
  process.stderr.write(`${line}\n`);
}

function run(argv: string[], input?: string): { ok: boolean; stdout: string; stderr: string } {
  const [cmd, ...rest] = argv;
  if (cmd === undefined) return { ok: false, stdout: "", stderr: "empty command" };
  const result = spawnSync(cmd, rest, {
    cwd: REPO,
    input,
    encoding: "utf8",
    timeout: 15 * 60_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  return {
    ok: result.status === 0,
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

/** A harness whose latest release could not be read is a problem, not a pass. */
function reportUnknown(rows: Row[]): void {
  for (const r of rows) {
    if (r.latest === null && (ONLY === undefined || r.harness === ONLY)) {
      problems.push(`${r.harness}: the latest release could not be read (${r.source})`);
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

/** The release notes for every stable release after `from`, up to `to`. */
function releaseNotes(harness: string, from: string, to: string): string {
  const source = HARNESSES[harness]?.notes;
  if (source === undefined) return "No release-notes source is known for this harness.";
  const result = run([
    "gh",
    "api",
    `repos/${source.repo}/releases?per_page=100`,
    "--jq",
    "[.[] | select(.prerelease | not) | {tag: .tag_name, body: .body}]",
  ]);
  let releases: { tag: string; body: string | null }[];
  try {
    if (!result.ok) throw new Error(result.stderr.trim());
    releases = JSON.parse(result.stdout) as { tag: string; body: string | null }[];
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    problems.push(`${harness}: release notes from ${source.repo} could not be read: ${why}`);
    return `The job could not read the release notes from https://github.com/${source.repo}/releases (${why}). Read them there.`;
  }
  const prefix = source.tag("");
  const inRange = releases
    .filter((r) => r.tag.startsWith(prefix))
    .map((r) => ({ version: r.tag.slice(prefix.length), body: r.body ?? "" }))
    .filter(
      (r) => /^\d/.test(r.version) && compare(r.version, from) > 0 && compare(r.version, to) <= 0,
    )
    .sort((a, b) => compare(b.version, a.version));
  if (inRange.length === 0) return `No stable release in ${source.repo} between ${from} and ${to}.`;
  // Newest first, so the release being verified is always in the request.
  const sections: string[] = [];
  // Each release gets an even share of the budget, less room for its heading.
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
      `[${omitted} older release(s) in the range left out for length; read them at https://github.com/${source.repo}/releases]`,
    );
  }
  return sections.join("\n\n");
}

function requestText(row: Row, target: string, notes: string): string {
  const installedLine =
    row.harness === "cursor"
      ? `hcn runs Cursor through the \`@cursor/sdk\` dependency, so the update is that dependency: pin it to exactly ${target} in this repository and verify against it.`
      : row.installed === null
        ? `No working \`${row.bin}\` was found on this machine. Install ${target} before verifying, and say so if that is not possible.`
        : `The installed \`${row.bin}\` on this machine is ${row.installed}. Verify against the installed version.${
            row.latest !== null && compare(row.installed, row.latest) < 0
              ? ` Its installer has not reached ${row.latest} yet; verify ${row.installed} and say so.`
              : ""
          }`;
  return `A scheduled job, not the Owner, sent this request. It runs nightly and found that ${row.harness} has moved past what hcn has verified.

hcn's ${row.harness} descriptor is verified against ${row.verifiedAgainst}. The latest published release is ${row.latest ?? "unknown"} (${row.source}). ${installedLine}

## What to do

Re-verify the ${row.harness} descriptor against ${target}, following docs/harness-updates.md and the rules in AGENTS.md: run \`bun run smoke:seven\` and \`bun run smoke:questions\` for ${row.harness}, test each context contract the descriptor declares, then update \`verifiedAgainst\`, \`versionSource\` and \`escalation.observedOn\` together from the probe output, capture new fixtures beside the old ones, audit skills/hcn, and finish with \`pnpm check\`, \`pnpm build\` and \`pnpm check:skill\`. Before committing a capture, grep it for the operator's own agent configuration and redact only that, as AGENTS.md says. Commit with a Conventional Commit message such as \`fix: re-verify ${row.harness} against ${target}\`.

## Routine or noteworthy

Read the release notes below and sort what changed:

- Routine: bug fixes, model-catalog changes, and anything hcn does not normalize. The anchor bump above is the whole ticket.
- Noteworthy: a new flag, mode, event, session, resume, approval or context feature that hcn could express in its one vocabulary; or a tripwire that fails, or native behaviour that no longer matches the descriptor.

If anything is noteworthy, ask the Owner in Specify before drafting: list each noteworthy item with the release-note line it comes from and what hcn could do with it, and recommend keeping this ticket to the anchor bump with the rest as later tickets. A failed tripwire is never papered over: keep the previous anchor and report the failure. Apply AGENTS.md's scope test to any proposed capability.

## Release notes (${row.verifiedAgainst} to ${target})

${notes}`;
}

interface HandedOff {
  [harness: string]: string;
}

/** A missing state file is a first run; an unreadable one stops the run, so no handoff repeats. */
function readState(): HandedOff {
  let text: string;
  try {
    text = readFileSync(STATE_FILE, "utf8");
  } catch {
    return {};
  }
  try {
    return JSON.parse(text) as HandedOff;
  } catch {
    say(`${STATE_FILE} is not valid JSON; fix or remove it before the next run`);
    process.exit(1);
  }
}

/** Written to a temporary file and renamed, so a crash never leaves half a file. */
function writeState(state: HandedOff): void {
  mkdirSync(dirname(STATE_FILE), { recursive: true });
  const temporary = `${STATE_FILE}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(temporary, STATE_FILE);
}

function finish(): never {
  for (const problem of problems) say(`problem: ${problem}`);
  process.exit(problems.length > 0 ? 1 : 0);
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

// Upgrade every harness installed below its latest release, not only those
// past their anchor: an installed copy older than the anchor is just as stale.
if (UPGRADE) {
  const stale = rows.filter(
    (r) =>
      r.installed !== null &&
      r.latest !== null &&
      compare(r.installed, r.latest) < 0 &&
      (ONLY === undefined || r.harness === ONLY),
  );
  for (const row of stale) {
    const spec = HARNESSES[row.harness];
    const argv = spec?.upgrade?.(row.latest as string);
    if (argv === undefined) continue;
    if (spec?.upgradesWhileRunning !== true && run(["pgrep", "-x", row.bin]).ok) {
      say(`${row.harness}: ${row.bin} is running; upgrade left for the next night`);
      continue;
    }
    say(`upgrading ${row.harness}: ${argv.join(" ")}`);
    if (DRY_RUN) continue;
    const result = run(argv);
    if (!result.ok)
      problems.push(`${row.harness}: \`${argv.join(" ")}\` failed: ${result.stderr.trim()}`);
  }
  if (DRY_RUN)
    say("dry run: nothing was upgraded, so the requests below use the versions installed now");
  else rows = versionRows();
}
reportUnknown(rows);

if (behind().length === 0) {
  say(
    problems.length > 0
      ? "no harness with a readable latest release is past its anchor"
      : "every harness is at its verified anchor; nothing to hand off",
  );
  finish();
}

const state = readState();
for (const row of behind()) {
  const target =
    row.harness === "cursor" || row.installed === null ? (row.latest as string) : row.installed;
  if (compare(target, row.verifiedAgainst) <= 0) {
    say(
      `${row.harness}: ${row.latest} is out, but the installed ${row.installed} is not past the anchor; skipped`,
    );
    continue;
  }
  if (state[row.harness] === target) {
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
  const result = run([GRAYBOX, "handoff", "--project", REPO, "--title", title], text);
  if (!result.ok) {
    problems.push(`${row.harness}: graybox handoff failed: ${result.stderr.trim()}`);
    continue;
  }
  say(`${row.harness}: handed off (${title})`);
  state[row.harness] = target;
  writeState(state);
}
finish();
