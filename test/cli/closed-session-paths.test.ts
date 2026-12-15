/**
 * closedSessionPaths resolves a state directory that does not exist yet by
 * its closest existing ancestor, so the paths it returns name the directory
 * the launch will create, even when that ancestor is the filesystem root.
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { closedSessionPaths } from "../../src/cli/closed-session.js";
import { codexCli } from "../../src/knowledge/codex.js";
import { cliFixtureTmpdir } from "./fixture-tmpdir.js";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const dedicatedHome = (): string => {
  const root = realpathSync(mkdtempSync(join(cliFixtureTmpdir(), "hcn-closed-paths-")));
  roots.push(root);
  return root;
};

test("a missing state directory directly under the root keeps its full name", () => {
  const state = `/zz-hcn-missing-${process.pid}`;
  const paths = closedSessionPaths(codexCli, {
    CODEX_HOME: dedicatedHome(),
    HOME: "/nonexistent-operator-home",
    HCN_STATE_DIR: state,
  });
  expect(paths.catalog).toBe(`${state}/closed-session/codex/catalog.json`);
  expect(paths.work).toBe(`${state}/closed-session/codex/work`);
});

test("a missing state directory below an existing one resolves that ancestor", () => {
  const home = dedicatedHome();
  const state = join(dedicatedHome(), "not", "yet");
  const paths = closedSessionPaths(codexCli, {
    CODEX_HOME: home,
    HOME: home,
    HCN_STATE_DIR: state,
  });
  expect(paths.home).toBe(`${state}/closed-session/codex/home`);
});

test("the linked-store check reads the store the descriptor resolves", () => {
  const home = dedicatedHome();
  const operator = dedicatedHome();
  mkdirSync(join(operator, ".codex", "sessions"), { recursive: true });
  symlinkSync(join(operator, ".codex", "sessions"), join(home, "threads"));
  const env = { CODEX_HOME: home, HOME: operator, HCN_STATE_DIR: join(dedicatedHome(), "state") };
  // codex files threads under CODEX_HOME/sessions, which is not the link.
  expect(() => closedSessionPaths(codexCli, env)).not.toThrow();
  const moved = {
    ...codexCli,
    store: { ...codexCli.store, rootEnv: [{ name: "CODEX_HOME", suffix: "threads" }] },
  };
  expect(() => closedSessionPaths(moved, env)).toThrow(/session store .* lies in the default/);
});
