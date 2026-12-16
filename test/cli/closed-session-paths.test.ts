/**
 * closedSessionPaths resolves a state directory that does not exist yet by
 * its closest existing ancestor, so the paths it returns name the directory
 * the launch will create, even when that ancestor is the filesystem root.
 */
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { userInfo } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { closedSessionPaths } from "../../src/cli/closed-session.js";
import { ArgvRefusalError } from "../../src/interpretation/refusal.js";
import { codexCli } from "../../src/knowledge/codex.js";
import type { HarnessDescriptor } from "../../src/knowledge/descriptor.js";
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

/** Whether this filesystem resolves a differently-cased spelling of an
 * existing directory (the macOS default; Linux CI is case-sensitive). The
 * case-alias overlap test below needs that, so it skips with this reason
 * where the alias does not resolve. */
const CASE_ALIASES_RESOLVE = (() => {
  const root = dedicatedHome();
  mkdirSync(join(root, "Home"));
  try {
    statSync(join(root, "home"));
    return true;
  } catch {
    return false;
  }
})();

(CASE_ALIASES_RESOLVE ? test : test.skip)(
  CASE_ALIASES_RESOLVE
    ? "the overlap check refuses a case-alias state directory (issue #584)"
    : "the overlap check refuses a case-alias state directory (issue #584) [skipped: the temp filesystem is case-sensitive]",
  () => {
    const home = dedicatedHome();
    mkdirSync(join(home, "Home"));
    // Node's realpathSync keeps the given case, so the resolved strings
    // differ and the string comparison alone misses the overlap: only
    // filesystem identity catches that both name one directory.
    expect(() =>
      closedSessionPaths(codexCli, {
        CODEX_HOME: join(home, "Home"),
        HOME: join(home, "operator"),
        HCN_STATE_DIR: join(home, "home", "state"),
      }),
    ).toThrow(/overlap/);
  },
);

(CASE_ALIASES_RESOLVE ? test : test.skip)(
  CASE_ALIASES_RESOLVE
    ? "the overlap check refuses an existing state directory under a case-alias home (issue #584)"
    : "the overlap check refuses an existing state directory under a case-alias home (issue #584) [skipped: the temp filesystem is case-sensitive]",
  () => {
    const home = dedicatedHome();
    mkdirSync(join(home, "Home", "state"), { recursive: true });
    // The state directory exists, so its own identity is not the home's:
    // only the home found among its ancestors shows the overlap.
    expect(() =>
      closedSessionPaths(codexCli, {
        CODEX_HOME: join(home, "Home"),
        HOME: join(home, "operator"),
        HCN_STATE_DIR: join(home, "home", "state"),
      }),
    ).toThrow(/overlap/);
  },
);

(CASE_ALIASES_RESOLVE ? test : test.skip)(
  CASE_ALIASES_RESOLVE
    ? "the overlap check refuses a home inside a case-alias closed root (issue #584)"
    : "the overlap check refuses a home inside a case-alias closed root (issue #584) [skipped: the temp filesystem is case-sensitive]",
  () => {
    const root = dedicatedHome();
    const closedRoot = join(root, "State", "closed-session", "codex");
    mkdirSync(join(closedRoot, "home"), { recursive: true });
    expect(() =>
      closedSessionPaths(codexCli, {
        CODEX_HOME: join(root, "state", "closed-session", "codex", "home"),
        HOME: join(root, "operator"),
        HCN_STATE_DIR: join(root, "State"),
      }),
    ).toThrow(/overlap/);
  },
);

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

/** codex with its host-wide configuration paths moved under `root`, so a
 * test can place synthetic settings there. */
const hostConfigAt = (root: string): HarnessDescriptor => {
  const session = codexCli.sessionMode;
  const closed = session?.closed;
  if (!session || !closed) throw new Error("codex has a closed mode");
  return {
    ...codexCli,
    sessionMode: {
      ...session,
      closed: {
        ...closed,
        hostConfig: closed.hostConfig.map((path) => join(root, path)),
      },
    },
  };
};

const hostRefusal = (h: HarnessDescriptor, env: Record<string, string>): ArgvRefusalError => {
  try {
    closedSessionPaths(h, env);
  } catch (err) {
    expect(err).toBeInstanceOf(ArgvRefusalError);
    return err as ArgvRefusalError;
  }
  throw new Error("expected the host-config refusal");
};

const closedEnv = (): Record<string, string> => {
  const home = dedicatedHome();
  return { CODEX_HOME: home, HOME: dedicatedHome(), HCN_STATE_DIR: join(dedicatedHome(), "s") };
};

/** Settings that would open a closed session if Codex loaded them. */
const SYNTHETIC =
  '[mcp_servers.synthetic-probe]\ncommand = "synthetic-probe-server"\nmodel_instructions_file = "/synthetic/instructions.md"\n';

test("a host with no system or managed Codex settings passes", () => {
  const root = dedicatedHome();
  mkdirSync(join(root, "etc", "codex"), { recursive: true });
  mkdirSync(join(root, "Library", "Managed Preferences", userInfo().username), { recursive: true });
  expect(() => closedSessionPaths(hostConfigAt(root), closedEnv())).not.toThrow();
});

test.each([
  ["/etc/codex/config.toml", "system config"],
  ["/etc/codex/requirements.toml", "system requirements"],
  ["/etc/codex/managed_config.toml", "legacy managed config"],
  ["/Library/Managed Preferences/com.openai.codex.plist", "host managed preferences"],
])("%s (%s) refuses by path alone, never by its contents", (path, _kind) => {
  const root = dedicatedHome();
  const file = join(root, path);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, SYNTHETIC);
  // Unreadable: the check is an lstat and never opens the file.
  chmodSync(file, 0o000);
  const err = hostRefusal(hostConfigAt(root), closedEnv());
  expect(err.issue).toBe("invalid-option-value");
  expect(err.option).toBe("closed");
  expect(err.message).toContain(`${file} exists;`);
  expect(err.message).not.toContain("synthetic-probe");
  chmodSync(file, 0o600);
});

test("the operator's own managed preferences refuse under their login name", () => {
  const root = dedicatedHome();
  const user = userInfo().username;
  const file = join(root, "Library", "Managed Preferences", user, "com.openai.codex.plist");
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, SYNTHETIC);
  const err = hostRefusal(hostConfigAt(root), closedEnv());
  expect(err.message).toContain(`${file} exists;`);
  // Another user's managed preferences are not this session's.
  rmSync(file);
  mkdirSync(join(root, "Library", "Managed Preferences", `${user}-other`), { recursive: true });
  writeFileSync(
    join(root, "Library", "Managed Preferences", `${user}-other`, "com.openai.codex.plist"),
    SYNTHETIC,
  );
  expect(() => closedSessionPaths(hostConfigAt(root), closedEnv())).not.toThrow();
});

test("a dangling link at a host path refuses", () => {
  const root = dedicatedHome();
  mkdirSync(join(root, "etc", "codex"), { recursive: true });
  symlinkSync(join(root, "nowhere.toml"), join(root, "etc", "codex", "config.toml"));
  const err = hostRefusal(hostConfigAt(root), closedEnv());
  expect(err.message).toContain(`${join(root, "etc", "codex", "config.toml")} exists;`);
});

test("a host path whose check fails for another reason refuses as unchecked", () => {
  const root = dedicatedHome();
  const dir = join(root, "etc", "codex");
  mkdirSync(dir, { recursive: true });
  chmodSync(dir, 0o000);
  try {
    const err = hostRefusal(hostConfigAt(root), closedEnv());
    const unchecked = ["config.toml", "requirements.toml", "managed_config.toml"];
    expect(err.message).toContain(
      `${unchecked.map((name) => join(dir, name)).join(", ")} could not be checked;`,
    );
  } finally {
    chmodSync(dir, 0o700);
  }
});
