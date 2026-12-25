/**
 * Compare the models each harness offers with the ones hcn accepts.
 *
 *   bun scripts/check-models.ts          # one line per harness
 *   bun scripts/check-models.ts --json   # machine output for the nightly job
 *
 * Only a harness with a closed model list can refuse a model it supports, so
 * only those are asked. Every listing is metadata: no turn runs. A listing
 * that cannot be read is an error, never "no new models".
 *
 * `skipped-models.json` names the listed ids hcn leaves out on purpose, with
 * the reason, so the same id is not reported every night.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveModel } from "../src/interpretation/vocabulary.js";
import type { HarnessDescriptor } from "../src/knowledge/descriptor.js";
import { defaultDescriptors } from "../src/knowledge/overrides.js";

const TIMEOUT_MS = 60_000;
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

type Json = Record<string, unknown>;
type Send = (message: Json) => void;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const list = (value: unknown, what: string): Json[] => {
  if (!Array.isArray(value) || !value.every(isObject)) throw new Error(`no ${what} in the reply`);
  return value;
};

/** A missing or non-string id is an unreadable list, never a model named "undefined". */
const id = (value: unknown): string => {
  if (typeof value !== "string") throw new Error("a listed model has no id");
  return value;
};

/**
 * Runs a CLI, hands each JSON line to `read`, and stops it once `read`
 * returns ids. A child's own output never reaches the error text.
 */
function ask(
  command: string,
  args: string[],
  first: Json | null,
  read: (message: Json, send: Send) => string[] | undefined,
): Promise<string[]> {
  // An empty folder, so no project's configuration is loaded.
  const cwd = mkdtempSync(join(tmpdir(), "hcn-models-"));
  return new Promise<string[]>((done, fail) => {
    const child = spawn(command, args, { cwd, stdio: ["pipe", "pipe", "ignore"] });
    let settled = false;
    const settle = (finish: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill();
      finish();
    };
    const refuse = (why: string) => settle(() => fail(new Error(why)));
    const timer = setTimeout(() => refuse("timed out"), TIMEOUT_MS);
    const send: Send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
    const line = (text: string) => {
      if (settled || text.trim() === "") return;
      let message: unknown;
      try {
        message = JSON.parse(text);
      } catch {
        return; // a log line
      }
      if (!isObject(message)) return;
      try {
        const ids = read(message, send);
        if (ids !== undefined) settle(() => done(ids));
      } catch (error) {
        refuse(error instanceof Error ? error.message : "unreadable reply");
      }
    };
    let rest = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      const lines = (rest + chunk).split("\n");
      rest = lines.pop() ?? "";
      lines.forEach(line);
    });
    child.stdin.on("error", () => {}); // the exit below says what happened
    child.on("error", (error: NodeJS.ErrnoException) => refuse(error.code ?? "could not start"));
    child.on("close", (code) => {
      line(rest);
      refuse(`exit ${code} before a model list`);
    });
    if (first === null) child.stdin.end();
    else send(first);
  }).finally(() => rmSync(cwd, { force: true, recursive: true }));
}

/** The initialize reply lists the models of the signed-in account. */
const claude = () =>
  ask(
    "claude",
    [
      "-p",
      "--input-format",
      "stream-json",
      "--output-format",
      "stream-json",
      "--verbose",
      "--setting-sources",
      "",
      "--strict-mcp-config",
    ],
    { type: "control_request", request_id: "models", request: { subtype: "initialize" } },
    (message) => {
      if (message.type !== "control_response") return;
      const reply = isObject(message.response) ? message.response.response : undefined;
      return list(isObject(reply) ? reply.models : undefined, "models").map((model) =>
        id(model.resolvedModel ?? model.value),
      );
    },
  );

const codex = () =>
  ask("codex", ["debug", "models"], null, (message) =>
    list(message.models, "models").flatMap((model) => {
      if (model.visibility === "hide" || model.visibility === "none") return [];
      if (model.visibility !== "list") throw new Error("unknown model visibility");
      return [id(model.slug)];
    }),
  );

/** A new ACP session carries the model picker. No prompt is sent. */
const muse = () =>
  ask(
    "muse",
    ["acp"],
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: 1, clientCapabilities: {} },
    },
    (message, send) => {
      if (message.error !== undefined) throw new Error("the ACP server refused the request");
      if (message.id === 1) {
        send({
          jsonrpc: "2.0",
          id: 2,
          method: "session/new",
          params: { cwd: tmpdir(), mcpServers: [] },
        });
        return;
      }
      if (message.id !== 2) return;
      const result = isObject(message.result) ? message.result : {};
      const picker = list(result.configOptions, "options").find((option) => option.id === "model");
      return list(picker?.options, "models").map((model) => id(model.value));
    },
  );

const cursor = async (): Promise<string[]> => {
  const { Cursor } = await import("@cursor/sdk");
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, fail) => {
    timer = setTimeout(() => fail(new Error("timed out")), TIMEOUT_MS);
  });
  try {
    const models = Cursor.models.list().catch(() => {
      // Its message can carry account details.
      throw new Error("the Cursor SDK call failed");
    });
    return (await Promise.race([models, late])).map((model) => id(model.id));
  } finally {
    clearTimeout(timer);
  }
};

const LISTINGS: Record<string, () => Promise<string[]>> = { claude, codex, muse, cursor };

const skipped = JSON.parse(
  readFileSync(new URL("./skipped-models.json", import.meta.url), "utf8"),
) as Record<string, Record<string, string>>;

export interface ModelRow {
  harness: string;
  missing: string[];
  error: string | null;
}

async function check(h: HarnessDescriptor): Promise<ModelRow> {
  try {
    const read = LISTINGS[h.name];
    if (read === undefined) throw new Error("no model listing is declared for it");
    const ids = [...new Set(await read())];
    if (ids.length === 0) throw new Error("the model list is empty");
    if (!ids.every((name) => MODEL_ID.test(name))) throw new Error("invalid model id");
    const leftOut = skipped[h.name] ?? {};
    const missing = ids.filter(
      (name) => !resolveModel(h, name).curated && !Object.hasOwn(leftOut, name),
    );
    return { harness: h.name, missing: missing.sort(), error: null };
  } catch (error) {
    return {
      harness: h.name,
      missing: [],
      error: error instanceof Error ? error.message : "failed",
    };
  }
}

const closed = Object.values(defaultDescriptors()).filter(
  (h): h is HarnessDescriptor => h !== undefined && !h.vocabulary.extensible,
);
const rows = await Promise.all(closed.map(check));

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ rows }, null, 2));
} else {
  for (const row of rows) {
    console.log(`${row.harness}: ${row.error ?? (row.missing.join(", ") || "current")}`);
  }
}
// The SDK can hold the process open after its last call.
process.exit(rows.some((row) => row.error !== null) ? 1 : 0);
