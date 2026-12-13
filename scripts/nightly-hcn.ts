#!/usr/bin/env bun
/** Preview with no arguments. Fleet passes --upgrade to apply both checks. */
import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { compareVersions } from "../src/interpretation/versions.js";
import { resolveModel } from "../src/interpretation/vocabulary.js";
import { codexCli } from "../src/knowledge/codex.js";

const PACKAGE = "@dungle-scrubs/harness-cli-normalizer";
// The version check prunes pending/ independently of catalog changes.
const REPORT_FILE = join(
  process.env.XDG_STATE_HOME || join(homedir(), ".local/state"),
  "hcn-nightly-harness-update",
  "codex-models.md",
);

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

function visibleModels(): Set<string> {
  const raw = run("codex", ["debug", "models"], "codex debug models failed");
  let catalog: unknown;
  try {
    catalog = JSON.parse(raw);
  } catch {
    throw new CheckFailure("invalid catalog JSON");
  }
  if (
    !catalog ||
    typeof catalog !== "object" ||
    !("models" in catalog) ||
    !Array.isArray(catalog.models)
  ) {
    throw new CheckFailure("missing models array");
  }
  const visible = new Set<string>();
  for (const entry of catalog.models) {
    if (typeof entry?.slug !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(entry.slug)) {
      throw new CheckFailure("invalid model slug");
    }
    if (entry.visibility === "hide" || entry.visibility === "none") continue;
    if (entry.visibility !== "list") throw new CheckFailure("unknown model visibility");
    visible.add(entry.slug);
  }
  if (!visible.size) throw new CheckFailure("no visible model in the catalog");
  return visible;
}

function checkCodexModels(upgrade: boolean): void {
  const missing = [...visibleModels()].filter((id) => !resolveModel(codexCli, id).curated).sort();
  if (!missing.length) {
    if (upgrade) rmSync(REPORT_FILE, { force: true });
    console.log("codex models: current");
    return;
  }
  console.log(
    `codex models: ${missing.length} new model ID${missing.length === 1 ? "" : "s"}: ${missing.join(", ")}`,
  );
  if (!upgrade) {
    console.log(`codex models: run with --upgrade to write ${REPORT_FILE}`);
    return;
  }

  const request = `# Review new Codex models

Codex lists these models, but hcn's descriptor does not recognize them.

${missing.map((id) => `- \`${id}\``).join("\n")}

Follow \`docs/harness-updates.md\` to verify each ID and its supported reasoning
efforts before changing \`src/knowledge/codex.ts\`. A catalog change alone does
not warrant a CLI version bump.
`;
  mkdirSync(dirname(REPORT_FILE), { recursive: true });
  const temporary = `${REPORT_FILE}.${process.pid}.tmp`;
  writeFileSync(temporary, request, { flag: "wx" });
  renameSync(temporary, REPORT_FILE);
  console.log(`codex models: review request written to ${REPORT_FILE}`);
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

for (const [name, check] of [
  ["codex models", checkCodexModels],
  ["hcn", checkHcn],
] as const) {
  try {
    check(args.length === 1);
  } catch (error) {
    // Native error messages can include part of the catalog or other child output.
    const reason =
      error instanceof CheckFailure
        ? error.message
        : ((error as NodeJS.ErrnoException)?.code ?? "check failed");
    console.error(`problem: ${name}: ${reason}`);
    process.exitCode = 1;
  }
}
