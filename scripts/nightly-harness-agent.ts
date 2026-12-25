/**
 * Carry out the requests `nightly-harness-update.ts` left: one agent per
 * harness, one at a time, each in its own worktree.
 *
 *   bun scripts/nightly-harness-agent.ts             # run the agents
 *   bun scripts/nightly-harness-agent.ts --dry-run   # say what would run
 *   bun scripts/nightly-harness-agent.ts --only <harness>
 *
 * The agent's brief is `nightly-harness-agent.md`. This script decides only
 * what code can decide: which requests to start, how long each may take, and
 * whether a pull request reported as merged is. A request tried twice
 * without a merge waits until it changes, so one blocked harness does not spend
 * the quota every night. The run exits 1 when anything needs the owner.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SLUG = "dungle-scrubs/harness-cli-normalizer";
const STATE_DIR = join(
  process.env.XDG_STATE_HOME ?? join(homedir(), ".local/state"),
  "hcn-nightly-harness-update",
);
const PENDING_DIR = join(STATE_DIR, "pending");
const RUNS_DIR = join(STATE_DIR, "runs");
const ATTEMPTS_FILE = join(STATE_DIR, "attempts.json");
/** Beside the checkout, so an unfinished night's work is there the next night. */
const WORKTREES = `${REPO}-work`;

const MINUTE = 60_000;
/** Every agent together, one agent, and the least worth starting one with. */
const NIGHT_MS = 300 * MINUTE;
const AGENT_MS = 120 * MINUTE;
const LEAST_MS = 30 * MINUTE;
const ATTEMPTS_MAX = 2;

/** Tried in order: the next one takes over only when a usage limit stopped the last. */
const ROUTES = [
  ["claude", "claude-opus-5-5", "high"],
  ["codex", "gpt-6.3-astra", "medium"],
] as const;

const OUTCOMES = ["merged", "open", "waiting", "blocked", "nothing"] as const;
type Outcome = (typeof OUTCOMES)[number];
interface Result {
  outcome: Outcome;
  pr: number | null;
  summary: string;
}
/** Tries at one request that did not end in a merge, named by the hash of its text. */
type Attempts = Record<string, { request: string; tries: number; last?: Outcome }>;

const USAGE = "usage: nightly-harness-agent.ts [--dry-run] [--only <harness>]";
let DRY_RUN = false;
let ONLY: string | undefined;
{
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") DRY_RUN = true;
    else if (arg === "--only" && argv[i + 1] !== undefined && !argv[i + 1]?.startsWith("-"))
      ONLY = argv[++i];
    else {
      process.stderr.write(`unknown argument: ${arg}\n${USAGE}\n`);
      process.exit(2);
    }
  }
}

const say = (line: string): void => {
  process.stderr.write(`${line}\n`);
};
let failed = false;
const problem = (line: string): void => {
  failed = true;
  say(`problem: ${line}`);
};

function run(argv: readonly string[], cwd = REPO, timeout = 2 * MINUTE) {
  const [command = "", ...args] = argv;
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    timeout,
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return { ok: result.status === 0, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function must(argv: readonly string[], cwd = REPO): string {
  const result = run(argv, cwd);
  if (!result.ok) throw new Error(`\`${argv.join(" ")}\` failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

/**
 * The harness's worktree, kept from an unfinished night or made from origin/main.
 * One whose work has merged since is replaced, so an agent never builds on it.
 */
function worktree(harness: string): { path: string; branch: string } {
  const path = join(WORKTREES, harness);
  const branch = `chore/nightly-${harness}`;
  if (existsSync(path)) stopLeftovers(harness, path); // from a night that was cut short
  const merged = existsSync(path) ? mergedAtHead(path, branch) : null;
  if (merged !== null) finish(harness, mergeOf(merged, branch));
  if (existsSync(path)) return { path, branch };
  must(["git", "worktree", "prune"]);
  mkdirSync(WORKTREES, { recursive: true });
  const kept = run(["git", "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]).ok;
  must(
    kept
      ? ["git", "worktree", "add", path, branch]
      : ["git", "worktree", "add", "--no-track", "-b", branch, path, "origin/main"],
  );
  return { path, branch };
}

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Reads GitHub's REST API. Its quota is separate from the GraphQL one that agents use up. */
function github<T>(path: string): T {
  return JSON.parse(must(["gh", "api", `repos/${SLUG}/${path}`])) as T;
}

/** The merged pull request whose last commit is the worktree's own, if GitHub shows one. */
function mergedAtHead(path: string, branch: string): number | null {
  const head = must(["git", "rev-parse", "HEAD"], path);
  try {
    const pulls = github<{ number: number; merged_at: string | null; head: { sha: string } }[]>(
      `pulls?state=closed&base=main&head=${SLUG.split("/")[0]}:${branch}`,
    );
    return pulls.find((pull) => pull.merged_at !== null && pull.head.sha === head)?.number ?? null;
  } catch (error) {
    say(`${branch}: could not look for a merge: ${reason(error)}`);
    return null;
  }
}

/**
 * Reports a merge that went in without passing CI, then removes the harness's
 * worktree and branch. Work the merge does not hold keeps both.
 */
function finish(harness: string, merge: Merge | null): void {
  if (merge === null) return;
  if (merge.unchecked.length > 0) {
    problem(`${harness}: merged without passing CI: ${merge.unchecked.join(", ")}`);
  }
  const path = join(WORKTREES, harness);
  if (must(["git", "rev-parse", "HEAD"], path) !== merge.sha) {
    problem(`${harness}: ${path} holds commits the merge does not, so it was kept`);
    return;
  }
  if (must(["git", "status", "--porcelain"], path) !== "") {
    say(`${path} holds uncommitted work, so it was kept`);
    return;
  }
  must(["git", "worktree", "remove", path]);
  must(["git", "branch", "-D", `chore/nightly-${harness}`]); // squash-merged, so git cannot see it as merged
}

function readResult(file: string): Result | null {
  try {
    const { outcome, pr, summary } = JSON.parse(readFileSync(file, "utf8"));
    if (!OUTCOMES.includes(outcome) || typeof summary !== "string") return null;
    if (pr !== null && !Number.isSafeInteger(pr)) return null;
    return { outcome, pr, summary: summary.replace(/\s+/g, " ").slice(0, 600) };
  } catch {
    return null;
  }
}

/** A merged pull request: its last commit, and the CI checks that had not passed. */
interface Merge {
  sha: string;
  unchecked: string[];
}

interface Pull {
  merged: boolean;
  head: { ref: string; sha: string };
  base: { ref: string };
}

/**
 * What GitHub says about a pull request the agent reports merged; the agent's
 * word is not enough. Null means it is not merged. Throws when GitHub cannot be read.
 */
function mergeOf(pr: number | null, branch: string): Merge | null {
  if (pr === null) return null;
  const { merged, head, base } = github<Pull>(`pulls/${pr}`);
  if (!merged || head.ref !== branch || base.ref !== "main") return null;
  const { check_runs: checks } = github<{
    check_runs: { name: string; conclusion: string | null }[];
  }>(`commits/${head.sha}/check-runs?per_page=100`);
  if (checks.length === 0) return { sha: head.sha, unchecked: ["no check ran"] };
  return {
    sha: head.sha,
    unchecked: checks
      .filter((check) => !["success", "skipped", "neutral"].includes(check.conclusion ?? ""))
      .map((check) => check.name),
  };
}

/**
 * Stops what an ended agent left running in its worktree. A command it put in the
 * background outlives it, and a hung test run would hold a core until a restart.
 */
function stopLeftovers(harness: string, path: string): void {
  const listed = run(["lsof", "-a", "-d", "cwd", "-Fpn"]);
  if (listed.stdout === "") say(`${harness}: lsof listed no process, so none could be stopped`);
  const root = `n${realpathSync(path)}`; // lsof names folders without symlinks
  let pid = 0;
  let stopped = 0;
  for (const line of listed.stdout.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    if (line !== root && !line.startsWith(`${root}/`)) continue;
    try {
      process.kill(pid, "SIGKILL");
      stopped += 1;
    } catch {
      // it ended by itself
    }
  }
  if (stopped > 0) say(`${harness}: stopped ${stopped} processes its agent left running`);
}

/** Whether a usage limit ended the turn, from hcn's own events. */
function stoppedByLimit(events: string): boolean {
  let limited = false;
  let clean = false;
  for (const line of events.split("\n")) {
    try {
      const event = JSON.parse(line);
      if (event.kind === "limit") limited = true;
      if (event.kind === "done") clean = event.cause === "clean";
    } catch {
      // a partial last line
    }
  }
  return limited && !clean;
}

function carryOut(harness: string, request: string, until: number): Result {
  const { path, branch } = worktree(harness);
  const folder = join(RUNS_DIR, `${new Date().toISOString().slice(0, 10)}-${harness}`);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const resultFile = join(folder, "result.json");
  const briefFile = join(folder, "brief.md");
  const brief = readFileSync(join(REPO, "scripts/nightly-harness-agent.md"), "utf8");
  writeFileSync(
    briefFile,
    `${brief}
## This run

- Harness: ${harness}
- Worktree: ${path}
- Branch: ${branch}
- Request: ${request}
- Result file: ${resultFile}
`,
  );
  for (const [agent, model, effort] of ROUTES) {
    const budget = Math.min(AGENT_MS, until - Date.now());
    if (budget < LEAST_MS) break;
    rmSync(resultFile, { force: true });
    say(`${harness}: ${agent} ${model} starts, ${Math.round(budget / MINUTE)} minutes at most`);
    const events = join(folder, `${agent}.ndjson`);
    // Written as they come, so a night that is cut short still leaves them.
    const out = openSync(events, "w", 0o600);
    const log = openSync(join(folder, `${agent}.log`), "w", 0o600);
    spawnSync(
      "hcn",
      [
        ...["run", agent, "--model", model, "--effort", effort],
        ...["--autonomy", "--questions", "none", "--cwd", path],
        ...["--timeout", String(Math.floor(budget / 1000)), "--prompt-file", briefFile, "--json"],
      ],
      // hcn stops the agent itself; the timeout is for an hcn that hangs.
      { cwd: path, stdio: ["ignore", out, log], timeout: budget + 2 * MINUTE },
    );
    closeSync(out);
    closeSync(log);
    stopLeftovers(harness, path);
    const result = readResult(resultFile);
    if (result !== null) return result;
    if (!stoppedByLimit(readFileSync(events, "utf8"))) {
      return { outcome: "blocked", pr: null, summary: `${agent} left no result; see ${folder}` };
    }
    say(`${harness}: ${agent} reached its usage limit`);
    // The limit can fall between the merge and the result.
    const merged = mergedAtHead(path, branch);
    if (merged !== null) return { outcome: "merged", pr: merged, summary: "Merged at the limit." };
  }
  return { outcome: "waiting", pr: null, summary: "no agent had quota or time left" };
}

function readAttempts(): Attempts {
  if (!existsSync(ATTEMPTS_FILE)) return {};
  try {
    return JSON.parse(readFileSync(ATTEMPTS_FILE, "utf8"));
  } catch {
    say(`${ATTEMPTS_FILE} is not valid JSON; fix or remove it before the next run`);
    process.exit(1);
  }
}

function saveAttempts(attempts: Attempts): void {
  const temporary = `${ATTEMPTS_FILE}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(attempts, null, 2)}\n`);
  renameSync(temporary, ATTEMPTS_FILE);
}

const files = existsSync(PENDING_DIR) ? readdirSync(PENDING_DIR).sort() : [];
const requests = files.flatMap((file) => {
  const harness = /^([a-z]+)-[0-9][A-Za-z0-9.+-]*\.md$/.exec(file)?.[1];
  return harness === undefined || (ONLY !== undefined && harness !== ONLY)
    ? []
    : [{ harness, path: join(PENDING_DIR, file) }];
});
if (requests.length === 0) say("agents: no request to carry out");

const attempts = readAttempts();
const until = Date.now() + NIGHT_MS;
for (const { harness, path } of requests) {
  const request = createHash("sha256").update(readFileSync(path)).digest("hex");
  const before = attempts[harness];
  const earlier: Attempts[string] = before?.request === request ? before : { request, tries: 0 };
  const { tries } = earlier;
  if (tries >= ATTEMPTS_MAX && earlier.last === "nothing") {
    say(`${harness}: already covered elsewhere; waiting for a new request (${path})`);
    continue;
  }
  if (tries >= ATTEMPTS_MAX) {
    problem(
      `${harness}: was tried ${tries} times without a merge and waits for the owner or a new request (${path})`,
    );
    continue;
  }
  if (until - Date.now() < LEAST_MS) {
    say(`${harness}: no time left tonight; its request stays`);
    continue;
  }
  if (DRY_RUN) {
    say(`${harness}: would carry out ${path}`);
    continue;
  }
  // Counted before the agent starts, so a night that is cut short counts too.
  attempts[harness] = { ...earlier, tries: tries + 1 };
  saveAttempts(attempts);
  let result: Result;
  let merge: Merge | null = null;
  let unread = false;
  try {
    result = carryOut(harness, path, until);
  } catch (error) {
    result = { outcome: "blocked", pr: null, summary: reason(error) };
  }
  if (result.outcome === "merged") {
    try {
      merge = mergeOf(result.pr, `chore/nightly-${harness}`);
      if (merge === null) {
        const summary = "reported a merge GitHub does not show";
        result = { ...result, outcome: "blocked", summary };
      }
    } catch (error) {
      // An unreadable GitHub says nothing about the work, so it costs no attempt.
      unread = true;
      const summary = `reported a merge that could not be confirmed: ${reason(error)}`;
      result = { ...result, outcome: "waiting", summary };
    }
  }
  const link = result.pr === null ? "" : ` https://github.com/${SLUG}/pull/${result.pr}`;
  const line = `${harness}: ${result.outcome}${link} - ${result.summary}`;
  // Waiting costs no attempt: quota and sign-ins come back without a new request.
  if (result.outcome === "merged") delete attempts[harness];
  else if (result.outcome === "waiting") attempts[harness] = earlier;
  else attempts[harness] = { request, tries: tries + 1, last: result.outcome };
  if (unread || result.outcome === "open" || result.outcome === "blocked") problem(line);
  else say(line);
  saveAttempts(attempts);
  try {
    finish(harness, merge);
  } catch (error) {
    problem(`${harness}: cleanup failed: ${reason(error)}`);
  }
}
process.exit(failed ? 1 : 0);
