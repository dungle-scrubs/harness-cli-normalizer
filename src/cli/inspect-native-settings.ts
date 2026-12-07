import { nodeNativeSettingsInspector } from "../execution/node-deps.js";
import type { HarnessName } from "../knowledge/descriptor.js";
import type { NativeSettingsResult } from "../knowledge/native-settings.js";
import { type parseCommonFlags, resumeIdOf } from "./args.js";

/** Answer a native settings request: one result object on stdout, with
 * or without --json, exit 0 only when available. This mode has no refusal:
 * an invalid request is `unavailable` with reason `invalid-request`. */
const writeResult = (result: NativeSettingsResult): void => {
  process.stdout.write(`${JSON.stringify(result)}\n`);
  process.exitCode = result.status === "available" ? 0 : 2;
};

const invalidRequest = (harness: HarnessName): NativeSettingsResult => ({
  harness,
  reason: "invalid-request",
  status: "unavailable",
  v: 1,
});

/** A native settings request whose options did not parse. */
export const writeNativeSettingsInvalidRequest = (harness: HarnessName): void => {
  writeResult(invalidRequest(harness));
};

export function inspectNativeSettingsCommand(
  harness: HarnessName,
  parsed: ReturnType<typeof parseCommonFlags>,
  hasSeparator: boolean,
): void {
  let result: NativeSettingsResult;
  try {
    const { values, positionals } = parsed;
    const allowed = new Set(["cwd", "json", "native-settings", "resume", "session-id"]);
    const sessionId = resumeIdOf(values);
    result =
      !hasSeparator &&
      positionals.length === 0 &&
      Object.keys(values).every((key) => allowed.has(key)) &&
      typeof values.cwd === "string" &&
      sessionId
        ? nodeNativeSettingsInspector({ cwd: values.cwd, harness, sessionId })
        : invalidRequest(harness);
  } catch {
    result = invalidRequest(harness);
  }
  writeResult(result);
}
