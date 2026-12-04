/** Replay native Codex 0.174.0 spend-cap captures through the built CLI. */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { cliFixtureTmpdir } from "./fixture-tmpdir.js";

const fixture = (name: string): string[] =>
  readFileSync(resolve("test/fixtures/harnesses", `${name}.ndjson`), "utf8")
    .trim()
    .split("\n");
const execRecords = fixture("codex-spend-limit");
const sessionRecords = fixture("codex-spend-limit-session");

const peer = (records: readonly string[]): string => `#!${process.execPath}
const records = ${JSON.stringify(records)}.map(JSON.parse);
const emit = (record) => console.log(JSON.stringify(record));
if (process.argv.includes("exec")) {
  for (const record of records) emit(record);
  process.exitCode = 1;
} else {
  const error = records[0].params;
  require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
    const request = JSON.parse(line);
    if (request.method === "initialize") emit({ id: request.id, result: {} });
    if (request.method === "thread/start") emit({ id: request.id, result: { thread: { id: error.threadId } } });
    if (request.method === "turn/start") {
      emit({ id: request.id, result: { turn: { id: error.turnId, status: "inProgress" } } });
      for (const record of records) emit(record);
    }
  });
}
`;

const run = async (
  mode: string,
  records: readonly string[],
): Promise<{
  readonly events: readonly Record<string, unknown>[];
  readonly status: number | null;
}> => {
  const root = mkdtempSync(join(cliFixtureTmpdir(), "codex-spend-limit-"));
  try {
    const bin = join(root, "bin");
    mkdirSync(bin);
    writeFileSync(join(bin, "codex"), peer(records), { mode: 0o755 });
    const child = spawn(
      process.execPath,
      [
        resolve("dist/cli.js"),
        mode,
        "codex",
        "--json",
        "--questions",
        "none",
        ...(mode === "run" ? ["Reply OK"] : []),
      ],
      {
        cwd: root,
        env: {
          CODEX_HOME: join(root, "codex"),
          HCN_STATE_DIR: join(root, "state"),
          HOME: root,
          PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
          XDG_CONFIG_HOME: root,
          XDG_DATA_HOME: root,
          XDG_STATE_HOME: root,
        },
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
    let stdout = "";
    let sent = false;
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
      if (mode === "session" && !sent && stdout.includes('"kind":"session"')) {
        sent = true;
        child.stdin.write('{"op":"send","id":"probe","text":"Reply OK"}\n');
      }
      if (mode === "session" && stdout.includes('"kind":"done"')) child.stdin.end();
    });
    child.stderr.resume();
    if (mode === "run") child.stdin.end();
    const status = await new Promise<number | null>((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });
    return {
      events: stdout
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as Record<string, unknown>),
      status,
    };
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
};

describe.each([
  { mode: "run", records: execRecords },
  { mode: "session", records: sessionRecords },
])("Codex $mode spend caps through the built CLI (#520)", ({ mode, records }) => {
  test.each(["key", "project", "organization"])(
    "%s scope classifies in run and session without a public limit event",
    async (scope) => {
      const index = ["key", "project", "organization"].indexOf(scope) * 2;
      const { events, status } = await run(mode, records.slice(index, index + 2));
      expect(status).toBe(1);
      expect(events.some((event) => event.kind === "limit")).toBe(false);
      expect(events).toContainEqual({
        kind: "error",
        message: `Your API ${scope} has reached its spend limit.`,
        terminal: true,
      });
      expect(events).toContainEqual(
        expect.objectContaining({ kind: "failure", class: "usage-limit", code: "usage-limit" }),
      );
      expect(events.find((event) => event.kind === "done")).toMatchObject({
        cause: "limit",
        failure: { class: "usage-limit" },
      });
      if (mode === "session")
        expect(events.at(-1)).toMatchObject({ kind: "closed", cause: "limit" });
      if (mode === "run")
        expect(events.filter((event) => event.kind === "failure")).toHaveLength(1);
    },
  );
});
