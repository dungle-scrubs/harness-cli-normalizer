import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const id = "01a23fc3-f0c0-7b00-8de0-4aa6d4ee1d67";
const child = spawn("codex", ["app-server"], { stdio: ["pipe", "pipe", "ignore"] });
const timer = setTimeout(() => {
  child.kill();
  process.exitCode = 1;
}, 30000);
const send = (value) => child.stdin.write(`${JSON.stringify(value)}\n`);
createInterface({ input: child.stdout }).on("line", (line) => {
  const row = JSON.parse(line);
  if (row.id === 1) {
    send({ method: "initialized" });
    send({ id: 2, method: "thread/read", params: { threadId: id, includeTurns: false } });
  }
  if (row.id !== 2) return;
  if (row.error) {
    console.log(JSON.stringify(row.error));
    process.exitCode = 1;
  } else {
    const path = row.result.thread.path;
    if (!path?.endsWith(`${id}.jsonl`)) throw new Error("own session path missing");
    const records = readFileSync(path, "utf8").split("\n").filter(Boolean).map(JSON.parse);
    const settings = records
      .filter((r) => r.type === "turn_context")
      .map((r) =>
        Object.fromEntries(
          ["model", "effort", "approval_policy", "approvals_reviewer", "sandbox_policy"].map(
            (k) => [k, r.payload[k]],
          ),
        ),
      );
    console.log(JSON.stringify({ sessionId: id, settings }, null, 2));
    if (process.argv[2])
      writeFileSync(process.argv[2], `${JSON.stringify({ sessionId: id, settings }, null, 2)}\n`);
  }
  clearTimeout(timer);
  child.kill();
});
send({
  id: 1,
  method: "initialize",
  params: {
    clientInfo: { name: "hcn-followup-probe", version: "1" },
    capabilities: { experimentalApi: true },
  },
});
