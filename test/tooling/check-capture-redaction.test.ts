import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// The check runs under Node, as graybox starts it, against a made-up operator
// configuration and a throwaway repository.
const script = fileURLToPath(new URL("../../scripts/check-capture-redaction.ts", import.meta.url));

const SECRET_RULE = "never deploy the purple service on a friday without asking the owner first";
const PUBLIC_RULE = "every capture keeps the bytes the harness wrote apart from redactions";

let dir: string;
let repo: string;
let home: string;
let base: string;

function put(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

function git(...args: string[]): string {
  const result = spawnSync(
    "git",
    ["-c", "user.name=Ada", "-c", "user.email=ada@example.com", ...args],
    { cwd: repo, encoding: "utf8" },
  );
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "redaction-"));
  repo = join(dir, "repo");
  home = join(dir, "home");
  put(home, ".agents/GLOBAL.md", `# Rules\n\n${SECRET_RULE}\n\n${PUBLIC_RULE}\n`);
  put(home, ".agents/skills/purple-deploy/SKILL.md", "Deploys the purple service.\n");
  put(
    home,
    ".agents/skills/hcn/SKILL.md",
    "drive every harness through one stable surface and nothing else\n",
  );
  put(repo, "AGENTS.md", `${PUBLIC_RULE}\n`);
  git("init", "-q", "-b", "main");
  git("add", "AGENTS.md");
  git("commit", "-q", "-m", "init");
  base = git("rev-parse", "HEAD");
});

afterEach(() => {
  rmSync(dir, { force: true, recursive: true });
});

function check(files: Record<string, string>, message = "fix: capture", guardHome = home) {
  for (const [path, text] of Object.entries(files)) put(repo, path, text);
  git("add", ...Object.keys(files));
  git("commit", "-q", "-m", message);
  const result = spawnSync("node", [script, base, git("rev-parse", "HEAD")], {
    cwd: repo,
    encoding: "utf8",
    env: { ...process.env, HCN_GUARD_HOME: guardHome },
  });
  return { status: result.status, out: result.stdout + result.stderr };
}

describe("capture redaction check", () => {
  it("passes a capture that holds none of the configuration", () => {
    const result = check({ "test/fixtures/a.jsonl": '{"type":"result","text":"ok"}\n' });

    expect(result.status).toBe(0);
  });

  it.each([
    ["an instruction echoed inside a JSON string", `{"text":"Rules\\n\\n${SECRET_RULE}"}`],
    ["an installed skill's name", '{"skills":["purple-deploy"]}'],
    ["an MCP tool name", '{"tools":["mcp__ledger__post_entry"]}'],
    ["an email address", '{"account":"someone@mailhost.io"}'],
    ["a binary file", "\u0000\u0001packed"],
    ["a hook's output", '{"type":"system","subtype":"hook_response","stdout":"friday host list"}'],
  ])("holds %s, without printing it", (_label, capture) => {
    const result = check({ "test/fixtures/a.jsonl": `${capture}\n` });

    expect(result.status).toBe(1);
    expect(result.out).toContain("test/fixtures/a.jsonl: ");
    expect(result.out).not.toMatch(/friday|purple|ledger|mailhost\.io/);
  });

  const words = SECRET_RULE.split(" ");
  const halves = [`${words.slice(0, 5).join(" ")} `, words.slice(5).join(" ")];
  const delta = (text: string) =>
    JSON.stringify({ type: "message_update", event: { type: "thinking_delta", delta: text } });
  it.each([
    ["delta records", `${halves.map(delta).join('\n{"type":"ping"}\n')}\n`],
    ["server-sent lines", `${halves.map((half) => `data: ${delta(half)}`).join("\n\n")}\n`],
    ["one JSON document", JSON.stringify({ chunks: halves.map((text) => ({ text })) }, null, 2)],
  ])("holds an instruction split across %s", (_label, capture) => {
    const result = check({ "test/fixtures/a.jsonl": capture });

    expect(result.status).toBe(1);
    expect(result.out).toContain("words in a row from ~/.agents/GLOBAL.md");
    expect(result.out).not.toMatch(/friday|purple/);
  });

  it("holds an email address split across delta records", () => {
    const capture = `${["someone@mail", "host.io wrote"].map(delta).join("\n")}\n`;

    const result = check({ "test/fixtures/a.jsonl": capture });

    expect(result.status).toBe(1);
    expect(result.out).toContain("an email address");
  });

  it("holds a skill's name split across delta records", () => {
    const capture = `${['listed "purple-', 'deploy" here'].map(delta).join("\n")}\n`;

    const result = check({ "test/fixtures/a.jsonl": capture });

    expect(result.status).toBe(1);
    expect(result.out).toContain("the quoted name of an installed skill");
  });

  const turns = [delta("ada@example.com"), '{"type":"turn_end"}', delta("OK")];
  it.each([
    ["lines", `${turns.join("\n")}\n`],
    ["a list", `[${turns.join(",")}]`],
    ["a wrapped list", `{"events":[${turns.join(",")}]}`],
  ])("does not glue one turn's address onto the next turn's text, in %s", (_label, capture) => {
    const result = check({ "test/fixtures/a.jsonl": capture });

    expect(result.status).toBe(0);
  });

  it("does not glue the items of a list into a name", () => {
    const result = check({
      "test/fixtures/a.jsonl": '{"parts":["write to someone@mail","host.io"]}\n',
    });

    expect(result.status).toBe(0);
  });

  it("holds an instruction quoted in a commit message", () => {
    const result = check({ "a.txt": "a\n" }, `fix: capture\n\n${SECRET_RULE}`);

    expect(result.status).toBe(1);
    expect(result.out).toContain("the commit message: ");
  });

  it("passes what the repository already publishes, and its own skills", () => {
    const result = check({
      "docs/note.md": `${PUBLIC_RULE}\n`,
      "skills/hcn/SKILL.md": "drive every harness through one stable surface and nothing else\n",
    });

    expect(result.status).toBe(0);
  });

  it.each([
    ".pi/AGENTS.md",
    ".pi/agents/helper.md",
    ".agents/PORTS.md",
    ".agents/skills/purple-deploy/references/hosts.md",
    ".claude/rules/deploy.md",
    ".gemini/extensions/deploy/GEMINI.md",
    ".config/opencode/agent/reviewer.md",
  ])("reads %s too", (file) => {
    const rule = "the staging database lives on the small machine under the desk";
    put(home, file, `${rule}\n`);

    const result = check({ "test/fixtures/a.jsonl": `{"text":"${rule}"}\n` });

    expect(result.status).toBe(1);
    expect(result.out).toContain(`~/${file}`);
  });

  it("passes a hook record whose output is redacted", () => {
    const result = check({
      "test/fixtures/a.jsonl":
        '{"type":"system","subtype":"hook_response","stdout":"<redacted: operator agent configuration (hook stdout), 5 chars>"}\n',
    });

    expect(result.status).toBe(0);
  });

  it("passes a skill name the repository already holds somewhere", () => {
    put(repo, "test/fixtures/old.jsonl", '{"skills":["purple-deploy"]}\n');
    git("add", "test/fixtures/old.jsonl");
    git("commit", "-q", "-m", "old capture");
    base = git("rev-parse", "HEAD");

    const result = check({ "test/fixtures/new.jsonl": '{"skills":["purple-deploy"]}\n' });

    expect(result.status).toBe(0);
  });

  it("cannot pass when there is no configuration to compare with", () => {
    const result = check({ "a.txt": "a\n" }, "fix: capture", join(dir, "empty"));

    expect(result.status).toBe(2);
  });
});
