import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// The runner works on real git worktrees of a throwaway repository, against a
// fake hcn and gh, so no agent starts and nothing reaches GitHub.
const scripts = fileURLToPath(new URL("../../scripts", import.meta.url));
const which = (name: string) =>
  spawnSync("sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).stdout.trim();
const bun = which("bun");

let dir: string;
let repo: string;
let state: string;

const git = (...args: string[]) => {
  const result = spawnSync("git", [
    "-C",
    repo,
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@t",
    ...args,
  ]);
  if (result.status !== 0) throw new Error(String(result.stderr));
};
const fake = (name: string, body: string) => {
  const path = join(dir, "bin", name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
};
const request = (harness: string, text = "update it") => {
  mkdirSync(join(state, "pending"), { recursive: true });
  writeFileSync(join(state, "pending", `${harness}-1.0.0.md`), text);
};

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "nightly-agent-")));
  repo = join(dir, "clone");
  state = join(dir, "state/hcn-nightly-harness-update");
  mkdirSync(join(repo, "scripts"), { recursive: true });
  for (const name of ["nightly-harness-agent.ts", "nightly-harness-agent.md"]) {
    cpSync(join(scripts, name), join(repo, "scripts", name));
  }
  git("init", "-q", "-b", "main");
  git("add", ".");
  git("commit", "-q", "-m", "start");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
});
afterEach(() => {
  rmSync(dir, { force: true, recursive: true });
});

const CLEAN = '{"kind":"done","cause":"clean"}';
const LIMITED = '{"kind":"limit","code":"usage"}\n{"kind":"done","cause":"failed"}';

interface Night {
  /** What the agent writes to its result file, per harness it runs on. */
  result?: string | null;
  /** The events each agent prints. */
  events?: Record<string, string>;
  /** What GitHub says about the pull request. */
  pr?: { merged: boolean; branch?: string; checks?: unknown[]; unreadable?: boolean; sha?: string };
  /** Whether GitHub lists a merged pull request at the worktree's own commit. */
  mergedAtHead?: boolean;
  args?: string[];
}

function night({ result = null, events = {}, pr, mergedAtHead, args = [] }: Night = {}) {
  rmSync(join(dir, "turns"), { force: true });
  if (result !== null) writeFileSync(join(dir, "result.json"), result);
  for (const agent of ["claude", "codex"]) {
    writeFileSync(join(dir, `${agent}.events`), `${events[agent] ?? CLEAN}\n`);
  }
  // hcn run <agent> ... --prompt-file <brief>: the brief names the result file.
  // An agent stopped by a limit writes no result.
  fake(
    "hcn",
    `echo "$*" >> "${dir}/turns"
agent=$2
while [ "$1" != --prompt-file ]; do shift; done
target=$(sed -n 's/^- Result file: //p' "$2")
cat "${dir}/$agent.events"
if grep -q '"limit"' "${dir}/$agent.events"; then exit 1; fi
if [ -f "${dir}/result.json" ]; then cp "${dir}/result.json" "$target"; fi`,
  );
  const branch = pr?.branch ?? "chore/nightly-muse";
  // The worktree's own commit, unless the test names another.
  const tip = `$(git -C "${worktree(branch.replace("chore/nightly-", ""))}" rev-parse HEAD)`;
  const head = { ref: branch, sha: pr?.sha ?? "TIP" };
  const view = { merged: pr?.merged ?? false, head, base: { ref: "main" } };
  const say = (value: unknown) =>
    `echo "${JSON.stringify(value).replaceAll('"', '\\"').replace("TIP", tip)}"`;
  const checks = pr?.checks ?? [{ name: "check", conclusion: "success" }];
  const listed = mergedAtHead ? [{ number: 7, merged_at: "2026-12-25", head: { sha: "TIP" } }] : [];
  fake(
    "gh",
    `case "$2" in
*"pulls?"*) ${say(listed)} ;;
*/pulls/*) ${pr?.unreadable ? "echo 'API rate limit exceeded' >&2; exit 1" : say(view)} ;;
*/check-runs*) ${say({ check_runs: checks })} ;;
esac`,
  );
  const run = spawnSync(bun, [join(repo, "scripts/nightly-harness-agent.ts"), ...args], {
    encoding: "utf8",
    env: { PATH: `${dir}/bin:/usr/bin:/bin`, HOME: dir, XDG_STATE_HOME: join(dir, "state") },
  });
  rmSync(join(dir, "result.json"), { force: true });
  const turns = join(dir, "turns");
  return {
    status: run.status,
    log: run.stderr,
    turns: existsSync(turns) ? readFileSync(turns, "utf8").trim().split("\n") : [],
  };
}

const worktree = (harness: string) => join(`${repo}-work`, harness);
const outcome = (name: string, pr: number | null = 7) =>
  JSON.stringify({ outcome: name, pr, summary: "It went so." });

describe("nightly harness agent", () => {
  it("starts nothing without a request", () => {
    const result = night();
    expect(result.log).toContain("no request to carry out");
    expect(result.turns).toEqual([]);
    expect(result.status).toBe(0);
  });

  it("runs one agent per request and removes the worktree of a confirmed merge", () => {
    request("muse");
    const result = night({
      result: outcome("merged"),
      pr: { merged: true, branch: "chore/nightly-muse" },
    });
    expect(result.turns).toHaveLength(1);
    expect(result.turns[0]).toContain(`run claude --model claude-opus-5-5`);
    expect(result.turns[0]).toContain(`--cwd ${worktree("muse")}`);
    expect(result.log).toContain("muse: merged https://github.com/");
    expect(existsSync(worktree("muse"))).toBe(false);
    expect(result.status).toBe(0);
  });

  it.each([
    ["is still open", { merged: false, branch: "chore/nightly-muse" }],
    ["is another branch's", { merged: true, branch: "something-else" }],
  ])("fails a reported merge whose pull request %s", (_label, pr) => {
    request("muse");
    const result = night({ result: outcome("merged"), pr });
    expect(result.log).toContain("problem: muse: blocked");
    expect(result.log).toContain("reported a merge GitHub does not show");
    expect(existsSync(worktree("muse"))).toBe(true);
    expect(result.status).toBe(1);
  });

  it("keeps a merged worktree that holds uncommitted work", () => {
    request("muse");
    night({ result: outcome("waiting") });
    writeFileSync(join(worktree("muse"), "notes.txt"), "unsaved");
    const result = night({
      result: outcome("merged"),
      pr: { merged: true, branch: "chore/nightly-muse" },
    });
    expect(result.log).toContain("holds uncommitted work, so it was kept");
    expect(existsSync(join(worktree("muse"), "notes.txt"))).toBe(true);
  });

  it("hands over to codex only when a usage limit stopped claude", () => {
    request("muse");
    const limited = night({ result: outcome("waiting"), events: { claude: LIMITED } });
    expect(limited.turns.map((turn) => turn.split(" ")[1])).toEqual(["claude", "codex"]);

    const silent = night();
    expect(silent.turns).toHaveLength(1);
    expect(silent.log).toContain("claude left no result");
    expect(silent.status).toBe(1);
  });

  it("waits without failing when every agent is out of quota", () => {
    request("muse");
    const events = { claude: LIMITED, codex: LIMITED };
    for (let i = 0; i < 3; i++) {
      const result = night({ events });
      expect(result.turns).toHaveLength(2);
      expect(result.log).toContain("muse: waiting");
      expect(result.status).toBe(0);
    }
  });

  it("stops after two tries at one request and starts again when it changes", () => {
    request("muse");
    expect(night({ result: outcome("blocked") }).turns).toHaveLength(1);
    expect(night({ result: outcome("blocked") }).turns).toHaveLength(1);
    const third = night({ result: outcome("blocked") });
    expect(third.turns).toEqual([]);
    expect(third.log).toContain("was tried 2 times without a merge");
    expect(third.status).toBe(1);

    request("muse", "a newer release");
    expect(night({ result: outcome("blocked") }).turns).toHaveLength(1);
  });

  it("counts a night that was cut short", () => {
    request("muse");
    // The job's own timeout kills the runner while its agent works.
    night({ result: outcome("waiting") });
    fake("hcn", "kill -9 $PPID");
    for (let i = 0; i < 2; i++) {
      spawnSync(bun, [join(repo, "scripts/nightly-harness-agent.ts")], {
        env: { PATH: `${dir}/bin:/usr/bin:/bin`, HOME: dir, XDG_STATE_HOME: join(dir, "state") },
      });
    }
    expect(night({ result: outcome("blocked") }).turns).toEqual([]);
  });

  it("stops asking, without failing, about a request covered elsewhere", () => {
    request("muse");
    night({ result: outcome("nothing", null) });
    night({ result: outcome("nothing", null) });
    const third = night();
    expect(third.turns).toEqual([]);
    expect(third.log).toContain("already covered elsewhere");
    expect(third.status).toBe(0);
  });

  it("remembers a request is covered elsewhere after a night cut short", () => {
    request("muse");
    night({ result: outcome("nothing", null) });
    fake("hcn", "kill -9 $PPID");
    spawnSync(bun, [join(repo, "scripts/nightly-harness-agent.ts")], {
      env: { PATH: `${dir}/bin:/usr/bin:/bin`, HOME: dir, XDG_STATE_HOME: join(dir, "state") },
    });
    expect(night()).toMatchObject({ turns: [], status: 0 });
  });

  it.each([
    ["failed", [{ name: "check", conclusion: "failure" }], "check"],
    ["was still running", [{ name: "check", status: "in_progress", conclusion: null }], "check"],
    ["never ran", [], "no check ran"],
  ])("reports a merge whose CI %s", (_label, checks, named) => {
    request("muse");
    const pr = { merged: true, branch: "chore/nightly-muse", checks };
    const result = night({ result: outcome("merged"), pr });
    expect(result.log).toContain(`problem: muse: merged without passing CI: ${named}`);
    expect(result.status).toBe(1);
  });

  it("finds a merge the agent finished before a limit stopped it", () => {
    request("muse");
    const result = night({
      events: { claude: LIMITED, codex: LIMITED },
      mergedAtHead: true,
      pr: { merged: true, branch: "chore/nightly-muse" },
    });
    expect(result.log).toContain("muse: merged https://github.com/");
    expect(existsSync(worktree("muse"))).toBe(false);
  });

  it("says a merge could not be confirmed when GitHub cannot be read", () => {
    request("muse");
    const result = night({ result: outcome("merged"), pr: { merged: true, unreadable: true } });
    expect(result.log).toContain("API rate limit exceeded");
    expect(result.log).toContain("/pull/7");
    expect(result.log).not.toContain("does not show");
    expect(result.status).toBe(1);
    expect(existsSync(worktree("muse"))).toBe(true);
    // It says nothing about the work, so it never uses up the request's tries.
    night({ result: outcome("merged"), pr: { merged: true, unreadable: true } });
    expect(night({ result: outcome("open") }).turns).toHaveLength(1);
  });

  it("keeps a worktree whose last commits the merge does not hold", () => {
    request("muse");
    const result = night({ result: outcome("merged"), pr: { merged: true, sha: "abc" } });
    expect(result.log).toContain("holds commits the merge does not");
    expect(result.status).toBe(1);
    expect(existsSync(worktree("muse"))).toBe(true);
  });

  it("starts over from main when a kept worktree's work has merged since", () => {
    request("muse");
    night({ result: outcome("open") });
    writeFileSync(join(worktree("muse"), "kept.txt"), "merged work");
    const git = (...argv: string[]) => spawnSync("git", ["-C", worktree("muse"), ...argv]);
    git("add", "kept.txt");
    git("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "work");
    const checks = [{ name: "check", conclusion: "failure" }];
    const pr = { merged: true, checks };
    const next = night({ result: outcome("open"), mergedAtHead: true, pr });
    expect(next.turns).toHaveLength(1);
    expect(next.log).toContain("problem: muse: merged without passing CI: check");
    expect(existsSync(worktree("muse"))).toBe(true);
    expect(existsSync(join(worktree("muse"), "kept.txt"))).toBe(false);
  });

  it("stops what the agent left running in its worktree, and nothing else", () => {
    request("muse");
    night({ result: outcome("waiting") });
    const listing = join(dir, "lsof.out");
    fake(
      "hcn",
      `while [ "$1" != --prompt-file ]; do shift; done
at=$(cd "$(sed -n 's/^- Worktree: //p' "$2")" && pwd -P)
sleep 60 & echo "$!" > "${dir}/inside"; printf 'p%s\\nfcwd\\nn%s\\n' "$!" "$at" > "${listing}"
sleep 60 & echo "$!" > "${dir}/outside"; printf 'p%s\\nfcwd\\nn%s-2\\n' "$!" "$at" >> "${listing}"
echo '${outcome("waiting", null)}' > "$(sed -n 's/^- Result file: //p' "$2")"`,
    );
    // A night cut short left this one; it is stopped before the next agent starts.
    const earlier = spawn("sleep", ["60"], { stdio: "ignore" });
    writeFileSync(listing, `p${earlier.pid}\nfcwd\nn${realpathSync(worktree("muse"))}/test\n`);
    fake("lsof", `[ "$*" = "-a -d cwd -Fpn" ] && cat "${listing}"`);
    const run = spawnSync(bun, [join(repo, "scripts/nightly-harness-agent.ts")], {
      encoding: "utf8",
      env: { PATH: `${dir}/bin:/usr/bin:/bin`, HOME: dir, XDG_STATE_HOME: join(dir, "state") },
    });
    const running = (pid: string) => {
      const state = spawnSync("ps", ["-o", "state=", "-p", pid], { encoding: "utf8" }).stdout;
      return state.trim() !== "" && !state.trim().startsWith("Z");
    };
    const alive = (name: string) => running(readFileSync(join(dir, name), "utf8").trim());
    const left = {
      earlier: running(String(earlier.pid)),
      inside: alive("inside"),
      outside: alive("outside"),
    };
    process.kill(Number(readFileSync(join(dir, "outside"), "utf8")));
    expect(run.stderr).toContain("muse: stopped 1 processes its agent left running");
    expect(left).toEqual({ earlier: false, inside: false, outside: true });
  });

  it("goes on to the next harness after one is blocked", () => {
    request("claude");
    request("muse");
    const result = night({ result: outcome("blocked") });
    expect(result.turns).toHaveLength(2);
    expect(result.status).toBe(1);
  });

  it.each([
    ["not JSON", "merged"],
    ["an unknown outcome", outcome("done")],
    ["an unusable pull request", '{"outcome":"merged","pr":"7; rm","summary":"x"}'],
  ])("treats a result that is %s as none", (_label, result) => {
    request("muse");
    const run = night({ result });
    expect(run.log).toContain("claude left no result");
    expect(run.status).toBe(1);
  });

  it("starts nothing in a dry run or for another harness", () => {
    request("muse");
    expect(night({ args: ["--dry-run"] }).turns).toEqual([]);
    expect(night({ args: ["--only", "claude"] }).turns).toEqual([]);
    expect(existsSync(worktree("muse"))).toBe(false);
    expect(night({ args: ["--nope"] }).status).toBe(2);
  });
});
