/**
 * readFlagsLeniently answers "did hcn's own options carry this flag" on a
 * refusal path, where the strict parse failed or never ran. It must agree
 * with parseCommonFlags on every token the strict parse would accept, and
 * never throw.
 */
import { expect, test } from "vitest";
import { parseCommonFlags, readFlagsLeniently } from "../../src/cli/args.js";

const TABLE = { nativeSettings: true, nativeApprovals: true } as const;

test.each([
  // A prompt is the prompt, never a flag.
  [["--prompt", "--json"], { prompt: "--json" }],
  [["--prompt=--json"], { prompt: "--json" }],
  [["--prompt", "--native-approvals", "--bogus"], { prompt: "--native-approvals", bogus: true }],
  // A string option takes the next token as its value.
  [["--model", "--native-settings"], { model: "--native-settings" }],
  // A value on a boolean flag is that string, never `true`.
  [["--json=false"], { json: "false" }],
  [["--native-settings=true"], { "native-settings": "true" }],
  // Tokens after `--` belong to the harness.
  [["--bogus", "--", "--json", "--native-approvals"], { bogus: true }],
  // Flags beside an unknown option or a conflict still read as given.
  [["--argv", "--bogus", "--json"], { argv: true, bogus: true, json: true }],
  [["--memory", "--no-memory", "--json"], { memory: true, "no-memory": true, json: true }],
] as const)("%j reads as %j", (argv, values) => {
  expect({ ...readFlagsLeniently(argv, TABLE) }).toEqual(values);
});

test("agrees with the strict parse when the strict parse succeeds", () => {
  const argv = ["--argv", "--json", "--prompt", "--native-approvals", "--native-approvals"];
  expect({ ...readFlagsLeniently(argv, TABLE) }).toEqual({
    ...parseCommonFlags([...argv], TABLE).values,
  });
});
