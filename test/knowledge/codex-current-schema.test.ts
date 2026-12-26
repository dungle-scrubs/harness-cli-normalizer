import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import {
  encodeIdentityProbe,
  encodeSessionInput,
  resolveSessionInput,
} from "../../src/interpretation/session-input.js";
import { codexCli } from "../../src/knowledge/codex.js";

const schema = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../fixtures/codex-0.180.0/${name}.schema.snapshot.json`, import.meta.url),
      "utf8",
    ),
  );

const hasNativeTopLevelKeys = (name: string, params: Record<string, unknown>) => {
  const native = schema(name);
  for (const required of native.required ?? []) expect(params).toHaveProperty(required);
  for (const key of Object.keys(params)) expect(native.properties).toHaveProperty(key);
};

test("HCN fresh, resume, start and steer payloads match native schema top-level keys", () => {
  const fresh = (encodeIdentityProbe(codexCli) ?? "")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(fresh[0].method).toBe("initialize");
  expect(fresh[1].method).toBe("thread/start");
  hasNativeTopLevelKeys("ThreadStartParams", fresh[1].params);
  // The 0.172.0 schema delta kept its shape: ThreadStartParams alone has
  // the optional daybreakProgramPropagationEnrolled field, which 0.180.0
  // still declares but describes as ignored. The 0.180.0 delta from 0.174.0
  // adds only optional fields hcn does not send: isolatedDynamicTools and
  // useSearchMcp on ThreadStartParams, useSearchMcp on ThreadResumeParams;
  // TurnStartParams changes the environments and responsesapiClientMetadata
  // descriptions, and TurnSteerParams is byte-identical.
  expect(schema("ThreadStartParams").properties).toHaveProperty(
    "daybreakProgramPropagationEnrolled",
  );
  expect(schema("ThreadStartParams").properties).toHaveProperty("useSearchMcp");
  expect(schema("ThreadResumeParams").properties).toHaveProperty("useSearchMcp");
  const resume = (
    encodeIdentityProbe(codexCli, { isResume: true, sessionId: "synthetic-thread" }) ?? ""
  )
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))[1];
  expect(resume.method).toBe("thread/resume");
  hasNativeTopLevelKeys("ThreadResumeParams", resume.params);
  for (const busy of [false, true]) {
    const send = JSON.parse(
      encodeSessionInput(resolveSessionInput(codexCli), "marker", {
        busy,
        id: "send",
        sessionId: "synthetic-thread",
        activeTurnId: "synthetic-turn",
      }),
    );
    expect(send.method).toBe(busy ? "turn/steer" : "turn/start");
    hasNativeTopLevelKeys(busy ? "TurnSteerParams" : "TurnStartParams", send.params);
    expect(send.params.input).toEqual([{ type: "text", text: "marker" }]);
    if (busy) expect(send.params.expectedTurnId).toBe("synthetic-turn");
  }
});
