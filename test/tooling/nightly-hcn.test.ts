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

// The script runs under bun against a fake npm and hcn, so no case
// reaches this machine's CLIs, its npm registry or its global install.
const script = fileURLToPath(new URL("../../scripts/nightly-hcn.ts", import.meta.url));
const bun = spawnSync("sh", ["-c", "command -v bun"], { encoding: "utf8" }).stdout.trim();

interface Options {
  /** The arguments the script is given; none means a read-only preview. */
  args?: string[];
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
}

function makeWorld(options: Options): World {
  const layout = options.layout ?? "global";
  const prefix = layout === "mise" ? join(dir, "mise/installs/node/24.15.0") : join(dir, "prefix");
  const binDir = join(dir, "bin");
  const dist = join(prefix, "lib/node_modules/@dungle-scrubs/harness-cli-normalizer/dist/cli.js");

  writeFileSync(join(dir, "version.txt"), `${options.installed ?? "0.10.7"}\n`);
  writeFileSync(join(dir, "latest.txt"), `${options.latest ?? "0.10.7"}\n`);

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

  return { prefix };
}

interface Result {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly installs: string;
}

function runJob(options: Options = {}): Result {
  const world = makeWorld(options);
  const result = spawnSync(bun, [script, ...(options.args ?? [])], {
    encoding: "utf8",
    env: {
      PATH: `${join(world.prefix, "bin")}:${join(dir, "bin")}:/usr/bin:/bin`,
      HOME: dir,
    },
  });
  const read = (name: string) =>
    existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8") : "";
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    installs: read("installs"),
  };
}

describe("nightly hcn", () => {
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
    const result = runJob({ args: ["--nope"], latest: "0.10.8" });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("unknown argument: --nope");
    expect(result.installs).toBe("");
  });
});
