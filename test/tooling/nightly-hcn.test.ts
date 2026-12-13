import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// The script runs under bun against a fake codex, npm and hcn, so no case
// reaches this machine's CLIs, its npm registry or its global install.
const script = fileURLToPath(new URL("../../scripts/nightly-hcn.ts", import.meta.url));
const bun = spawnSync("sh", ["-c", "command -v bun"], { encoding: "utf8" }).stdout.trim();

/** The catalog the fake codex prints: one model hcn knows, one it does not. */
const DRIFT_CATALOG = JSON.stringify({
  models: [
    { slug: "gpt-6.2-sol", visibility: "list", irrelevant: "field" },
    { slug: "gpt-test-unlisted", visibility: "list" },
    { slug: "gpt-test-hidden", visibility: "hide" },
    { slug: "gpt-test-none", visibility: "none" },
  ],
});
const KNOWN_CATALOG = JSON.stringify({
  models: [
    { slug: "gpt-6.2-sol", visibility: "list" },
    { slug: "gpt-6.1-terra", visibility: "list" },
  ],
});

interface Options {
  /** The arguments the script is given; none means a read-only preview. */
  args?: string[];
  /** What `codex debug models` prints. */
  models?: string;
  /** The exit code of `codex debug models`; 0 by default. */
  codexExit?: number;
  /** The version the exposed hcn reports. */
  installed?: string;
  /** The version `npm view` reports. */
  latest?: string;
  /** The exit code of the registry lookup; 0 by default. */
  npmViewExit?: number;
  /** The exit code of `npm install`; 0 by default. */
  installExit?: number;
  /** What the fake npm leaves behind after an install; the target by default. */
  installVersion?: string;
  /** How the exposed hcn is installed. */
  layout?: "global" | "npm-link" | "linked" | "wrapper" | "missing" | "mise";
  /** A review request left behind by an earlier night. */
  existingReport?: string;
}

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nightly-hcn-"));
});

afterEach(() => {
  rmSync(dir, { force: true, recursive: true });
});

function write(path: string, body: string, executable = false): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, body);
  if (executable) chmodSync(path, 0o755);
}

/** The fake hcn: it answers `--version` with the version file's content. */
function fakeHcn(path: string): void {
  write(
    path,
    `#!/bin/sh
if [ "$1" = "--version" ]; then cat "${dir}/version.txt"; fi
exit 0
`,
    true,
  );
}

interface World {
  readonly prefix: string;
  readonly state: string;
  readonly report: string;
}

function makeWorld(options: Options): World {
  const layout = options.layout ?? "global";
  const prefix = layout === "mise" ? join(dir, "mise/installs/node/24.15.0") : join(dir, "prefix");
  const binDir = join(dir, "bin");
  const state = join(dir, "state");
  const dist = join(prefix, "lib/node_modules/@dungle-scrubs/harness-cli-normalizer/dist/cli.js");

  writeFileSync(join(dir, "version.txt"), `${options.installed ?? "0.10.7"}\n`);
  writeFileSync(join(dir, "latest.txt"), `${options.latest ?? "0.10.7"}\n`);
  writeFileSync(join(dir, "models.json"), options.models ?? KNOWN_CATALOG);

  // The fake codex answers the one command the script may run.
  write(
    join(binDir, "codex"),
    `#!/bin/sh
echo "$*" >> "${dir}/codex-args"
if [ "$1" = "debug" ] && [ "$2" = "models" ]; then
  cat "${dir}/models.json"
  exit ${options.codexExit ?? 0}
fi
exit 1
`,
    true,
  );

  // The fake npm answers the registry lookup and the global install.
  if (options.installVersion !== undefined) {
    writeFileSync(join(dir, "install-version"), `${options.installVersion}\n`);
  }
  write(
    join(binDir, "npm"),
    `#!/bin/sh
case "$1" in
  view)
    if [ ${options.npmViewExit ?? 0} != "0" ]; then
      echo "the registry is unreachable" >&2
      exit ${options.npmViewExit ?? 0}
    fi
    cat "${dir}/latest.txt"
    ;;
  install)
    echo "$@" >> "${dir}/installs"
    if [ ${options.installExit ?? 0} != "0" ]; then
      echo "the install failed" >&2
      exit ${options.installExit ?? 0}
    fi
    if [ -f "${dir}/install-version" ]; then
      cat "${dir}/install-version" > "${dir}/version.txt"
    else
      target=$(echo "$@" | tr ' ' '\\n' | sed -n 's/^.*@dungle-scrubs\\/harness-cli-normalizer@//p' | head -1)
      printf '%s\\n' "$target" > "${dir}/version.txt"
    fi
    ;;
  *)
    exit 1
    ;;
esac
`,
    true,
  );

  // The exposed hcn, in the layout the case asks for.
  mkdirSync(join(prefix, "bin"), { recursive: true });
  rmSync(join(prefix, "bin/hcn"), { force: true });
  if (layout === "npm-link") {
    mkdirSync(join(dir, "dev"), { recursive: true });
    mkdirSync(join(prefix, "lib/node_modules/@dungle-scrubs"), { recursive: true });
    symlinkSync(
      join(dir, "dev"),
      join(prefix, "lib/node_modules/@dungle-scrubs/harness-cli-normalizer"),
    );
  }
  if (layout !== "missing") {
    mkdirSync(join(prefix, "lib/node_modules/@dungle-scrubs/harness-cli-normalizer/dist"), {
      recursive: true,
    });
    fakeHcn(dist);
  }
  if (layout === "global" || layout === "mise" || layout === "npm-link") {
    symlinkSync(
      "../lib/node_modules/@dungle-scrubs/harness-cli-normalizer/dist/cli.js",
      join(prefix, "bin/hcn"),
    );
  } else if (layout === "linked") {
    fakeHcn(join(dir, "dev/dist/cli.js"));
    symlinkSync(join(dir, "dev/dist/cli.js"), join(prefix, "bin/hcn"));
  } else {
    // A wrapper, and a copy whose package is gone.
    write(join(prefix, "bin/hcn"), '#!/bin/sh\nexec hcn "$@"\n', true);
  }

  if (options.existingReport !== undefined) {
    const report = join(state, "hcn-nightly-harness-update/codex-models.md");
    write(report, options.existingReport);
  }

  return {
    prefix,
    state,
    report: join(state, "hcn-nightly-harness-update/codex-models.md"),
  };
}

interface Result {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly installs: string;
  readonly codexArgs: string;
  readonly report: string | null;
  readonly reportExists: boolean;
}

function runJob(options: Options = {}): Result {
  const world = makeWorld(options);
  const result = spawnSync(bun, [script, ...(options.args ?? [])], {
    encoding: "utf8",
    env: {
      PATH: `${join(world.prefix, "bin")}:${join(dir, "bin")}:/usr/bin:/bin`,
      HOME: dir,
      XDG_STATE_HOME: world.state,
    },
  });
  const read = (name: string) =>
    existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8") : "";
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    installs: read("installs"),
    codexArgs: read("codex-args"),
    report: existsSync(world.report) ? readFileSync(world.report, "utf8") : null,
    reportExists: existsSync(world.report),
  };
}

describe("nightly hcn", () => {
  describe("codex catalog drift", () => {
    it("reports a new model and writes the review request", () => {
      const result = runJob({ args: ["--upgrade"], models: DRIFT_CATALOG });

      expect(result.status).toBe(0);
      expect(result.stdout).toContain("codex models: 1 new model ID: gpt-test-unlisted");
      expect(result.report).toContain("gpt-test-unlisted");
      expect(result.report).toContain("docs/harness-updates.md");
    });

    it("asks codex for the catalog only, never for its version", () => {
      const result = runJob({ args: ["--upgrade"], models: DRIFT_CATALOG });

      expect(result.codexArgs.trim()).toBe("debug models");
    });

    it("ignores hidden models and models the descriptor already knows", () => {
      const result = runJob({ args: ["--upgrade"], models: DRIFT_CATALOG });

      expect(result.stdout).not.toContain("gpt-test-hidden");
      expect(result.stdout).not.toContain("gpt-test-none");
      expect(result.stdout).not.toContain("gpt-6.2-sol");
      expect(result.report).not.toContain("gpt-test-hidden");
      expect(result.report).not.toContain("gpt-6.2-sol");
    });

    it("keeps the request outside pending/, where the cleanup cannot reach it", () => {
      const result = runJob({ args: ["--upgrade"], models: DRIFT_CATALOG });

      expect(result.reportExists).toBe(true);
      expect(existsSync(join(dir, "state/hcn-nightly-harness-update/pending"))).toBe(false);
    });

    it("clears the request after a successful check with no new model", () => {
      const drifted = runJob({ args: ["--upgrade"], models: DRIFT_CATALOG });
      expect(drifted.reportExists).toBe(true);

      const current = runJob({ args: ["--upgrade"], models: KNOWN_CATALOG });

      expect(current.status).toBe(0);
      expect(current.stdout).toContain("codex models: current");
      expect(current.reportExists).toBe(false);
    });

    it("keeps the previous request when the lookup fails", () => {
      const result = runJob({
        args: ["--upgrade"],
        models: KNOWN_CATALOG,
        codexExit: 1,
        existingReport: "# the earlier request\n",
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain("problem: codex models:");
      expect(result.report).toBe("# the earlier request\n");
    });

    it("writes nothing in a preview", () => {
      const result = runJob({ models: DRIFT_CATALOG });

      expect(result.status).toBe(0);
      expect(result.stdout).toContain("gpt-test-unlisted");
      expect(result.stdout).toContain("--upgrade");
      expect(result.reportExists).toBe(false);
    });

    it.each([
      ["not JSON", "this is not json"],
      ["not an object", "[1, 2, 3]"],
      ["without a models array", '{"models": "none"}'],
      ["with a malformed entry", '{"models": [{"slug": 7}]}'],
      ["with an unsafe slug", '{"models": [{"slug": "../etc/passwd", "visibility": "list"}]}'],
      [
        "with an unknown visibility",
        '{"models": [{"slug": "gpt-6.2-sol", "visibility": "maybe"}]}',
      ],
      ["with no visible model", '{"models": [{"slug": "gpt-6.2-sol", "visibility": "hide"}]}'],
    ])("fails when the catalog is %s", (_label, models) => {
      const result = runJob({ args: ["--upgrade"], models });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain("problem: codex models:");
      expect(result.reportExists).toBe(false);
    });
  });

  describe("the installed hcn", () => {
    it("installs the published version into the same prefix", () => {
      const result = runJob({
        args: ["--upgrade"],
        installed: "0.10.7",
        latest: "0.10.8",
      });

      expect(result.status).toBe(0);
      expect(result.installs).toBe(
        `install --global --prefix ${join(dir, "prefix")} @dungle-scrubs/harness-cli-normalizer@0.10.8 --no-audit --no-fund\n`,
      );
      expect(result.stdout).toContain("hcn: upgraded 0.10.7 -> 0.10.8");
    });

    it("previews a newer release without installing it", () => {
      const result = runJob({ installed: "0.10.7", latest: "0.10.8" });

      expect(result.status).toBe(0);
      expect(result.stdout).toContain("hcn: 0.10.8 is available (installed 0.10.7)");
      expect(result.installs).toBe("");
    });

    it.each([
      ["equal", "0.10.7", "0.10.7"],
      ["older", "0.10.7", "0.10.6"],
    ])("leaves an %s published version alone", (_label, installed, latest) => {
      const result = runJob({ args: ["--upgrade"], installed, latest });

      expect(result.status).toBe(0);
      expect(result.stdout).toContain(`hcn: ${installed} is current`);
      expect(result.installs).toBe("");
    });

    it.each([
      ["a leading zero", { latest: "00.10.8" }],
      ["the published version", { latest: "0.10.8-rc.1" }],
      ["the installed version", { installed: "0.10.7-rc.1" }],
    ])("fails when %s is not a stable release", (_label, over) => {
      const result = runJob({ args: ["--upgrade"], ...over });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain("problem: hcn:");
      expect(result.installs).toBe("");
    });

    it("fails when the registry lookup fails", () => {
      const result = runJob({ args: ["--upgrade"], latest: "0.10.8", npmViewExit: 1 });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain("problem: hcn:");
      expect(result.installs).toBe("");
    });

    it("fails when the install fails", () => {
      const result = runJob({
        args: ["--upgrade"],
        installed: "0.10.7",
        latest: "0.10.8",
        installExit: 1,
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain("problem: hcn: the install of 0.10.8 failed");
      expect(result.installs).toContain("@dungle-scrubs/harness-cli-normalizer@0.10.8");
    });

    it("fails when the exposed version does not match after the install", () => {
      const result = runJob({
        args: ["--upgrade"],
        installed: "0.10.7",
        latest: "0.10.8",
        installVersion: "0.10.9",
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain("hcn: the install wanted 0.10.8 but 0.10.9 is exposed");
    });

    it.each([
      ["package linked with npm", "npm-link", "is not the global"],
      ["linked", "linked", "is not the global"],
      ["wrapped", "wrapper", "is not the global"],
      ["missing", "missing", "is missing under"],
      ["mise-managed", "mise", "is mise-managed"],
    ])("refuses a %s hcn", (_label, layout, expected) => {
      const result = runJob({
        args: ["--upgrade"],
        layout: layout as Options["layout"],
        installed: "0.10.7",
        latest: "0.10.8",
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain(expected);
      expect(result.installs).toBe("");
    });

    it("never prints a child's stderr", () => {
      const result = runJob({
        args: ["--upgrade"],
        installed: "0.10.7",
        latest: "0.10.8",
        npmViewExit: 1,
      });

      expect(result.stdout).not.toContain("the registry is unreachable");
      expect(result.stderr).not.toContain("the registry is unreachable");
    });
  });

  it("rejects an unknown argument before any work", () => {
    const result = runJob({ args: ["--nope"], models: DRIFT_CATALOG, latest: "0.10.8" });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("unknown argument: --nope");
    expect(result.installs).toBe("");
    expect(result.reportExists).toBe(false);
    expect(result.codexArgs).toBe("");
  });

  it("still upgrades hcn when the catalog request cannot be written", () => {
    writeFileSync(join(dir, "state"), "not a directory");
    const result = runJob({ args: ["--upgrade"], models: DRIFT_CATALOG, latest: "0.10.8" });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("hcn: upgraded 0.10.7 -> 0.10.8");
    expect(result.stderr).toContain("problem: codex models:");
  });

  it("runs both checks even when one of them fails", () => {
    const result = runJob({
      args: ["--upgrade"],
      models: DRIFT_CATALOG,
      codexExit: 1,
      installed: "0.10.7",
      latest: "0.10.8",
    });

    // The catalog failed, and the hcn update still ran.
    expect(result.status).toBe(1);
    expect(result.installs).toContain("@dungle-scrubs/harness-cli-normalizer@0.10.8");
    expect(result.stdout).toContain("hcn: upgraded 0.10.7 -> 0.10.8");
  });
});
