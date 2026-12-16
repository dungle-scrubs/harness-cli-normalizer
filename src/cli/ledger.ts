import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { stateDir } from "./state-dir.js";

/** Durable command ledger (standards-cli: durable start/end records).
 *
 * One JSON line is appended before work begins; the end line is written by
 * the process `exit` handler with the FINAL exit code, so a crash after the
 * command stream finished still records the truthful code (the crash tier
 * marks the record via `markCrashed`). A start with no end is the trace of
 * a hung or SIGKILLed invocation - the one death that fires no event.
 * Appends are diagnostics: a failed append must never fail the command.
 *
 * The ledger lives in hcn's state directory (state-dir.ts).
 *
 * A closed session invocation (`hcn session <harness> --closed`) defers
 * its start line (issue #581): the closed launch refuses while hcn's state
 * directory overlaps the dedicated home, and a start line written before
 * that check would put `commands.jsonl` inside the home the refusal is
 * about to name. `run()` defers the start line for such an invocation
 * (`deferCommandRecord`); `session` writes it once the closed checks
 * (dedicated home, overlaps, host configuration) pass
 * (`beginDeferredCommandRecord`). A closed invocation that stops before
 * that point, a parse refusal included, writes no ledger line at all.
 * Programmatic dispatch defers nothing, so it stays ledger-free. */

export const commandLedgerPath = (): string => join(stateDir(), "commands.jsonl");

interface Pending {
  readonly command: string;
}

let pending: Pending | null = null;
let deferred: Pending | null = null;
let crashed: { message: string } | null = null;
let exitHandlerInstalled = false;

const append = (entry: Record<string, unknown>): void => {
  try {
    const path = commandLedgerPath();
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, `${JSON.stringify(entry)}\n`);
  } catch {
    // The ledger is diagnostics; a failed append must not fail the command.
  }
};

/** The exit handler: the only end-record writer in production. Fires on
 * natural exit, on `process.exit` (including the crash tier's exit 4), and
 * on signal-induced exits - never on SIGKILL, which is exactly the
 * start-without-end trace. */
export const recordExit = (code: number): void => {
  // The invocation is over: a start still deferred never gets written.
  deferred = null;
  if (pending === null) return;
  append({
    at: new Date().toISOString(),
    command: pending.command,
    event: "end",
    exit: code,
    ok: code === 0,
    ...(crashed !== null ? { crashed: true, message: crashed.message } : {}),
  });
  pending = null;
};

const installExitHandlerOnce = (): void => {
  if (exitHandlerInstalled) return;
  exitHandlerInstalled = true;
  process.on("exit", (code) => {
    recordExit(typeof code === "number" ? code : 0);
  });
};

/** Append the start line before work. `command` is the subcommand name, or
 * "hcn" for a bare invocation. Also installs the exit handler that will
 * write this invocation's end line. */
export const beginCommandRecord = (command: string | undefined): void => {
  pending = { command: command && command !== "" ? command : "hcn" };
  crashed = null;
  append({
    at: new Date().toISOString(),
    command: pending.command,
    event: "start",
    pid: process.pid,
  });
  installExitHandlerOnce();
};

/** Hold this invocation's start line until `beginDeferredCommandRecord`;
 * until then the exit handler writes nothing. */
export const deferCommandRecord = (command: string): void => {
  deferred = { command };
};

/** Write the start line `deferCommandRecord` held, if any. */
export const beginDeferredCommandRecord = (): void => {
  if (deferred === null) return;
  const { command } = deferred;
  deferred = null;
  beginCommandRecord(command);
};

/** The crash tier marks the pending record before the process exits; the
 * exit handler turns it into a `crashed: true` end line. */
export const markCrashed = (message: string): void => {
  if (pending === null) return;
  crashed = { message };
};
