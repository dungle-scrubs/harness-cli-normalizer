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
export type Request = { harness: Harness; args: string[] };
export type Reply = { status: number; lines: unknown[]; error?: string };

// Drive the source dispatcher so the gap check can change the code under test.
// Capture one invocation at a time and restore the worker even on a parser error.
export async function preview({ harness, args }: Request): Promise<Reply> {
  const { stdout, stderr, exitCode } = process;
  const out = stdout.write;
  const err = stderr.write;
  let text = "";
  try {
    process.exitCode = 0;
    stdout.write = (chunk: string | Uint8Array) => {
      text += String(chunk);
      return true;
    };
    stderr.write = () => true;
    await dispatch(["inspect", harness, "--argv", "--json", ...args]);
    const lines =
      text.trimEnd() === ""
        ? []
        : text
            .trimEnd()
            .split("\n")
            .map((line) => JSON.parse(line));
    return { status: Number(process.exitCode), lines };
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
