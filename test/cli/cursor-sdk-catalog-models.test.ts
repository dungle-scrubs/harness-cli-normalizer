/**
 * Built-CLI selection of the SDK-only cursor ids from the 1.7.0 catalog
 * capture, through the real worker and the scripted fake SDK: the worker
 * receives the entry's own id with the effort pinned on the entry's own
 * parameter, on a run and on a session; an effort the entry lacks
 * refuses exit 2 before the worker starts; `--access read` keeps the read
 * toolset whatever the model.
 */
import { describe, expect, test } from "vitest";
import { sdkCatalog } from "../knowledge/cursor-sdk-roster.js";
import { command, ndjsonOf, runCliWithFakeSdk, sendOf } from "./cursor-sdk-fixture.js";

const agentId = "agent-0b9b7a2e-3f14-4c55-9d1e-6f0a8c2b7d41";
const catalog = sdkCatalog();
const runArgs = ["run", "cursor", "--json", "--questions", "none"];
const sessionArgs = ["session", "cursor", "--json", "--questions", "ask"];

type Create = { phase?: string; options?: Record<string, unknown> };
type Selection = { id: string; params?: { id: string; value: string }[] };

const finished = () => [
  sendOf({
    status: "finished",
    events: [{ step: { type: "assistantMessage", message: { text: "OK" } } }],
  }),
];

const modelOf = (calls: readonly unknown[]): Selection => {
  const create = calls[0] as Create;
  expect(create.phase).toBe("create");
  return create.options?.model as Selection;
};

describe("SDK-only cursor ids through the built CLI", () => {
  test("a run pins each requested effort on the entry's own parameter", async () => {
    const cases = [
      ["claude-haiku-5-5", "max", { id: "reasoning_effort", value: "max" }],
      ["claude-opus-4-6", "low", { id: "effort", value: "low" }],
      ["gpt-6-sol", "none", { id: "reasoning", value: "none" }],
      ["glm-5p3-flash", "high", { id: "reasoning", value: "high" }],
      ["gemini-helium", "minimal", { id: "reasoning_effort", value: "minimal" }],
      ["grok-4.5", "medium", { id: "effort", value: "medium" }],
      ["grok-4.6", "xhigh", { id: "effort", value: "xhigh" }],
      ["claude-opus-5-6", "xhigh", { id: "reasoning_effort", value: "xhigh" }],
      ["gpt-6.3-astra", "max", { id: "reasoning", value: "max" }],
      ["muse-ember-1.1", "minimal", { id: "reasoning_effort", value: "minimal" }],
    ] as const;
    for (const [model, effort, param] of cases) {
      const run = await runCliWithFakeSdk({
        script: { agentId, catalog, sends: finished() },
        args: [...runArgs, "--model", model, "--effort", effort, "--prompt", "fixture"],
      });
      try {
        expect(run.status, `${model} ${effort}: ${run.stderr}`).toBe(0);
        const selection = modelOf(run.calls);
        expect(selection.id, model).toBe(model);
        expect(selection.params, model).toContainEqual(param);
        expect(ndjsonOf(run.stdout).at(-1)).toMatchObject({ kind: "done", cause: "clean" });
      } finally {
        run.cleanup();
      }
    }
  });

  test("a bare id without an effort parameter runs as itself", async () => {
    const run = await runCliWithFakeSdk({
      script: { agentId, catalog, sends: finished() },
      args: [...runArgs, "--model", "claude-haiku-4-5", "--prompt", "fixture"],
    });
    try {
      expect(run.status, run.stderr).toBe(0);
      expect(modelOf(run.calls)).toEqual({ id: "claude-haiku-4-5" });
    } finally {
      run.cleanup();
    }
  });

  test("a session opened on an SDK-only id pins its effort on the open line", async () => {
    const run = await runCliWithFakeSdk({
      script: { agentId, catalog, sends: finished() },
      args: [...sessionArgs, "--model", "claude-sonnet-4-6", "--effort", "max"],
      input: [
        { text: command({ op: "send", id: "one", text: "hello" }) },
        { text: command({ op: "close" }), waitFor: "ok" },
      ],
    });
    try {
      expect(run.status, run.stderr).toBe(0);
      const selection = modelOf(run.calls);
      expect(selection.id).toBe("claude-sonnet-4-6");
      expect(selection.params).toContainEqual({ id: "effort", value: "max" });
    } finally {
      run.cleanup();
    }
  });

  test("an effort the entry lacks refuses exit 2 on run and session, before the worker starts", async () => {
    for (const [model, effort] of [
      ["claude-opus-4-6", "xhigh"],
      ["claude-haiku-4-5", "low"],
      ["grok-4.5", "xhigh"],
      ["claude-sonnet-5-6", "none"],
      ["aws-bedrock-ergo-1-0", "high"],
    ] as const) {
      for (const args of [
        [...runArgs, "--model", model, "--effort", effort, "--prompt", "fixture"],
        [...sessionArgs, "--model", model, "--effort", effort],
      ]) {
        const run = await runCliWithFakeSdk({
          script: { agentId, catalog },
          args,
          input: [{ text: command({ op: "close" }) }],
        });
        try {
          expect(run.status, `${args[0]} ${model} ${effort}: ${run.stderr}`).toBe(2);
          expect(run.stderr).toContain("unknown effort for cursor");
          expect(run.calls).toHaveLength(0);
        } finally {
          run.cleanup();
        }
      }
    }
  });

  test("--access read keeps the read toolset on an SDK-only id", async () => {
    const run = await runCliWithFakeSdk({
      script: { agentId, catalog, sends: finished() },
      args: [
        ...runArgs,
        "--access",
        "read",
        "--model",
        "gpt-6.2-astra",
        "--effort",
        "high",
        "--prompt",
        "fixture",
      ],
    });
    try {
      expect(run.status, run.stderr).toBe(0);
      const options = (run.calls[0] as Create).options;
      expect(options?.tools).toEqual(["read", "grep", "glob", "ls", "webFetch", "webSearch"]);
      expect(options?.disallowedTools).toEqual(["task", "mcp"]);
      expect(modelOf(run.calls).params).toContainEqual({ id: "reasoning", value: "high" });
    } finally {
      run.cleanup();
    }
  });
});
