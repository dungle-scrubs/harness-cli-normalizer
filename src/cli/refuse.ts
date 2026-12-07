import type { FailureSummary } from "../execution/failure.js";
import { failureFromRejected } from "../execution/failure.js";
import type { ArgvRefusalError, ConfigScope, RefusalIssue } from "../interpretation/refusal.js";
import type { ConfigError } from "./config.js";
import { markJsonCrashStream } from "./crash.js";
import { EXIT_REFUSAL } from "./exit-codes.js";
import type { RunEvent, SessionClosedEvent } from "./protocol.js";
import { writeEventNdjson } from "./render.js";

export interface Refusal {
  readonly nativeApproval?: FailureSummary["nativeApproval"];
  readonly message: string;
  readonly issue: RefusalIssue;
  readonly option?: ArgvRefusalError["option"];
  readonly facet?: ArgvRefusalError["facet"];
  readonly supported?: readonly string[];
  readonly supportedBy?: ArgvRefusalError["supportedBy"];
  readonly hint?: string;
  readonly trailer?: readonly string[];
  /** Set by configRefusal only: see FailureSummary.configKey. */
  readonly configKey?: string | null;
  readonly configScope?: ConfigScope | null;
}

export const refusalOf = (err: ArgvRefusalError): Refusal => ({
  message: err.message,
  issue: err.issue,
  option: err.option,
  facet: err.facet,
  supported: err.supported,
  supportedBy: err.supportedBy,
  hint: err.hint,
});

/** The one refusal a config file hcn will not load becomes, on every
 * command: issue `config-invalid`, naming the key and the file's scope as
 * fields. The message keeps the long-standing `config error:` prose, which
 * names keys and never values. */
export const configRefusal = (err: ConfigError): Refusal => ({
  issue: "config-invalid",
  message: `config error: ${err.message}`,
  configKey: err.key,
  configScope: err.scope,
});

/** Write the terminal pair a --json stream is owed when it ends before the
 * runner produced one: the failure, then the stream's terminal event. A
 * one-shot turn ends with the escalation-less terminal `done`; a session
 * ends with `closed`. Shared so both surfaces stay identical apart from
 * that kind. */
export const writeFailurePair = (
  summary: FailureSummary,
  terminal: "done" | "closed" = "done",
): void => {
  writeEventNdjson({ kind: "failure", ...summary });
  const terminalEvent: Extract<RunEvent, { kind: "done" }> | SessionClosedEvent =
    terminal === "done"
      ? { kind: "done", exitCode: null, cause: "failed", failure: summary }
      : { kind: "closed", exitCode: null, cause: "failed", failure: summary };
  writeEventNdjson(terminalEvent);
};

export const refuse = (r: Refusal, json: boolean, terminal: "done" | "closed" = "done"): void => {
  // A refused --json stream is still a --json stream: if the process dies
  // after this refusal, the crash tier owes the same channel a pair.
  markJsonCrashStream(json);
  process.stderr.write(`${r.message}\n`);
  if (r.hint) process.stderr.write(`hint: ${r.hint}\n`);
  if (r.supportedBy?.length) {
    process.stderr.write(
      `supported on: ${r.supportedBy.map((e) => `${e.harness} (${e.spelling})`).join(", ")}\n`,
    );
  }
  if (r.supported?.length) process.stderr.write(`supported: ${r.supported.join(", ")}\n`);
  for (const line of r.trailer ?? []) process.stderr.write(`${line}\n`);
  if (json) {
    writeFailurePair(
      {
        ...failureFromRejected({
          issue: r.issue,
          option: r.option,
          facet: r.facet,
          supported: r.supported,
          supportedBy: r.supportedBy,
          hint: r.hint,
          detail: r.message,
          configKey: r.configKey,
          configScope: r.configScope,
        }),
        ...(r.nativeApproval ? { nativeApproval: r.nativeApproval } : {}),
      },
      terminal,
    );
  }
  process.exitCode = EXIT_REFUSAL;
};
