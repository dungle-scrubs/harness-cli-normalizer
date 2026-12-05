// Synthetic API responses; native Codex and hcn output are captured unchanged.
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const output = resolve(process.argv[2]);
await mkdir(output, { recursive: true });
const root = await mkdtemp(join(tmpdir(), "hcn-codex-spend-"));
const requests = [];
const results = [];
let scope = "api_key";
const server = createServer((request, response) => {
  requests.push({ method: request.method, url: request.url, scope });
  request.resume();
  response.writeHead(429, { "content-type": "application/json", "retry-after": "300" });
  response.end(
    JSON.stringify({ error: { code: `${scope}_spend_limit_exceeded`, message: "Request denied" } }),
  );
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
if (!address || typeof address === "string") throw new Error("No loopback address");
const cli = resolve("dist/cli.js");
async function run(label, command, args, session = false) {
  const home = join(root, label);
  const codexHome = join(home, "codex");
  await mkdir(codexHome, { recursive: true });
  await writeFile(
    join(codexHome, "config.toml"),
    `model = "gpt-6.1-sol"\nmodel_provider = "standin"\n[model_providers.standin]\nname = "Synthetic spend limit"\nbase_url = "http://127.0.0.1:${address.port}/v1"\nwire_api = "responses"\nenv_key = "HCN_PROBE_KEY"\nrequest_max_retries = 0\nstream_max_retries = 0\n`,
  );
  const child = spawn(command, args, {
    cwd: home,
    env: {
      HOME: home,
      CODEX_HOME: codexHome,
      XDG_CONFIG_HOME: join(home, "config"),
      PATH: "/opt/homebrew/bin:/usr/bin:/bin",
      HCN_PROBE_KEY: "synthetic-dummy-key",
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  let sent = false;
  let pending = "";
  const rpc = (value) => child.stdin.write(`${JSON.stringify(value)}\n`);
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
    if (session === "native") {
      pending += chunk;
      while (pending.includes("\n")) {
        const newline = pending.indexOf("\n");
        const record = JSON.parse(pending.slice(0, newline));
        pending = pending.slice(newline + 1);
        if (record.id === 1) {
          rpc({ method: "initialized", params: {} });
          rpc({
            id: 2,
            method: "thread/start",
            params: {
              model: "gpt-6.1-sol",
              modelProvider: "standin",
              cwd: home,
              approvalPolicy: "never",
              sandbox: "read-only",
            },
          });
        }
        if (record.id === 2)
          rpc({
            id: 3,
            method: "turn/start",
            params: {
              threadId: record.result.thread.id,
              input: [{ type: "text", text: "Reply OK. Do not use tools." }],
            },
          });
        if (record.method === "turn/completed") child.kill("SIGTERM");
      }
      return;
    }
    if (session && !sent && stdout.includes('"kind":"session"')) {
      sent = true;
      child.stdin.write('{"op":"send","id":"probe","text":"Reply OK. Do not use tools."}\n');
    }
    if (session && stdout.includes('"kind":"done"')) child.stdin.end();
  });
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const timer = setTimeout(() => child.kill("SIGTERM"), 45000);
  if (session === "native")
    rpc({
      id: 1,
      method: "initialize",
      params: { clientInfo: { name: "hcn-spend-probe", version: "1.0.0" } },
    });
  else if (!session) child.stdin.end();
  const exitCode = await new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  clearTimeout(timer);
  if (label.startsWith("api_key-")) {
    await writeFile(join(output, `${label}.ndjson`), stdout);
    await writeFile(join(output, `${label}.stderr.txt`), stderr);
  }
  const events = stdout.trim().split("\n").filter(Boolean).map(JSON.parse);
  results.push({
    label,
    exitCode,
    limits: events.filter((event) => event.kind === "limit").map((event) => event.code),
    failures: events.filter((event) => event.kind === "failure").map((event) => event.class),
    done: events.find((event) => event.kind === "done"),
    closed: events.find((event) => event.kind === "closed"),
  });
  console.log(JSON.stringify({ label, exitCode, stdout }));
}
try {
  for (scope of ["api_key", "project", "organization"]) {
    await run(`${scope}-native-session`, "/opt/homebrew/bin/codex", ["app-server"], "native");
    await run(`${scope}-native`, "/opt/homebrew/bin/codex", [
      "exec",
      "--json",
      "--skip-git-repo-check",
      "Reply OK. Do not use tools.",
    ]);
    await run(`${scope}-run`, process.execPath, [
      cli,
      "run",
      "codex",
      "Reply OK. Do not use tools.",
      "--json",
      "--questions",
      "none",
      "--timeout",
      "30",
    ]);
    await run(
      `${scope}-session`,
      process.execPath,
      [cli, "session", "codex", "--json", "--questions", "none"],
      true,
    );
  }
  await writeFile(join(output, "requests.json"), `${JSON.stringify(requests, null, 2)}\n`);
  await writeFile(join(output, "results.json"), `${JSON.stringify(results, null, 2)}\n`);
} finally {
  server.close();
}
