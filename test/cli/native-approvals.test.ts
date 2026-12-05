import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  closeSync,
  constants,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { expect, test } from "vitest";
import { cliFixtureTmpdir } from "./fixture-tmpdir.js";
import { ensureTestStateSandbox } from "./setup-state.js";

const bun = execFileSync("which", ["bun"], { encoding: "utf8" }).trim();
const cli = resolve("src/cli/index.ts");
const sessionId = "907feafe-e82b-4df4-91ba-4f1aeb987508";

test("public native approval refusal proves that no process or prompt was attempted", () => {
  const root = realpathSync(mkdtempSync(join(cliFixtureTmpdir(), "hcn-native-refusal-")));
  try {
    const result = spawnSync(
      bun,
      [
        cli,
        "run",
        "codex",
        "--json",
        "--native-approvals",
        "--resume",
        sessionId,
        "--cwd",
        root,
        "--native-settings-fingerprint",
        "a".repeat(64),
        "--model",
        "competing-model",
        "--prompt",
        "must not submit",
      ],
      {
        cwd: root,
        env: {
          CODEX_HOME: join(root, "codex-home"),
          HCN_CONFIG_DIR: join(root, "hcn-config"),
          // No HOME in this env: without the override the CLI's command
          // ledger falls back to the operator's real ~/.local/state.
          HCN_STATE_DIR: ensureTestStateSandbox(),
          PATH: "",
        },
        encoding: "utf8",
        timeout: 2000,
      },
    );
    expect(result.status).toBe(2);
    const events = result.stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(events).toMatchObject([
      {
        kind: "failure",
        nativeApproval: {
          phase: "preflight",
          process: "not-attempted",
          prompt: "not-submitted",
          reason: "request-refused",
        },
      },
      {
        kind: "done",
        cause: "failed",
        failure: { nativeApproval: { process: "not-attempted", prompt: "not-submitted" } },
      },
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/**
 * Both process tests below wait on a real child: spawn, stream, signal,
 * exit. The watchdog is a last resort against a genuine hang, NOT a
 * deadline for the work - a watchdog inside the range a loaded runner
 * needs turns "slow machine" into "wrong answer". CI failed this file at
 * 4054 ms against a 4000 ms watchdog: the SIGKILL landed first, so the
 * child never sent SIGTERM to the peer and `code` came back null.
 *
 * So the watchdog sits far above any plausible run (local: ~600 ms), the
 * per-test timeout sits above the watchdog so the watchdog is what fires,
 * and a fired watchdog is asserted directly - a hang then reports as a
 * hang instead of as a confusing exit-code mismatch.
 */
const WATCHDOG_MS = 20_000;
const TEST_TIMEOUT_MS = 40_000;

test(
  "a broken public output pipe terminates the owned approval process before HCN exits",
  async () => {
    const root = realpathSync(mkdtempSync(join(cliFixtureTmpdir(), "hcn-native-broken-output-")));
    let poll: ReturnType<typeof setInterval> | undefined;
    let fifoRead: number | undefined;
    let fifoWrite: number | undefined;
    try {
      const { env, fingerprint, nativeLog } = nativeApprovalFixture(root);
      const peer = join(root, "bin", "codex");
      writeFileSync(
        peer,
        readFileSync(peer, "utf8") +
          '\nprocess.on("SIGTERM",()=>{save({signal:"SIGTERM"});process.exit(0);});\n',
      );
      // Stream-based closure remained racy on Bun/Linux. A FIFO lets the
      // consumer close the read descriptor before inducing the CLI's next write.
      const fifo = join(root, "stdout.fifo");
      const made = spawnSync("/usr/bin/mkfifo", [fifo]);
      expect(made.status, String(made.stderr)).toBe(0);
      fifoRead = openSync(fifo, constants.O_RDONLY | constants.O_NONBLOCK);
      fifoWrite = openSync(fifo, constants.O_WRONLY | constants.O_NONBLOCK);
      const child = spawn(
        bun,
        [
          cli,
          "run",
          "codex",
          "--json",
          "--native-approvals",
          "--resume",
          sessionId,
          "--cwd",
          root,
          "--native-settings-fingerprint",
          fingerprint,
          "--questions",
          "none",
          "--prompt",
          "fixture",
        ],
        { cwd: root, env, stdio: ["pipe", fifoWrite, "pipe"] },
      );
      let output = "";
      let disconnected = false;
      child.stderr?.resume();
      child.stdin?.on("error", () => {});
      const buf = Buffer.alloc(65536);
      poll = setInterval(() => {
        if (fifoRead === undefined) return;
        let read: number;
        try {
          read = readSync(fifoRead, buf, 0, buf.byteLength, null);
        } catch (error) {
          if (
            error instanceof Error &&
            "code" in error &&
            (error.code === "EAGAIN" || error.code === "EWOULDBLOCK")
          ) {
            return;
          }
          throw error;
        }
        if (read <= 0) return;
        output += buf.subarray(0, read).toString();
        if (!disconnected && output.includes('"approval-request"')) {
          disconnected = true;
          clearInterval(poll);
          closeSync(fifoRead);
          fifoRead = undefined;
          child.stdin?.write('{"op":"invalid"}\n');
        }
      }, 1);
      let watchdogFired = false;
      const watchdog = setTimeout(() => {
        watchdogFired = true;
        child.kill("SIGKILL");
      }, WATCHDOG_MS);
      const code = await new Promise<number | null>((resolveExit, reject) => {
        child.once("error", reject);
        child.once("close", resolveExit);
      });
      clearTimeout(watchdog);
      expect(watchdogFired, `HCN did not exit within ${WATCHDOG_MS} ms`).toBe(false);
      expect(disconnected).toBe(true);
      const calls = readFileSync(nativeLog, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      expect(calls.some((call) => call.signal === "SIGTERM")).toBe(true);
      expect(calls.filter((call) => call.id === 7 && call.result)).toEqual([]);
      expect(code).toBe(1);
    } finally {
      if (poll !== undefined) clearInterval(poll);
      if (fifoRead !== undefined) {
        try {
          closeSync(fifoRead);
        } catch {}
      }
      if (fifoWrite !== undefined) {
        try {
          closeSync(fifoWrite);
        } catch {}
      }
      rmSync(root, { recursive: true, force: true });
    }
  },
  TEST_TIMEOUT_MS,
);

test.each([
  [bun, cli],
  [process.execPath, resolve("dist/cli.js")],
  [bun, resolve("dist/cli.js")],
])(
  "%s %s: public native approvals preserve observations and answer one live request before cleanup",
  async (runtime, entry) => {
    const root = realpathSync(mkdtempSync(join(cliFixtureTmpdir(), "hcn-native-approval-")));
    try {
      const { env, fingerprint, nativeLog } = nativeApprovalFixture(root);
      const child = spawn(
        runtime,
        [
          entry,
          "run",
          "codex",
          "--native-approvals",
          "--json",
          "--resume",
          sessionId,
          "--cwd",
          root,
          "--native-settings-fingerprint",
          fingerprint,
          "--prompt",
          "EXACT_INPUT",
          "--questions",
          "none",
        ],
        { cwd: root, env, stdio: "pipe" },
      );
      const events: Record<string, unknown>[] = [];
      let pending = "";
      let stderr = "";
      let parseError: unknown;
      child.stderr.on("data", (chunk) => {
        stderr += String(chunk);
      });
      child.stdout.on("data", (chunk) => {
        pending += String(chunk);
        while (pending.includes("\n")) {
          const end = pending.indexOf("\n");
          const line = pending.slice(0, end);
          pending = pending.slice(end + 1);
          try {
            const event = JSON.parse(line);
            events.push(event);
            if (event.kind === "approval-request") {
              const choice = event.choices.find((c: { scope: string }) => c.scope === "once");
              child.stdin.write(
                `${JSON.stringify({ v: 1, op: "approval", id: "107feafe-e82b-4df4-91ba-4f1aeb987508", requestId: event.requestId, choiceId: choice?.id })}\n`,
              );
            }
          } catch (cause) {
            parseError = cause;
            child.kill("SIGTERM");
          }
        }
      });
      let watchdogFired = false;
      const watchdog = setTimeout(() => {
        watchdogFired = true;
        child.kill("SIGKILL");
      }, WATCHDOG_MS);
      const code = await new Promise<number | null>((resolveExit, reject) => {
        child.once("error", reject);
        child.once("close", resolveExit);
      });
      clearTimeout(watchdog);
      expect(watchdogFired, `HCN did not exit within ${WATCHDOG_MS} ms`).toBe(false);
      expect(parseError).toBeUndefined();
      expect(code, stderr + JSON.stringify(events)).toBe(0);
      expect(events.filter((e) => e.kind === "approval-request")).toMatchObject([
        { v: 1, sessionId, turnId: "native-turn", category: "command" },
      ]);
      expect(events.some((e) => e.kind === "approval-disposition" && e.status === "sent")).toBe(
        true,
      );
      expect(events.some((e) => e.kind === "message" && e.text === "FIXTURE_DONE")).toBe(true);
      expect(events.filter((e) => e.kind === "tool-result")).toEqual([
        {
          kind: "tool-result",
          name: "shell",
          callId: "command-1",
          isError: false,
          exitCode: 0,
          result: {
            id: "command-1",
            type: "commandExecution",
            command: "echo fixture",
            status: "completed",
            exitCode: 0,
            aggregatedOutput: "NATIVE_OUTPUT",
            opaque: { nested: [42, "kept"] },
          },
        },
        {
          kind: "tool-result",
          name: "file_change",
          callId: "patch-1",
          isError: false,
          result: {
            id: "patch-1",
            type: "fileChange",
            status: "completed",
            changes: [
              { path: join(root, "output.txt"), kind: { type: "add" }, diff: "+fixture\n" },
            ],
            opaque: { kept: true },
          },
        },
      ]);
      expect(events.filter((e) => e.kind === "usage")).toEqual([
        {
          kind: "usage",
          scope: "session",
          inputTokens: 40,
          cacheReadTokens: 20,
          outputTokens: 10,
          totalTokens: 50,
          inputIncludesCache: true,
        },
      ]);
      expect(events.filter((e) => e.kind === "tool").map((e) => e.callId)).toEqual([
        "command-1",
        "patch-1",
      ]);
      expect(events.at(-1)).toMatchObject({ kind: "done", cause: "clean" });
      const calls = readFileSync(nativeLog, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      expect(calls[0]).toEqual({ argv: ["app-server", "--listen", "stdio://"] });
      expect(calls.find((c) => c.method === "thread/resume")?.params).toMatchObject({
        threadId: sessionId,
        sandbox: "read-only",
      });
      expect(calls.filter((c) => c.method === "turn/start")).toHaveLength(1);
      expect(calls.find((c) => c.method === "turn/start")?.params.input).toEqual([
        { type: "text", text: "EXACT_INPUT" },
      ]);
      expect(calls.filter((c) => c.id === 7 && c.result)).toEqual([
        { id: 7, result: { decision: "accept" } },
      ]);
      expect(calls.at(-1)).toEqual({ closed: true });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
  TEST_TIMEOUT_MS,
);

function nativeApprovalFixture(root: string): {
  readonly env: Record<string, string>;
  readonly fingerprint: string;
  readonly nativeLog: string;
} {
  const codexHome = join(root, "codex-home");
  const sessions = join(codexHome, "sessions", "2026", "09", "12");
  const bin = join(root, "bin");
  mkdirSync(sessions, { recursive: true });
  mkdirSync(bin);
  // Synthetic source and native RPC peer. No fixture recording is handwritten.
  const records = [
    {
      type: "session_meta",
      payload: { id: sessionId, cwd: root, model_provider: "saved-provider" },
    },
    {
      type: "turn_context",
      payload: {
        approval_policy: "on-request",
        approvals_reviewer: "user",
        cwd: root,
        model: "saved-model",
        effort: "high",
        sandbox_policy: { type: "read-only" },
        permission_profile: {
          type: "managed",
          network: "restricted",
          file_system: {
            type: "restricted",
            entries: [{ path: { type: "special", value: { kind: "root" } }, access: "read" }],
          },
        },
      },
    },
  ];
  writeFileSync(
    join(sessions, `rollout-fixture-${sessionId}.jsonl`),
    `${records.map((r) => JSON.stringify(r)).join("\n")}\n`,
  );
  const nativeLog = join(root, "native.ndjson");
  writeFileSync(
    join(bin, "codex"),
    `#!${bun}
import {appendFileSync} from "node:fs";
import {createInterface} from "node:readline";
const save = (value) => appendFileSync(${JSON.stringify(nativeLog)}, JSON.stringify(value) + "\\n");
const emit = (value) => process.stdout.write(JSON.stringify(value) + "\\n");
save({argv:process.argv.slice(2)});
setTimeout(()=>process.exit(9),6000).unref();
createInterface({input:process.stdin}).on("line", line => {
const message=JSON.parse(line); save(message);
if(message.method === "initialize") emit({id:message.id,result:{userAgent:"fixture"}});
if(message.method === "thread/resume") emit({id:message.id,result:{
  thread:{id:${JSON.stringify(sessionId)},sessionId:"807feafe-e82b-4df4-91ba-4f1aeb987508"},
  cwd:${JSON.stringify(root)},model:"saved-model",modelProvider:"saved-provider",reasoningEffort:"high",
  approvalPolicy:"on-request",approvalsReviewer:"user",activePermissionProfile:null,
  sandbox:{type:"readOnly",networkAccess:false}
}});
if(message.method === "turn/start") {
  emit({id:message.id,result:{turn:{id:"native-turn",status:"inProgress"}}});
  emit({id:7,method:"item/commandExecution/requestApproval",params:{
    threadId:${JSON.stringify(sessionId)},turnId:"native-turn",itemId:"command-1",startedAtMs:0,
    command:"echo fixture",cwd:${JSON.stringify(root)},reason:"Synthetic permission request",
    availableDecisions:["accept","decline","cancel"]
  }});
}
if(message.id === 7 && message.result) {
  emit({method:"serverRequest/resolved",params:{threadId:${JSON.stringify(sessionId)},requestId:7}});
  const command={id:"command-1",type:"commandExecution",command:"echo fixture",status:"completed",exitCode:0,aggregatedOutput:"NATIVE_OUTPUT",opaque:{nested:[42,"kept"]}};
  emit({method:"item/started",params:{threadId:${JSON.stringify(sessionId)},turnId:"native-turn",item:command}});
  emit({method:"item/completed",params:{threadId:${JSON.stringify(sessionId)},turnId:"native-turn",item:command}});
  const patch={id:"patch-1",type:"fileChange",status:"completed",changes:[{path:${JSON.stringify(join(root, "output.txt"))},kind:{type:"add"},diff:"+fixture\\n"}],opaque:{kept:true}};
  emit({method:"item/started",params:{threadId:${JSON.stringify(sessionId)},turnId:"native-turn",item:{id:patch.id,type:patch.type,status:"inProgress",changes:patch.changes}}});
  emit({method:"item/completed",params:{threadId:${JSON.stringify(sessionId)},turnId:"native-turn",item:patch}});
  emit({method:"thread/tokenUsage/updated",params:{threadId:${JSON.stringify(sessionId)},tokenUsage:{total:{inputTokens:40,cachedInputTokens:20,outputTokens:10,totalTokens:50},last:{inputTokens:5,outputTokens:1}}}});
  emit({method:"item/completed",params:{threadId:${JSON.stringify(sessionId)},turnId:"native-turn",item:{id:"answer",type:"agentMessage",text:"FIXTURE_DONE"}}});
  emit({method:"turn/completed",params:{threadId:${JSON.stringify(sessionId)},turn:{id:"native-turn",status:"completed",error:null}}});
}
}).on("close",()=>{save({closed:true});process.exit(0);});
`,
    { mode: 0o700 },
  );
  const env = {
    CODEX_HOME: codexHome,
    HCN_CONFIG_DIR: join(root, "hcn-config"),
    HOME: root,
    PATH: bin,
  };
  const inspected = spawnSync(
    bun,
    [cli, "inspect", "codex", "--native-settings", "--resume", sessionId, "--cwd", root, "--json"],
    { cwd: root, env, encoding: "utf8", timeout: 2000 },
  );
  expect(inspected.status).toBe(0);
  const fingerprint = JSON.parse(inspected.stdout).fingerprint;
  return { env, fingerprint, nativeLog };
}
