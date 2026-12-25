import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// The script runs under bun against fake `bun` (its version and model
// readers), `gh`, `pgrep` and installers, so no case touches this machine's CLIs.
const script = fileURLToPath(new URL("../../scripts/nightly-harness-update.ts", import.meta.url));
const bun = spawnSync("sh", ["-c", "command -v bun"], { encoding: "utf8" }).stdout.trim();

interface Row {
  harness: string;
  bin: string;
  verifiedAgainst: string;
  latest: string | null;
  source: string;
  status: string;
  installed: string | null;
}

const row = (harness: string, over: Partial<Row> = {}): Row => ({
  harness,
  bin: harness,
  verifiedAgainst: "1.0.0",
  latest: "1.0.0",
  source: `npm:${harness}`,
  status: "ok",
  installed: "1.0.0",
  ...over,
});

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nightly-"));
});

afterEach(() => {
  rmSync(dir, { force: true, recursive: true });
});

function fake(name: string, body: string): void {
  const path = join(dir, name);
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
}

interface Options {
  /** The rows of the first read, then of the read after the upgrades. */
  reads: [Row[], Row[]?];
  running?: boolean;
  /** One JSON array per release page, newest first. */
  releasePages?: unknown[][];
  /** What the fake `agy changelog` prints (exit 0). Omitted prints nothing. */
  changelog?: string;
  /** A non-zero exit for the fake `agy changelog`. */
  changelogExit?: number;
  args?: string[];
  /** What the model reader prints; every listing is current when omitted. */
  models?: { harness: string; missing: string[]; error: string | null }[] | "garbage";
}

function pendingFiles(): string[] {
  const folder = join(dir, "state", "hcn-nightly-harness-update", "pending");
  return existsSync(folder) ? readdirSync(folder).sort() : [];
}

function runJob(options: Options) {
  const [first, second = first] = options.reads;
  writeFileSync(join(dir, "rows1.json"), JSON.stringify({ rows: first }));
  writeFileSync(join(dir, "rows2.json"), JSON.stringify({ rows: second }));
  rmSync(join(dir, "read-once"), { force: true });
  const { models = [] } = options;
  writeFileSync(
    join(dir, "models.json"),
    models === "garbage" ? "not json" : JSON.stringify({ rows: models }),
  );
  fake(
    "bun",
    `if [ "$1" = scripts/check-models.ts ]; then cat "${dir}/models.json"; exit; fi
if [ -f "${dir}/read-once" ]; then cat "${dir}/rows2.json"; else : > "${dir}/read-once"; cat "${dir}/rows1.json"; fi`,
  );
  fake("pgrep", options.running ? "exit 0" : "exit 1");
  if (options.changelog !== undefined) {
    writeFileSync(join(dir, "changelog.txt"), options.changelog);
  }
  // antigravity's release notes come from its own CLI: `agy changelog`
  // prints the file (nothing when it does not exist), every other
  // invocation is an installer run logged like the others.
  fake(
    "agy",
    [
      'if [ "$1" = "changelog" ]; then',
      options.changelogExit
        ? `echo "changelog failed" >&2; exit ${options.changelogExit}`
        : `cat "${dir}/changelog.txt" 2>/dev/null || true`,
      "fi",
      `echo "agy $*" >> "${dir}/installs"`,
    ].join("\n"),
  );
  for (const installer of ["brew", "claude", "pi", "npm", "codex"]) {
    fake(installer, `echo "${installer} $*" >> "${dir}/installs"`);
  }
  const pages = options.releasePages ?? [[]];
  pages.forEach((page, i) => {
    writeFileSync(join(dir, `page${i + 1}.json`), JSON.stringify(page));
  });
  fake("gh", `page=\${2##*&page=}; cat "${dir}/page$page.json" 2>/dev/null || echo '[]'`);
  const result = spawnSync(bun, [script, ...(options.args ?? ["--upgrade"])], {
    encoding: "utf8",
    env: {
      PATH: `${dir}:/usr/bin:/bin`,
      HOME: dir,
      XDG_STATE_HOME: join(dir, "state"),
    },
  });
  const read = (name: string) =>
    existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8") : "";
  return {
    status: result.status,
    log: result.stderr,
    installs: read("installs"),
    /** Every saved request, joined. */
    request: pendingFiles()
      .map((name) => read(join("state", "hcn-nightly-harness-update", "pending", name)))
      .join("\n"),
    pendingFiles: pendingFiles(),
  };
}

describe("Fleet nightly entry point", () => {
  const entry = fileURLToPath(new URL("../../scripts/nightly-harness-update.sh", import.meta.url));
  const run = () =>
    spawnSync("/bin/sh", [entry], { cwd: dir, encoding: "utf8", env: { PATH: dir } });

  it("stops before every step when checkout preparation fails", () => {
    fake("git", 'if [ "$1" = branch ]; then echo main; else exit 1; fi');
    fake("pnpm", "echo unexpected");
    fake("bun", "echo unexpected");
    const result = run();
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
  });

  it.each([
    [0, 0, 0, 0],
    [7, 0, 0, 7],
    [0, 1, 0, 1],
    [0, 0, 3, 3],
    [7, 1, 3, 7],
  ])("runs every step and keeps the first failure (%i, %i, %i)", (update, hcn, agent, status) => {
    fake("git", 'if [ "$1" = branch ]; then echo main; fi');
    fake("pnpm", "exit 0");
    fake(
      "bun",
      `echo "$*"
case "$1" in
  scripts/nightly-harness-update.ts) exit ${update} ;;
  scripts/nightly-hcn.ts) exit ${hcn} ;;
esac
exit ${agent}`,
    );
    const result = run();
    expect(result.stdout.trim().split("\n")).toEqual([
      "scripts/nightly-harness-update.ts --upgrade",
      "scripts/nightly-hcn.ts --upgrade",
      "scripts/nightly-harness-agent.ts",
    ]);
    expect(result.status).toBe(status);
  });
});

describe("nightly harness update", () => {
  it.each([
    ["installed version", { installed: null }, "installed version could not be read"],
    ["latest release", { latest: null }, "latest release could not be read"],
  ])("fails the run when the first read misses the %s", (_label, missing, message) => {
    const result = runJob({ reads: [[row("pi", missing)], [row("pi")]] });

    expect(result.log).toContain(`pi: ${message}`);
    expect(result.status).toBe(1);
  });

  it("logs one install result for every harness", () => {
    const rows = [
      row("claude"),
      row("muse", { source: "installed:muse" }),
      row("cursor", { installed: null }),
    ];

    const result = runJob({ reads: [rows] });

    expect(result.log).toContain("claude: install: current at 1.0.0");
    expect(result.log).toContain("muse: install: not managed here");
    expect(result.log).toContain("cursor: install: not managed here");
    expect(result.status).toBe(0);
  });

  it("upgrades opencode from npm into ~/.local, never through Homebrew", () => {
    const result = runJob({
      reads: [[row("opencode", { installed: "0.9.0" })], [row("opencode", { installed: "1.0.0" })]],
    });

    expect(result.installs).toBe(
      `npm install --global --prefix ${join(dir, ".local")} opencode-ai@1.0.0\n`,
    );
    expect(result.status).toBe(0);
  });

  it("runs antigravity's updater, whose latest version is only the installed one", () => {
    const antigravity = (version: string) =>
      row("antigravity", {
        bin: "agy",
        source: "installed:agy",
        installed: version,
        latest: version,
      });

    const result = runJob({ reads: [[antigravity("1.0.0")], [antigravity("1.1.0")]] });

    expect(result.installs).toBe("agy update\n");
    expect(result.log).toContain("antigravity: install: upgraded 1.0.0 -> 1.1.0");
  });

  // Antigravity's release notes come from `agy changelog`, a hand-written
  // text reader: happy path first, then the malformed inputs the reader
  // must survive (exit failure, a printed format with no section, an empty
  // or truncated body, heading-like body lines, and unknown heading forms).
  describe("antigravity release notes from `agy changelog`", () => {
    const antigravityBehind = (verifiedAgainst: string, installed: string): Row =>
      row("antigravity", {
        bin: "agy",
        verifiedAgainst,
        source: "installed:agy",
        installed,
        latest: installed,
        status: "behind",
      });

    it("includes only the releases between the anchor and the target", () => {
      const changelog = [
        "1.1.0:",
        "· Added a thing.",
        "",
        "1.0.5:",
        "· Fixed a thing.",
        "",
        "1.0.0:",
        "· The anchor release, left out.",
        "",
        "0.9.0:",
        "· Too old to matter.",
      ].join("\n");

      const result = runJob({ reads: [[antigravityBehind("1.0.0", "1.1.0")]], changelog });

      expect(result.request).toContain("### 1.1.0\n· Added a thing.");
      expect(result.request).toContain("### 1.0.5\n· Fixed a thing.");
      expect(result.request).not.toContain("### 1.0.0");
      expect(result.request).not.toContain("0.9.0");
      expect(result.status).toBe(0);
    });

    it("fails the run when the changelog command fails", () => {
      const result = runJob({
        reads: [[antigravityBehind("1.0.0", "1.1.0")]],
        changelogExit: 1,
      });

      expect(result.log).toContain(
        "antigravity: release notes from `agy changelog` could not be read",
      );
      expect(result.request).toContain(
        "The job could not read the release notes from `agy changelog`",
      );
      expect(result.request).toContain("Run it yourself.");
      expect(result.status).toBe(1);
    });

    it.each([
      ["free text with no version heading", "some free text\nmore text"],
      ["an empty print", ""],
    ])("treats a changelog that is %s as a broken format, not an empty range", (_label, text) => {
      const result = runJob({ reads: [[antigravityBehind("1.0.0", "1.1.0")]], changelog: text });

      expect(result.log).toContain("no version section could be parsed");
      expect(result.request).toContain(
        "The job could not read the release notes from `agy changelog`",
      );
      expect(result.status).toBe(1);
    });

    it("a heading the format never uses stays body text: a miss, never a misread", () => {
      const changelog = [
        "1.1.0:",
        "· Backported to 0.9.5: not a section boundary.",
        "1.2.0-beta.1: not a pure dotted version either.",
        "1.2.0: trailing text after the colon is not a heading.",
        "",
        "1.0.5:",
        "· Fixed a thing.",
      ].join("\n");

      const result = runJob({ reads: [[antigravityBehind("1.0.0", "1.1.0")]], changelog });

      // The 1.1.0 body keeps the heading-like lines verbatim, and none of
      // them becomes its own section (0.9.5 and 1.2.0 are outside the range
      // and would otherwise vanish, or appear, as sections).
      expect(result.request).toContain("Backported to 0.9.5");
      expect(result.request).toContain("1.2.0-beta.1: not a pure dotted version");
      expect(result.request).toContain("trailing text after the colon is not a heading");
      expect(result.request).not.toContain("### 1.2.0");
      expect(result.status).toBe(0);
    });

    it("cuts long notes to the shared budget, newest release first", () => {
      const big = "· ".concat("x".repeat(20_000));
      const changelog = ["1.1.0:", big, "", "1.0.5:", big].join("\n");

      const result = runJob({ reads: [[antigravityBehind("1.0.0", "1.1.0")]], changelog });

      expect(result.request).toContain("[this release's notes are cut here]");
      expect(result.request).toContain("### 1.1.0");
      expect(result.request).toContain("### 1.0.5");
      expect(result.status).toBe(0);
    });

    it("a changelog with nothing in range is not a problem", () => {
      const changelog = ["1.0.0:", "· The anchor release.", "", "0.9.0:", "· Older."].join("\n");

      const result = runJob({ reads: [[antigravityBehind("1.0.0", "1.1.0")]], changelog });

      expect(result.request).toContain(
        "No stable release in `agy changelog` between 1.0.0 and 1.1.0.",
      );
      expect(result.status).toBe(0);
    });
  });

  it.each(["claude", "pi"])("upgrades %s while it is running", (harness) => {
    const result = runJob({
      reads: [[row(harness, { installed: "0.9.0" })], [row(harness)]],
      running: true,
    });

    expect(result.log).toContain(`${harness}: install: upgraded 0.9.0 -> 1.0.0`);
    expect(result.status).toBe(0);
  });

  it.each([
    ["stops short of", "0.9.5"],
    ["overshoots", "2.0.0"],
  ])("fails the run when an upgrade %s the intended version", (_label, got) => {
    const result = runJob({
      reads: [[row("pi", { installed: "0.9.0" })], [row("pi", { installed: got })]],
    });

    expect(result.log).toContain(`pi: install: wanted 1.0.0 but ${got} is installed`);
    expect(result.status).toBe(1);
  });

  it("fails the run once an upgrade has been deferred for three nights", () => {
    const night = () =>
      runJob({ reads: [[row("opencode", { installed: "0.9.0" })]], running: true });
    const statePath = join(dir, "state/hcn-nightly-harness-update/deferred.json");
    const backdate = () => {
      const state = JSON.parse(readFileSync(statePath, "utf8"));
      state.opencode.last = "2000-01-01";
      writeFileSync(statePath, JSON.stringify(state));
    };

    const first = night();
    expect(first.log).toContain("opencode: install: deferred, opencode is running (night 1)");
    expect(first.status).toBe(0);
    expect(night().log).toContain("(night 1)");
    backdate();
    expect(night().status).toBe(0);
    backdate();
    const third = night();
    expect(third.log).toContain("opencode: install has been deferred for 3 nights");
    expect(third.status).toBe(1);
  });

  it("saves no request for a harness whose installed version is unreadable", () => {
    const result = runJob({
      reads: [[row("codex", { installed: null, latest: "1.1.0", status: "behind" })]],
    });

    expect(result.pendingFiles).toEqual([]);
    expect(result.status).toBe(1);
  });

  it("pages release notes back to the verified version", () => {
    const release = (version: string, prerelease = false) => ({
      tag: `rust-v${version}`,
      prerelease,
      body: `notes for ${version}`,
    });
    const alphas = Array.from({ length: 20 }, (_, i) => release(`1.3.0-alpha.${i}`, true));
    const newest = [release("1.2.0"), ...alphas.slice(1)];

    const result = runJob({
      reads: [[row("codex", { installed: "1.2.0", latest: "1.2.0", status: "behind" })]],
      releasePages: [alphas, newest, [release("1.1.0"), release("1.0.0")]],
      args: [],
    });

    expect(result.request).toContain("notes for 1.2.0");
    expect(result.request).toContain("notes for 1.1.0");
    expect(result.request).not.toContain("alpha");
    expect(result.request).toContain(
      `${dir}/dev/harness-cli-normalizer/.scratch/codex-reverify-1.2.0/`,
    );
    expect(result.status).toBe(0);
  });

  describe("requests", () => {
    const behind = row("muse", {
      installed: "1.1.0",
      latest: "1.1.0",
      source: "installed:muse",
      status: "behind",
    });
    const offers = (harness: string, ...missing: string[]) => ({ harness, missing, error: null });

    it("puts a harness's version and new models in one request", () => {
      const result = runJob({ reads: [[behind]], models: [offers("muse", "muse-next", "muse-x")] });

      expect(result.pendingFiles).toEqual(["muse-1.1.0.md"]);
      expect(result.request).toContain(
        "# Update hcn's muse: 1.0.0 -> 1.1.0; new models muse-next, muse-x\n",
      );
      expect(result.request).toContain("- `muse-next`\n- `muse-x`");
      expect(result.request).toContain("## Release notes (1.0.0 to 1.1.0)");
      expect(result.status).toBe(0);
    });

    it("saves a request for new models when the version has not moved", () => {
      const result = runJob({
        reads: [[row("claude"), row("codex")]],
        models: [offers("claude", "claude-next"), offers("codex")],
      });

      expect(result.pendingFiles).toEqual(["claude-1.0.0.md"]);
      expect(result.request).toContain("# Update hcn's claude: new models claude-next\n");
      expect(result.request).not.toContain("## Version");
      expect(result.request).not.toContain("## Release notes");
      expect(result.log).toContain("codex: models: current");
    });

    it("drops a request once hcn has caught up", () => {
      expect(runJob({ reads: [[behind]] }).pendingFiles).toEqual(["muse-1.1.0.md"]);

      const caughtUp = runJob({ reads: [[row("muse")]], models: [offers("muse")] });

      expect(caughtUp.pendingFiles).toEqual([]);
      expect(caughtUp.status).toBe(0);
    });

    it("fails the run and keeps the earlier request when models cannot be listed", () => {
      runJob({ reads: [[row("muse")]], models: [offers("muse", "muse-next")] });

      const result = runJob({
        reads: [[row("muse")]],
        models: [{ harness: "muse", missing: [], error: "timed out" }],
      });

      expect(result.log).toContain("problem: muse: its models could not be listed (timed out)");
      expect(result.pendingFiles).toEqual(["muse-1.0.0.md"]);
      expect(result.status).toBe(1);
    });

    it("replaces a harness's older request even when its models cannot be listed", () => {
      runJob({ reads: [[row("muse")]], models: [offers("muse", "muse-next")] });

      const result = runJob({
        reads: [[behind]],
        models: [{ harness: "muse", missing: [], error: "timed out" }],
      });

      expect(result.pendingFiles).toEqual(["muse-1.1.0.md"]);
      expect(result.status).toBe(1);
    });

    it("fails the run and drops nothing when the model reader prints no rows", () => {
      runJob({ reads: [[row("muse")]], models: [offers("muse", "muse-next")] });

      const result = runJob({ reads: [[row("muse")]], models: "garbage" });

      expect(result.log).toContain("problem: models: check-models gave no rows");
      expect(result.pendingFiles).toEqual(["muse-1.0.0.md"]);
      expect(result.status).toBe(1);
    });

    it("saves nothing in a dry run", () => {
      const result = runJob({ reads: [[behind]], args: ["--dry-run"] });

      expect(result.pendingFiles).toEqual([]);
      expect(result.status).toBe(0);
    });
  });
});
