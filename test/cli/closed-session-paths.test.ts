/**
 * closedSessionPaths resolves a state directory that does not exist yet by
 * its closest existing ancestor, so the paths it returns name the directory
 * the launch will create, even when that ancestor is the filesystem root.
 */
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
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

test("the session store follows the descriptor's own store resolution", () => {
  const home = dedicatedHome();
  const env = { CODEX_HOME: home, HOME: home, HCN_STATE_DIR: join(dedicatedHome(), "state") };
  expect(closedSessionPaths(codexCli, env).store).toBe(join(home, "sessions"));
  const moved = {
    ...codexCli,
    store: { ...codexCli.store, rootEnv: [{ name: "CODEX_HOME", suffix: "threads" }] },
  };
  expect(closedSessionPaths(moved, env).store).toBe(join(home, "threads"));
});
