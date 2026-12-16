import type { Observation } from "@tanstack/oracles";
import { dispatch } from "../../src/cli/index.js";

export const harnesses = [
  "claude",
  "codex",
  "pi",
  "cursor",
  "antigravity",
  "muse",
  "opencode",
] as const;
type Harness = (typeof harnesses)[number];
// The inspection the request asks for: the argv preview unless it names
// another (a closed preview's refusals cover --capabilities and --runtime).
export type Request = {
  harness: Harness;
  args: string[];
  view?: "--argv" | "--capabilities" | "--runtime";
};
export type Reply = { status: number; lines: unknown[]; error?: string; stderr?: string };

// Drive the source dispatcher so the gap check can change the code under test.
// Capture one invocation at a time and restore the worker even on a parser error.
// Stderr carries the preview's `env:` diagnostic; it is kept only on request,
// so the laws that compare whole replies see the same shape as before.
export async function preview(
  { harness, args, view = "--argv" }: Request,
  capture: { readonly stderr?: boolean } = {},
): Promise<Reply> {
  const { stdout, stderr, exitCode } = process;
  const out = stdout.write;
  const err = stderr.write;
  let text = "";
  let diagnostics = "";
  try {
    process.exitCode = 0;
    stdout.write = (chunk: string | Uint8Array) => {
      text += String(chunk);
      return true;
    };
    stderr.write = (chunk: string | Uint8Array) => {
      diagnostics += String(chunk);
      return true;
    };
    await dispatch(["inspect", harness, view, "--json", ...args]);
    const lines =
      text.trimEnd() === ""
        ? []
        : text
            .trimEnd()
            .split("\n")
            .map((line) => JSON.parse(line));
    return {
      status: Number(process.exitCode),
      lines,
      ...(capture.stderr === true ? { stderr: diagnostics } : {}),
    };
  } catch (error) {
    return { status: Number(process.exitCode), lines: [], error: String(error) };
  } finally {
    stdout.write = out;
    stderr.write = err;
    process.exitCode = exitCode;
  }
}

export async function drive(request: Request, observe: (point: string, value: unknown) => void) {
  observe("exit", await preview(request));
}

export function reply(trace: readonly Observation[]): Reply {
  return trace[0]?.value as Reply;
}

export function argvOf(result: Reply): string[] | undefined {
  const [argv] = result.lines;
  return result.status === 0 &&
    !result.error &&
    result.lines.length === 1 &&
    Array.isArray(argv) &&
    argv.length > 0 &&
    argv.every((s) => typeof s === "string")
    ? argv
    : undefined;
}
