import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { runCliFixture, runtimes } from "./session-fixture.js";

const id = "01a02409-89f6-73fc-9781-78aac1bcfa60";
const peer = `#!${process.execPath}
const fs=require("node:fs");
require("node:readline").createInterface({input:process.stdin}).on("line",line=>{
 const req=JSON.parse(line);
 if(req.method==="session/resume")fs.writeFileSync(process.env.HCN_TEST_ARGV_CAPTURE,JSON.stringify([req.method,req.params.sessionId,process.env.GROK_MEMORY==="0"]));
 console.log(JSON.stringify({jsonrpc:"2.0",id:req.id,result:req.method==="initialize"?{protocolVersion:1}:{configOptions:[]}}));
});
`;
for (const runtime of runtimes) {
  test(`${runtime}: an interrupt before ACP opens has no requested phase`, () => {
    const result = runCliFixture(runtime, ["session", "grok", "--json"], {
      binaries: [],
      setup: (root) =>
        writeFileSync(
          join(root, "bin", "grok"),
          `#!${process.execPath}\nprocess.stdin.resume();\n`,
          { mode: 0o755 },
        ),
      input: '{"op":"send","id":"a","text":"fixture"}\n{"op":"interrupt","id":"stop"}\n',
    });
    expect(result.events.filter((e) => e.kind === "interruption")).toEqual([
      { kind: "interruption", id: "stop", state: "rejected", reason: "unsupported" },
    ]);
    expect(result.events).toContainEqual({
      kind: "disposition",
      id: "a",
      disposition: "rejected",
      reason: "interrupted",
    });
  });

  test(`${runtime}: hcn forwards the resume id without requiring a local directory`, () => {
    const result = runCliFixture(runtime, ["session", "grok", "--json", "--resume", id], {
      binaries: [],
      setup: (root) => writeFileSync(join(root, "bin", "grok"), peer, { mode: 0o755 }),
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.argv).toEqual(["session/resume", id, true]);
    expect(result.events[0]).toMatchObject({ kind: "session", origin: "resumed" });
  });
}
