/**
 * The closed launch's catalog source (`codex debug models --bundled`): run
 * the harness's own command through the injected runner deps, under the
 * closed environment and working directory, bounded in time and size, and
 * hand back what it printed. Termination follows the shared SIGTERM then
 * SIGKILL policy, so a child that ignores the first signal cannot hold the
 * launch. The CLI owns the refusal; interpretation closes the catalog.
 */
import type { HarnessDescriptor } from "../knowledge/descriptor.js";
import type { RunnerDeps, TimerHandle } from "./deps.js";
import { redactBounded } from "./failure.js";
import { KILL_GRACE_MS, superviseTermination } from "./supervisor.js";

export type CatalogCapture =
  | { readonly ok: true; readonly printed: string }
  | {
      readonly ok: false;
      readonly reason: "spawn-failed" | "exit" | "timeout" | "too-large" | "read-failed";
      readonly detail: string;
    };

const CATALOG_TIMEOUT_MS = 30_000;
const CATALOG_MAX_BYTES = 64 * 1024 * 1024;

export const captureClosedCatalog = async (
  h: HarnessDescriptor,
  source: readonly string[],
  opts: {
    readonly cwd: string;
    readonly env: Readonly<Record<string, string>>;
    /** Injectable for tests; production uses the 30 s and 64 MiB bounds. */
    readonly timeoutMs?: number;
    readonly maxBytes?: number;
  },
  deps: Pick<RunnerDeps, "spawn" | "clock" | "signal">,
): Promise<CatalogCapture> => {
  const shape = [h.bin, ...source].join(" ");
  const maxBytes = opts.maxBytes ?? CATALOG_MAX_BYTES;
  const child = deps.spawn([h.bin, ...source], {
    stdin: "close",
    output: "pipe",
    cwd: opts.cwd,
    env: opts.env,
  });
  const termination = superviseTermination(deps.clock, (sig) => deps.signal(child, sig));
  let stopped: "timeout" | "too-large" | undefined;
  const stop = (why: "timeout" | "too-large"): void => {
    stopped ??= why;
    termination.escalate();
  };
  const timer = deps.clock.setTimeout(() => stop("timeout"), opts.timeoutMs ?? CATALOG_TIMEOUT_MS);
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let printed = "";
  let bytes = 0;
  let errorHead = "";
  let readError: string | undefined;
  const drainOut = (async () => {
    try {
      for await (const chunk of child.stdout) {
        if (stopped !== undefined) continue;
        const text = typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
        bytes += typeof chunk === "string" ? encoder.encode(chunk).byteLength : chunk.byteLength;
        if (bytes > maxBytes) stop("too-large");
        else printed += text;
      }
      printed += decoder.decode();
    } catch (error) {
      readError = String(error);
    }
  })();
  const drainErr = (async () => {
    try {
      for await (const chunk of child.stderr) {
        if (errorHead.length < 200) errorHead += String(chunk);
      }
    } catch {
      // stderr only feeds the exit detail; stdout decides the capture.
    }
  })();
  const exited = await child.exited;
  deps.clock.clearTimeout(timer);
  termination.settle();
  // Exit can precede the final bytes reaching the read buffer: drain
  // naturally first, and give pipes a grandchild holds open a bounded wait.
  let drainTimer: TimerHandle | undefined;
  const drained = await Promise.race([
    Promise.all([drainOut, drainErr]).then(() => true),
    new Promise<boolean>((done) => {
      drainTimer = deps.clock.setTimeout(() => done(false), KILL_GRACE_MS);
    }),
  ]);
  if (drainTimer !== undefined) deps.clock.clearTimeout(drainTimer);
  child.disposeOutput();
  await Promise.all([drainOut, drainErr]);
  const startupError = child.startupError?.() ?? null;
  if (startupError !== null) {
    return {
      ok: false,
      reason: "spawn-failed",
      detail: `\`${shape}\` did not run: ${startupError}`,
    };
  }
  if (stopped === "timeout") {
    return { ok: false, reason: "timeout", detail: `\`${shape}\` did not finish in time` };
  }
  if (stopped === "too-large") {
    return {
      ok: false,
      reason: "too-large",
      detail: `\`${shape}\` printed over ${maxBytes} bytes`,
    };
  }
  if (exited !== 0) {
    const head = redactBounded(errorHead, 200).trim();
    return {
      ok: false,
      reason: "exit",
      detail: `\`${shape}\` exited ${String(exited)}${head === "" ? "" : `: ${head}`}`,
    };
  }
  if (readError !== undefined) {
    return { ok: false, reason: "read-failed", detail: `\`${shape}\` output: ${readError}` };
  }
  if (!drained) {
    return {
      ok: false,
      reason: "read-failed",
      detail: `\`${shape}\` exited, but its output stayed open`,
    };
  }
  return { ok: true, printed };
};
