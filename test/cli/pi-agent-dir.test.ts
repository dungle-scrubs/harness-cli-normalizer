import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { cliFixtureTmpdir } from "./fixture-tmpdir.js";

const cli = resolve("dist/cli.js");
const id = "55555555-5555-4333-8333-555555555555";

describe("Pi native config directory resume lookup", () => {
  test("run resolves --agent-dir before checking a named session and reporting resume-last", () => {
    const root = realpathSync.native(mkdtempSync(join(cliFixtureTmpdir(), "pi-agent-dir-")));
    const cwd = join(root, "workspace");
    const profile = join(cwd, "custom profile");
    const store = join(profile, "sessions", `--${cwd.slice(1).replaceAll("/", "-")}--`);
    const bin = join(root, "bin");
    for (const dir of [cwd, store, bin]) mkdirSync(dir, { recursive: true });
    writeFileSync(join(store, `stamp_${id}.jsonl`), "");
    const calls = join(root, "spawned");
    writeFileSync(join(bin, "pi"), `#!/bin/sh\ntouch '${calls}'\n`, {
      mode: 0o700,
    });
    const env = {
      HOME: join(root, "home"),
      HCN_CONFIG_DIR: join(root, "config"),
      PATH: `${bin}:/usr/bin:/bin`,
      PI_CODING_AGENT_DIR: join(root, "wrong-profile"),
    };
    try {
      for (const resume of [["--resume", id], ["--resume-last"]]) {
        const result = spawnSync(
          process.execPath,
          [
            cli,
            "run",
            "pi",
            "hello",
            "--json",
            "--cwd",
            cwd,
            ...resume,
            "--",
            "--agent-dir",
            "custom profile",
          ],
          { encoding: "utf8", env, timeout: 15000 },
        );
        expect(result.error).toBeUndefined();
        expect(existsSync(calls)).toBe(true);
        rmSync(calls);
        expect(result.stdout).not.toContain(`no pi session ${id} found`);
        if (resume[0] === "--resume-last") {
          expect(result.stdout).toContain(`store root ${store}`);
          expect(result.stdout).not.toContain("found no store directory");
        }
      }
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });
});
