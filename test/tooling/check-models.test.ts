import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// The script runs under bun against fake claude, codex and muse CLIs. Cursor's
// listing is an SDK call; an empty HOME has no sign-in, so its row is an error.
const script = fileURLToPath(new URL("../../scripts/check-models.ts", import.meta.url));
const bun = spawnSync("sh", ["-c", "command -v bun"], { encoding: "utf8" }).stdout.trim();

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "check-models-"));
});
afterEach(() => {
  rmSync(dir, { force: true, recursive: true });
});

const CLAUDE = { type: "control_response", response: { response: { models: [] as unknown[] } } };
const claudeReply = (...models: unknown[]) =>
  JSON.stringify({ ...CLAUDE, response: { response: { models } } });
const codexReply = (...models: unknown[]) => JSON.stringify({ models });
const museReply = (...ids: string[]) =>
  JSON.stringify({
    id: 2,
    result: { configOptions: [{ id: "model", options: ids.map((value) => ({ value })) }] },
  });

function rows(replies: { claude?: string; codex?: string; muse?: string }) {
  const fake = (name: string, body: string) => {
    writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  };
  const print = (name: string, text: string) => {
    writeFileSync(join(dir, `${name}.out`), `${text}\n`);
    return `cat "${dir}/${name}.out"`;
  };
  const reply = {
    claude: claudeReply({ value: "opus", resolvedModel: "claude-opus-5-5" }),
    codex: codexReply({ slug: "gpt-6.2-sol", visibility: "list" }),
    muse: museReply("muse-spark-1.2"),
    ...replies,
  };
  fake("claude", `read -r _\n${print("claude", reply.claude)}`);
  fake("codex", print("codex", reply.codex));
  // The second reply answers the second request, as the ACP server does.
  fake("muse", `read -r _\necho '{"id":1,"result":{}}'\nread -r _\n${print("muse", reply.muse)}`);
  const result = spawnSync(bun, [script, "--json"], {
    encoding: "utf8",
    env: { PATH: `${dir}:/usr/bin:/bin`, HOME: dir },
  });
  const found = JSON.parse(result.stdout).rows as {
    harness: string;
    missing: string[];
    error: string | null;
  }[];
  return (harness: string) => found.find((row) => row.harness === harness);
}

describe("check-models", () => {
  it("asks only the harnesses whose model list is closed", () => {
    const row = rows({});
    expect(["claude", "codex", "muse", "cursor"].every((name) => row(name))).toBe(true);
    expect(["pi", "antigravity", "opencode"].some((name) => row(name))).toBe(false);
  });

  it("reports each id hcn refuses, once, by the model an alias resolves to", () => {
    const row = rows({
      claude: claudeReply(
        { value: "opus", resolvedModel: "claude-test-new" },
        { value: "claude-test-new", resolvedModel: "claude-test-new" },
        { value: "claude-opus-5-5" },
      ),
      codex: codexReply(
        { slug: "gpt-test-new", visibility: "list" },
        { slug: "gpt-test-hidden", visibility: "hide" },
        { slug: "gpt-6.2-sol", visibility: "list" },
      ),
      muse: museReply("muse-test-new", "muse-spark-1.2"),
    });
    expect(row("claude")).toEqual({ harness: "claude", missing: ["claude-test-new"], error: null });
    expect(row("codex")).toEqual({ harness: "codex", missing: ["gpt-test-new"], error: null });
    expect(row("muse")).toEqual({ harness: "muse", missing: ["muse-test-new"], error: null });
  });

  it.each([
    ["claude", "not json", "exit 0 before a model list"],
    ["claude", '{"type":"control_response","response":{}}', "no models in the reply"],
    ["codex", '{"models":"none"}', "no models in the reply"],
    ["codex", codexReply({ slug: "gpt-6.2-sol", visibility: "maybe" }), "unknown model visibility"],
    ["codex", codexReply({ slug: "gpt-6.2-sol", visibility: "hide" }), "the model list is empty"],
    ["codex", codexReply({ slug: "../etc/passwd", visibility: "list" }), "invalid model id"],
    ["codex", codexReply({ visibility: "list" }), "a listed model has no id"],
    ["codex", codexReply({ slug: 7, visibility: "list" }), "a listed model has no id"],
    ["claude", claudeReply({ displayName: "x" }), "a listed model has no id"],
    ["muse", '{"id":2,"error":{"message":"private"}}', "the ACP server refused the request"],
    ["muse", '{"id":2,"result":{"configOptions":[]}}', "no models in the reply"],
  ])("is an error, never current, when %s prints %s", (harness, text, error) => {
    expect(rows({ [harness]: text })(harness)).toEqual({ harness, missing: [], error });
  });
});
