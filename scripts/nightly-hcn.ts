#!/usr/bin/env bun
/** Upgrades the installed hcn. Previews with no arguments; the nightly job passes --upgrade. */
import { spawnSync } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { compareVersions } from "../src/interpretation/versions.js";

const PACKAGE = "@dungle-scrubs/harness-cli-normalizer";

class CheckFailure extends Error {}

function run(command: string, args: string[], failure: string, timeout = 30_000): string {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    timeout,
    maxBuffer: 8 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  });
  if (result.error || result.status !== 0) {
    const reason =
      (result.error as NodeJS.ErrnoException | undefined)?.code ??
      result.signal ??
      `exit ${result.status}`;
    throw new CheckFailure(`${failure} (${reason})`);
  }
  return result.stdout.trim();
}

function locateHcn() {
  const { Bun } = globalThis as { Bun?: { which(name: string): string | null } };
  const found = Bun?.which("hcn");
  if (!found) throw new CheckFailure("hcn is not on PATH");
  const bin = resolve(found);
  const prefix = dirname(dirname(bin));
  const root = realpathSync(prefix);
  if ([prefix, root].some((path) => path.split("/").includes("mise"))) {
    throw new CheckFailure(`${prefix} is mise-managed`);
  }

  // Resolve the prefix only. Resolving the expected package too would accept
  // an npm link into a development checkout as a global installation.
  const target = join(root, "lib/node_modules", PACKAGE, "dist/cli.js");
  if (!lstatSync(target, { throwIfNoEntry: false })?.isFile()) {
    throw new CheckFailure(`the global package is missing under ${prefix}`);
  }
  if (
    basename(dirname(bin)) !== "bin" ||
    realpathSync(bin) !== target ||
    realpathSync(target) !== target
  ) {
    throw new CheckFailure(`${bin} is not the global ${PACKAGE} copy`);
  }
  return { bin, prefix };
}

function stableVersion(version: string): string {
  if (
    !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version) ||
    !version.split(".").every((n) => Number.isSafeInteger(Number(n)))
  ) {
    throw new CheckFailure("expected a stable numeric version");
  }
  return version;
}

function checkHcn(upgrade: boolean): void {
  const { bin, prefix } = locateHcn();
  const installedVersion = () => stableVersion(run(bin, ["--version"], "hcn --version failed"));
  const installed = installedVersion();
  const latest = stableVersion(
    run("npm", ["view", `${PACKAGE}@latest`, "version"], "npm lookup failed", 60_000),
  );
  if (compareVersions(latest, installed) <= 0) {
    console.log(`hcn: ${installed} is current`);
    return;
  }
  if (!upgrade) {
    console.log(
      `hcn: ${latest} is available (installed ${installed}), run with --upgrade to install into ${prefix}`,
    );
    return;
  }
  run(
    "npm",
    ["install", "--global", "--prefix", prefix, `${PACKAGE}@${latest}`, "--no-audit", "--no-fund"],
    `the install of ${latest} failed`,
    600_000,
  );
  const verified = installedVersion();
  if (verified !== latest) {
    throw new CheckFailure(`the install wanted ${latest} but ${verified} is exposed`);
  }
  console.log(`hcn: upgraded ${installed} -> ${verified}`);
}

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== "--upgrade")) {
  console.error(
    `unknown argument: ${args.find((arg) => arg !== "--upgrade") ?? args[1]}\nusage: nightly-hcn.ts [--upgrade]`,
  );
  process.exit(2);
}

try {
  checkHcn(args.length === 1);
} catch (error) {
  // Native error messages can include part of the child's output.
  const reason =
    error instanceof CheckFailure
      ? error.message
      : ((error as NodeJS.ErrnoException)?.code ?? "check failed");
  console.error(`problem: hcn: ${reason}`);
  process.exitCode = 1;
}
