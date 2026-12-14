/**
 * Arrays of blocks, nested deltas and payload-discriminated records do not fit
 * the flat descriptor match/field spec used by identity decoding.
 */
import { claudeCode } from "../knowledge/claude-code.js";
import type {
  CompactionState,
  CompactionTrigger,
  HarnessName,
  LimitCode,
} from "../knowledge/descriptor.js";
import {
  type CursorSdkReaderState,
  cursorSdkContentEvents,
  freshCursorSdkReaderState,
} from "./cursor-sdk.js";
import { cursorDenialEvent, cursorToolOutcome, outcomeExit } from "./cursor-tool-outcome.js";
import { acpStopReasonIsError } from "./session-input.js";
import { asRecord, readPath as at } from "./shape.js";
import { type UsageEvent, usageEventsOf } from "./usage.js";

export interface ToolEvent {
  readonly kind: "tool";
  readonly name: string;
  readonly input?: unknown;
  readonly callId?: string;
  /** Claude subagent lines: the Agent tool call whose subagent produced
   * this event (the native `parent_tool_use_id`). Present only on lines
   * that carry one; a main-loop event omits it. */
  readonly parentCallId?: string;
}

export interface ToolResultEvent {
  readonly kind: "tool-result";
  readonly name?: string;
  readonly callId?: string;
  readonly result?: unknown;
  readonly isError?: boolean;
  /** A shell tool's exit status, present only when the harness stated it
   * for this call (ADR 0015). Absent means unknown, never zero: every
   * Claude success, a command whose status the harness did not state, a
   * background start, a timeout moved to the background and a denial all
   * leave it absent. */
  readonly exitCode?: number;
  /** Claude subagent lines, as on `tool`. */
  readonly parentCallId?: string;
}

/** Live output from a running tool call, in native stream order. Lossless:
 * a completed tool result may truncate output. `callId` matches the call's
 * tool/result records; `stream` is present only when the harness reports it. */
export interface ToolOutputEvent {
  readonly kind: "tool-output";
  readonly callId: string;
  readonly stream?: "stdout" | "stderr";
  readonly text: string;
}

/** Background jobs (claude `task_*` system records, 2026-11-09 evidence).
 * Closed unions a consumer branches on, like CompactionState: only a
 * shell and an agent exist, and only four states, because those are the
 * shapes the native records settle into. */
export type BackgroundJob = "shell" | "agent";
export type BackgroundState = "running" | "completed" | "failed" | "stopped";

/** A job whose terminal notification has not arrived. Later records
 * for the same id read its job when their own line carries no
 * task_type. */
interface KnownJob {
  readonly id: string;
  readonly job: BackgroundJob;
}

/** One observation of a job the harness itself reported, including
 * inline Agent calls. Every field is the
 * harness's own report; hcn derives none. Lossless and ordered: it is
 * not droppable, and when no published turn owns it, it is emitted as a
 * bare session sequence item that opens no turn. */
export interface BackgroundEvent {
  readonly kind: "background";
  /** The harness's own job id (claude `task_id`). */
  readonly id: string;
  readonly job: BackgroundJob;
  readonly state: BackgroundState;
  /** Claude's `is_backgrounded`: false = an inline (foreground) Agent,
   * true = a background job. Present only when the event's own native
   * record carried the boolean (claude puts it on `task_started` today);
   * later records for the job carry none, and hcn derives nothing. */
  readonly backgrounded?: boolean;
  readonly description?: string;
  /** The tool call that started the job (claude `tool_use_id`). */
  readonly callId?: string;
  /** The subagent type, on an agent job (claude `subagent_type`). */
  readonly agent?: string;
  /** The harness's own progress text ("Running ..."). */
  readonly detail?: string;
  readonly toolUses?: number;
  readonly totalTokens?: number;
  readonly durationMs?: number;
  /** Where the job's output is being written (claude `output_file`). */
  readonly outputFile?: string;
  readonly summary?: string;
}

export interface ToolDenial {
  readonly tool: string;
  readonly reason: string;
  readonly callId?: string;
  /** JSON input preview, limited to 512 characters; it may be truncated. */
  readonly inputSummary?: string;
}

const inputSummaryOf = (input: unknown): { readonly inputSummary?: string } => {
  try {
    const text = JSON.stringify(input);
    return text === undefined ? {} : { inputSummary: text.slice(0, 512) };
  } catch {
    return {};
  }
};

const callIdOf = (id: unknown): { readonly callId?: string } =>
  typeof id === "string" ? { callId: id } : {};

export type ContentEvent =
  | ToolEvent
  | ToolResultEvent
  | ToolOutputEvent
  | UsageEvent
  | BackgroundEvent
  | { readonly kind: "token"; readonly text: string }
  | {
      readonly kind: "message";
      readonly role: string;
      readonly text: string;
      readonly parentCallId?: string;
    }
  | { readonly kind: "progress"; readonly label: string }
  /** An advisory observation the harness itself reported mid-run: no
   * failure has been established (issue #521, the cursor SDK's committed
   * transport retry). Passes through `decode.ts` unchanged, so this
   * shape matches the HarnessEvent arm. */
  | { readonly kind: "warning"; readonly message: string }
  /** ADR 0009: the harness compacted its own context. Passes through
   * `decode.ts` unchanged, so this shape matches the HarnessEvent arm. */
  | {
      readonly kind: "compaction";
      readonly state: CompactionState;
      readonly trigger?: CompactionTrigger;
      readonly tokensBefore?: number;
      readonly tokensAfter?: number;
      readonly durationMs?: number;
      readonly detail?: string;
    }
  /** `terminal: true` marks an error that ended the turn (a failed result
   * record); the runner turns it into a task failure. Other errors are
   * informational and the turn goes on. `provisional: true` qualifies a
   * terminal error: the harness may still supersede it with a successful
   * assistant message in the same run (pi retries a stopReason-error
   * attempt in-process), so the decoder holds the verdict and settles it
   * at stream/turn end (see `settleProvisionalError`). */
  | {
      readonly kind: "error";
      readonly message: string;
      readonly terminal?: boolean;
      readonly provisional?: boolean;
      /** A refused tool call or rejected question:
       * the native tool name and the harness's reason, which may be
       * empty. Machine consumers branch on presence, never on prose. */
      readonly denial?: ToolDenial;
    }
  | { readonly kind: "budget"; readonly detail: string }
  /** A structured limit record on the stream (claude's rate_limit_event);
   * the runner turns it into a limit-class failure. `resetsAt` is epoch
   * milliseconds when the harness reported one. */
  | {
      readonly kind: "limit";
      readonly code: LimitCode;
      readonly detail: string;
      readonly resetsAt?: number;
    };

/** Text of an array of `{type:"text", text}` content blocks. */
const textOfBlocks = (content: unknown): string =>
  Array.isArray(content)
    ? content
        .map((b) => asRecord(b))
        .filter((b): b is Record<string, unknown> => b !== null && b.type === "text")
        .map((b) => (typeof b.text === "string" ? b.text : ""))
        .join("")
    : "";

const numberOr = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

/** claude reports `auto` and `manual`; anything else is left unset rather
 * than guessed, because a wrong trigger is worse than a missing one. */
const claudeTrigger = (value: unknown): CompactionTrigger | undefined =>
  value === "auto" || value === "manual" ? value : undefined;

/** ADR 0009. claude emits up to four records around one compaction, and this
 * decoder reads one record at a time with no state between them, so exactly
 * one record produces the end event. The boundary is that record, because it
 * is the only one carrying numbers. Returning `null` means "not a compaction
 * record", which falls through to the generic progress arm. */
const claudeCompaction = (r: Record<string, unknown>): ContentEvent[] | null => {
  if (r.subtype === "compact_boundary") {
    const meta = asRecord(r.compact_metadata) ?? {};
    const trigger = claudeTrigger(meta.trigger);
    return [
      {
        kind: "compaction",
        state: "compacted",
        ...(trigger !== undefined ? { trigger } : {}),
        // The live stream is snake_case; the saved transcript is camelCase
        // for the same data, and transcript/claude.ts reads that one.
        ...(numberOr(meta.pre_tokens) !== undefined
          ? { tokensBefore: numberOr(meta.pre_tokens) }
          : {}),
        ...(numberOr(meta.post_tokens) !== undefined
          ? { tokensAfter: numberOr(meta.post_tokens) }
          : {}),
        ...(numberOr(meta.duration_ms) !== undefined
          ? { durationMs: numberOr(meta.duration_ms) }
          : {}),
      },
    ];
  }
  if (r.subtype !== "status") return null;
  if (r.status === "compacting") return [{ kind: "compaction", state: "started" }];
  if (r.compact_result === "failed") {
    const detail = typeof r.compact_error === "string" ? r.compact_error : "";
    return [{ kind: "compaction", state: "failed", ...(detail !== "" ? { detail } : {}) }];
  }
  // The success status is deliberately silent: the boundary record that
  // follows carries the end, and emitting both would give two ends for one
  // compaction, so a caller counting boundaries would double-count.
  if (r.compact_result === "success") return [];
  return null;
};

const isMainLoopLine = (record: Record<string, unknown>): boolean =>
  record.parent_tool_use_id === null ||
  record.parent_tool_use_id === undefined ||
  record.parent_tool_use_id === "";

const claude = (r: Record<string, unknown>): ContentEvent[] => {
  const events: ContentEvent[] = [];
  // A subagent line names the Agent tool call that started it
  // (`parent_tool_use_id`, null on main-loop lines); every tool,
  // tool-result and message it yields carries it so a consumer can route
  // the subagent's own steps to the conversation pane (2026-11-09
  // evidence: background and inline subagents alike).
  const parentCallId =
    !isMainLoopLine(r) && typeof r.parent_tool_use_id === "string"
      ? { parentCallId: r.parent_tool_use_id }
      : {};
  if (r.type === "assistant") {
    const content = at(r, "message.content");
    if (Array.isArray(content)) {
      for (const raw of content) {
        const block = asRecord(raw);
        if (block?.type === "tool_use" && typeof block.name === "string") {
          events.push({
            kind: "tool",
            name: block.name,
            input: block.input,
            ...callIdOf(block.id),
            ...parentCallId,
          });
        }
      }
    }
    const text = textOfBlocks(content);
    if (text !== "") events.push({ kind: "message", role: "assistant", text, ...parentCallId });
  } else if (r.type === "user") {
    const content = at(r, "message.content");
    if (Array.isArray(content)) {
      for (const raw of content) {
        const block = asRecord(raw);
        if (block?.type !== "tool_result") continue;
        events.push({
          kind: "tool-result",
          ...callIdOf(block.tool_use_id),
          ...(typeof block.name === "string" ? { name: block.name } : {}),
          ...(Object.hasOwn(block, "content") ? { result: block.content } : {}),
          ...(typeof block.is_error === "boolean" ? { isError: block.is_error } : {}),
          ...parentCallId,
        });
      }
    }
  } else if (r.type === "stream_event") {
    const delta = at(r, "event.delta");
    const d = asRecord(delta);
    if (d?.type === "text_delta" && typeof d.text === "string") {
      events.push({ kind: "token", text: d.text });
    }
  } else if (r.type === "system" && r.subtype !== "init" && typeof r.subtype === "string") {
    // Compaction records are lossless and replace the progress label they
    // used to carry (ADR 0009); everything else stays droppable progress.
    // Non-init system lines (hook_started etc.) surface as droppable
    // progress, as the pre-refactor decoder did. The init line is the
    // identity announcement, handled upstream.
    const compaction = claudeCompaction(r);
    if (compaction !== null) events.push(...compaction);
    else events.push({ kind: "progress", label: r.subtype });
  } else if (r.type === "result") {
    if (Array.isArray(r.permission_denials)) {
      for (const raw of r.permission_denials) {
        const denial = asRecord(raw);
        if (typeof denial?.tool_name !== "string" || denial.tool_name.trim() === "") continue;
        events.push({
          kind: "error",
          message: `Tool permission denied: ${denial.tool_name}`,
          denial: {
            tool: denial.tool_name,
            reason: "",
            ...callIdOf(denial.tool_use_id),
            ...inputSummaryOf(denial.tool_input),
          },
        });
      }
    }
    // #519: claude 2.1.333+ marks the 429 for a user's reached spend limit
    // with error.details.error_code spend_limit_reached (release note), and
    // the failed result record surfaces that code as api_error_code (probe
    // evidence 2026-12-04, claude 2.1.336 against a mock 429 carrying the
    // documented field; capture test/fixtures/harnesses/claude-spend-limit.ndjson).
    // A spend cap resets on a schedule its admin controls, so it is a usage
    // wall, not a rate limit: the terminal error below still streams, and
    // the failure reducer prefers this limit over it.
    if (r.api_error_code === "spend_limit_reached") {
      events.push({
        kind: "limit",
        code: "usage-limit",
        detail: "api_error_code=spend_limit_reached",
      });
    }
    if (r.is_error === true) {
      // The native turn verdict is independent of its denial observations.
      // Keep the harness's text for auth and other native failure classification.
      const sub = typeof r.subtype === "string" ? r.subtype : "result error";
      const detail =
        typeof r.result === "string" && r.result.length > 0 ? ` (${r.result.slice(0, 512)})` : "";
      events.push({ kind: "error", message: `turn failed: ${sub}${detail}`, terminal: true });
    }
  } else if (r.type === "rate_limit_event") {
    // Only "rejected" is a limit; "allowed_warning" still serves the request.
    // overageStatus is a separate billing signal, not a rate limit.
    // resetsAt arrives in seconds; the event carries milliseconds. No wall
    // clock is read.
    const info = asRecord(r.rate_limit_info);
    const status = info?.status;
    if (status === "rejected") {
      const raw = info?.resetsAt;
      const milliseconds = typeof raw === "number" ? raw * 1000 : Number.NaN;
      const resetsAt = Number.isFinite(milliseconds) && milliseconds > 0 ? milliseconds : undefined;
      events.push({
        kind: "limit",
        code: "rate-limit",
        detail: `rate_limit_event status=${String(status)}`,
        ...(resetsAt !== undefined ? { resetsAt } : {}),
      });
    }
  }
  return events;
};

// codex item types that are NOT tool activity - everything else on
// item.started is a tool of some kind (command_execution, file_change,
// mcp_tool_call, web_search, ...), surfaced generically by item.type.
const CODEX_NON_TOOL = new Set([
  "agent_message",
  "error",
  "reasoning",
  "todo_list",
  "plan",
  "enteredReviewMode",
  "exitedReviewMode",
]);

// codex app-server session notifications carry ThreadItem types in
// camelCase (verified 0.159.2); the exec --json surface spells them in
// snake_case and the reader below is written against those names. The
// map is closed: a type absent here passes through unchanged.
const CODEX_APPSERVER_ITEM_TYPES: Readonly<Record<string, string>> = {
  agentMessage: "agent_message",
  commandExecution: "command_execution",
  fileChange: "file_change",
  mcpToolCall: "mcp_tool_call",
  todoList: "todo_list",
  webSearch: "web_search",
};

// Session-only item echoes that must not surface: the user's own input
// (userMessage), harness-internal hook prompt frames, and the compaction
// item (compaction stays unreported on codex - compactionReporting is
// null because the exec surface marks nothing; a session-only mapping
// would claim reporting the one-shot surface does not have).
const CODEX_APPSERVER_DROP_ITEMS = new Set(["userMessage", "hookPrompt", "contextCompaction"]);

/** One codex app-server JSON-RPC notification, restated as the exec-style
 * record the reader below already understands; null drops it. Field names
 * live here (ADR 0005) - the runner only ever sees decoded kinds. */
const codexNotificationRecord = (r: Record<string, unknown>): Record<string, unknown> | null => {
  const params = asRecord(r.params);
  if (params === null) return null;
  switch (r.method) {
    case "item/started":
    case "item/completed": {
      const rawItem = asRecord(params.item);
      if (rawItem === null) return null;
      const itemType = typeof rawItem.type === "string" ? rawItem.type : "";
      if (CODEX_APPSERVER_DROP_ITEMS.has(itemType)) return null;
      return {
        item: {
          ...rawItem,
          type: CODEX_APPSERVER_ITEM_TYPES[itemType] ?? itemType,
        },
        type: r.method === "item/started" ? "item.started" : "item.completed",
      };
    }
    case "error": {
      const error = asRecord(params.error);
      return {
        type: "error",
        ...(typeof error?.message === "string" ? { message: error.message } : {}),
        codexErrorInfo: error?.codexErrorInfo,
        // A retriable error does not end the turn; only its final form does.
        willRetry: params.willRetry,
      };
    }
    case "turn/completed": {
      // The delimiter itself is classified by the session record reader;
      // content-wise only the FAILED verdict carries news (the terminal
      // error message), mirroring exec --json's turn.failed record.
      const turn = asRecord(params.turn);
      if (turn === null || turn.status !== "failed") return null;
      return { error: turn.error, type: "turn.failed" };
    }
    default:
      // turn/started, thread/started (identity rides the open response in
      // session mode), status changes and MCP/hook noise have no content here.
      return null;
  }
};

const codex = (raw: Record<string, unknown>): ContentEvent[] => {
  // Session mode feeds the same reader JSON-RPC notifications; restate
  // them first so both surfaces share one item vocabulary.
  const r =
    typeof raw.method === "string"
      ? (codexNotificationRecord(raw) ?? { type: "__dropped__" })
      : raw;
  if (r.type === "turn.failed" || r.type === "error") {
    const error = r.type === "error" ? r : asRecord(r.error);
    const message = typeof error?.message === "string" ? error.message : "Codex turn failed";
    const terminal = r.willRetry !== true;
    const code = error?.codexErrorInfo;
    // App-server preserves the native scope code; exec carries only the message.
    // Both captures live beside codex-spend-limit.ndjson in test/fixtures/harnesses.
    const spendCode =
      code === "apiKeySpendLimitExceeded" ||
      code === "projectSpendLimitExceeded" ||
      code === "organizationSpendLimitExceeded";
    return [
      ...(terminal && spendCode
        ? [
            {
              kind: "limit",
              code: "usage-limit",
              detail: `codexErrorInfo=${code}`,
            } as const,
          ]
        : []),
      {
        kind: "error",
        message,
        // A retriable app-server error notification does not end the turn.
        terminal,
      },
    ];
  }
  const item = asRecord(r.item);
  if (item === null) return [];
  // Tool activity is emitted once on start so it is not double-counted
  // against the completion record. Any non-message/reasoning item is a tool;
  // name it by its item.type, carry the most useful field as input.
  if (
    r.type === "item.started" &&
    typeof item.type === "string" &&
    !CODEX_NON_TOOL.has(item.type)
  ) {
    const name = item.type === "command_execution" ? "shell" : item.type;
    const input = item.command ?? item.changes ?? item.query ?? item.invocation ?? undefined;
    return [{ kind: "tool", name, input, ...callIdOf(item.id) }];
  }
  if (r.type !== "item.completed") return [];
  if (item.type === "agent_message" && typeof item.text === "string") {
    return [{ kind: "message", role: "assistant", text: item.text }];
  }
  if (item.type === "error" && typeof item.message === "string") {
    // Codex uses item errors for notices too. The item completing does not
    // establish turn failure; retain the diagnostic without inventing one.
    return [{ kind: "error", message: item.message }];
  }
  if (typeof item.type !== "string" || CODEX_NON_TOOL.has(item.type)) return [];
  const exitCode = numberOr(item.exit_code ?? item.exitCode);
  const mcpResult = asRecord(item.result);
  let isError: boolean | undefined;
  if (
    item.status === "failed" ||
    item.status === "declined" ||
    item.error != null ||
    mcpResult?.isError === true
  ) {
    isError = true;
  } else if (item.type === "command_execution") {
    if (exitCode !== undefined) isError = exitCode !== 0;
  } else if (item.status === "completed" || mcpResult?.isError === false) {
    isError = false;
  }
  const nativeItem =
    asRecord(typeof raw.method === "string" ? at(raw, "params.item") : raw.item) ?? item;
  return [
    {
      kind: "tool-result",
      name: item.type === "command_execution" ? "shell" : item.type,
      ...callIdOf(item.id),
      result: nativeItem,
      ...(isError === undefined ? {} : { isError }),
      ...(item.type === "command_execution" && exitCode !== undefined ? { exitCode } : {}),
    },
  ];
};

/**
 * pi's compaction `reason` onto ADR 0009's shared trigger vocabulary.
 * `threshold` is pi's automatic trigger - it fires when contextTokens
 * exceeds contextWindow - reserveTokens - so it normalizes to `auto`.
 * `manual` and `overflow` carry over by name.
 *
 * Only `threshold` was observed live on 0.87.0; the other two are read
 * from pi's own source and docs/rpc.md
 * (docs/research/2026-09-22-compaction-signals/pi).
 */
const piTrigger = (value: unknown): CompactionTrigger | undefined => {
  if (value === "threshold") return "auto";
  if (value === "manual" || value === "overflow") return value;
  return undefined;
};

/**
 * pi brackets every compaction with `compaction_start` and
 * `compaction_end`. Both carry `reason`; the end record carries the
 * payload. Returns null for a record that is not one of the two, so the
 * caller falls through to the rest of the pi decoder.
 *
 * Either record can arrive OUTSIDE an agent_start/agent_settled pair -
 * before the turn exists, or after a run completes - so nothing here keys
 * off turn boundaries. openSession buffers between-turn events for the
 * next turn, and `compaction` is not droppable, so it survives that wait.
 */
const piCompaction = (r: Record<string, unknown>): ContentEvent[] | null => {
  const trigger = piTrigger(r.reason);
  const withTrigger = trigger !== undefined ? { trigger } : {};
  if (r.type === "compaction_start") {
    return [{ kind: "compaction", state: "started", ...withTrigger }];
  }
  if (r.type !== "compaction_end") return null;
  // pi emits `result: undefined` on all three abort and failure paths, and
  // both modes serialize through JSON.stringify, which drops
  // undefined-valued keys. On the wire the key is therefore ABSENT, not
  // null - docs/rpc.md says null, the implementation and the serializer say
  // absent. asRecord answers the same for absent, null and non-object, so
  // this arm holds whichever of the two is true on a given build.
  const result = asRecord(r.result);
  if (result === null) {
    // `aborted` separates a stopped run from a failed one. Neither was
    // observed live; both are source readings, and each reports its own
    // state rather than a `compacted` that carries no numbers.
    return [
      { kind: "compaction", state: r.aborted === true ? "aborted" : "failed", ...withTrigger },
    ];
  }
  return [
    {
      kind: "compaction",
      state: "compacted",
      ...withTrigger,
      ...(numberOr(result.tokensBefore) !== undefined
        ? { tokensBefore: numberOr(result.tokensBefore) }
        : {}),
      // pi's own name for the after-count is an estimate, and hcn reports
      // it as the harness gave it rather than recomputing anything.
      ...(numberOr(result.estimatedTokensAfter) !== undefined
        ? { tokensAfter: numberOr(result.estimatedTokensAfter) }
        : {}),
    },
  ];
};

const pi = (r: Record<string, unknown>): ContentEvent[] => {
  // ADR 0009. Ahead of everything else: these two record types collide with
  // nothing below, and a null return falls straight through.
  const compaction = piCompaction(r);
  if (compaction !== null) return compaction;
  // One clean tool event per invocation (the toolcall_start/delta/end and
  // tool_execution_update stream is noise; tool_execution_start fires once).
  if (r.type === "tool_execution_start" && typeof r.toolName === "string") {
    return [{ kind: "tool", name: r.toolName, input: r.args, ...callIdOf(r.toolCallId) }];
  }
  if (r.type === "tool_execution_end") {
    if (
      typeof r.toolName !== "string" &&
      typeof r.toolCallId !== "string" &&
      !Object.hasOwn(r, "result")
    )
      return [];
    return [
      {
        kind: "tool-result",
        ...(typeof r.toolName === "string" ? { name: r.toolName } : {}),
        ...callIdOf(r.toolCallId),
        ...(Object.hasOwn(r, "result") ? { result: r.result } : {}),
        ...(typeof r.isError === "boolean" ? { isError: r.isError } : {}),
      },
    ];
  }
  if (r.type === "message_update") {
    const ev = asRecord(r.assistantMessageEvent);
    if (ev?.type === "text_delta" && typeof ev.delta === "string") {
      return [{ kind: "token", text: ev.delta }];
    }
    return [];
  }
  if (r.type === "message_end") {
    const message = asRecord(r.message);
    if (message?.role === "assistant") {
      // A turn that ends with stopReason "error" is a provider/auth/token
      // failure pi does NOT print to stderr and exits 0 for (verified with
      // an expired minimax token: empty content, stopReason error, clean
      // exit). Without this the failure is invisible - a silent empty turn.
      // It is also PROVISIONAL: pi retries inside one run (verified live on
      // pi 0.85.1, test/fixtures/harnesses/pi-terminated-recovered.ndjson:
      // resuming a session created under a different model/provider aborts
      // the first continuation once - errorMessage "terminated", pi's own
      // fetch-abort wording - then the next assistant message_end completes
      // the turn). The decoder therefore holds the terminal claim until no
      // successful assistant message can supersede it; the error-then-
      // nothing shape (minimax) still settles into a loud failure.
      if (message.stopReason === "error") {
        const msg =
          typeof message.errorMessage === "string"
            ? `pi turn ended with stopReason error: ${message.errorMessage}`
            : "pi turn ended with stopReason error (provider/auth failure)";
        return [
          {
            kind: "error",
            message: msg,
            terminal: true,
            provisional: true,
          },
        ];
      }
      const text = textOfBlocks(message.content);
      if (text !== "") return [{ kind: "message", role: "assistant", text }];
      // A reply that ended normally (stop) or on the output cap (length)
      // with no answer text - typically reasoning only - is otherwise a
      // clean run with no message. Report the stop reason and the token
      // counts so the caller can tell a reasoning-exhausted reply from an
      // empty one. Provisional like stopReason error: a later assistant
      // message with text in the same run supersedes it.
      if (message.stopReason === "stop" || message.stopReason === "length") {
        return [
          {
            kind: "error",
            message: `pi turn ended with stopReason ${message.stopReason} and no text (${piUsage(message.usage)})`,
            terminal: true,
            provisional: true,
          },
        ];
      }
    }
  }
  return [];
};

/** pi's token counts for a report: the fields present, in a fixed order. */
const piUsage = (value: unknown): string => {
  const usage = asRecord(value);
  const parts = (["input", "output", "reasoning"] as const).flatMap((field) => {
    const count = numberOr(usage?.[field]);
    return count === undefined ? [] : [`${field} ${count}`];
  });
  return parts.length === 0 ? "usage not reported" : `usage: ${parts.join(", ")}`;
};

const muse = (r: Record<string, unknown>): ContentEvent[] => {
  const payload = asRecord(r.payload);
  if (payload === null) return [];
  // Tool activity: muse emits a tool_result naming the tool in
  // correlation_facts.tool_name, with the command inside the result text.
  if (payload.kind === "tool_result") {
    const facts = asRecord(payload.correlation_facts);
    const name = typeof facts?.tool_name === "string" ? facts.tool_name : "tool";
    // Shell tools carry a JSON result with a `command`; file tools carry
    // plain prose. Surface the command when present, else leave input off
    // (the tool name is the signal that matters).
    let parsed: Record<string, unknown> | null = null;
    if (typeof payload.text === "string") {
      try {
        parsed = asRecord(JSON.parse(payload.text));
      } catch {
        // Plain tool output has no command field.
      }
    }
    const command = parsed?.command;
    // The bash tool's JSON result reports `exit_code` beside its
    // `terminal_status` (ADR 0015). Only `completed` is observed, so only
    // a completed command's status is reported.
    const exitCode =
      name === "bash" && parsed?.terminal_status === "completed"
        ? numberOr(parsed.exit_code)
        : undefined;
    const outcome = facts?.outcome;
    const isError =
      outcome === "success"
        ? false
        : outcome === "error" ||
            outcome === "failure" ||
            outcome === "failed" ||
            outcome === "rejected"
          ? true
          : undefined;
    return [
      { kind: "tool", name, input: command, ...callIdOf(payload.call_id) },
      {
        kind: "tool-result",
        name,
        ...callIdOf(payload.call_id),
        ...(Object.hasOwn(payload, "text") ? { result: payload.text } : {}),
        ...(isError === undefined ? {} : { isError }),
        ...(exitCode === undefined ? {} : { exitCode }),
      },
    ];
  }
  if (payload.kind === "run_output_delta" && typeof payload.text === "string") {
    return [{ kind: "token", text: payload.text }];
  }
  if (payload.kind === "run_terminal") {
    if (
      payload.terminal === "completed" &&
      typeof payload.text === "string" &&
      payload.text !== ""
    ) {
      return [{ kind: "message", role: "assistant", text: payload.text }];
    }
    if (payload.terminal === "failed") {
      const reason = typeof payload.reason === "string" ? payload.reason : "run failed";
      // The muse reader is the muse-specific seam; no descriptor field
      // carries budget phrasings yet, so the pattern lives here.
      if (/did not reach a terminal state within \d+ step/i.test(reason)) {
        return [{ kind: "budget", detail: reason }];
      }
      return [{ kind: "error", message: `muse run failed: ${reason}`, terminal: true }];
    }
  }
  return [];
};

/** OpenCode CLI `--format json` contract (verified 1.19.6; captures in
 * test/fixtures/opencode-1.19.6, 1.19.5 kept beside it). One JSON object per line:
 * `{type, timestamp, sessionID, part|error}`.
 * - `tool_use` carries the tool AND its settled state (input, output or
 *   error) on ONE line, so the line yields a tool event and its result.
 * - `text` carries the whole text part when it ends - there are no
 *   deltas, so the stream is message-granular.
 * - `step_finish` carries the step's token counts and cost; the usage
 *   reader owns those numbers.
 * - `error` is the turn's terminal error.
 */
const opencode = (r: Record<string, unknown>): ContentEvent[] => {
  if (r.type === "tool_use") {
    const part = asRecord(r.part);
    if (part === null) return [];
    const name = typeof part.tool === "string" ? part.tool : "tool";
    const state = asRecord(part.state) ?? {};
    const callId = callIdOf(part.callID);
    const events: ContentEvent[] = [
      {
        kind: "tool",
        name,
        ...(Object.hasOwn(state, "input") ? { input: state.input } : {}),
        ...callId,
      },
    ];
    // The settled state carries the result (`output`) or the failure
    // (`error`); the status says which. A pending or running tool never
    // reaches this line - opencode emits it once the tool completed or
    // errored.
    const failed = state.error !== undefined && state.error !== null;
    if (Object.hasOwn(state, "output") || failed) {
      events.push({
        kind: "tool-result",
        name,
        ...callId,
        result: failed ? state.error : state.output,
        ...(typeof state.status === "string" ? { isError: state.status === "error" } : {}),
      });
    }
    return events;
  }
  if (r.type === "text") {
    const part = asRecord(r.part);
    const text = typeof part?.text === "string" ? part.text : "";
    return text === "" ? [] : [{ kind: "message", role: "assistant", text }];
  }
  if (r.type === "error") {
    const error = asRecord(r.error);
    const name = typeof error?.name === "string" ? error.name : "UnknownError";
    const data = asRecord(error?.data);
    // Bounded like the body, so a long provider message cannot push the
    // body past the limit matchers' input window.
    const message = typeof data?.message === "string" ? data.message.slice(0, 1024) : "";
    // The provider's own wall naming lives in `responseBody` (the free
    // tier's `FreeUsageLimitError`, the Go plan's `GoUsageLimitError`),
    // so the body rides the terminal error text and the limit matchers
    // read it. The body is bounded, and it sits early enough in the text
    // for the matchers' input window.
    const body = typeof data?.responseBody === "string" ? data.responseBody.slice(0, 2048) : "";
    const status = typeof data?.statusCode === "number" ? data.statusCode : undefined;
    const detail = [
      message === "" ? "" : `: ${message}`,
      body === "" ? "" : ` [responseBody: ${body}]`,
      status === undefined ? "" : ` [status: ${status}]`,
    ].join("");
    return [{ kind: "error", message: `opencode error: ${name}${detail}`, terminal: true }];
  }
  return [];
};

/** Grok's two content surfaces as one reader. The ONE-SHOT lane is
 * `--output-format streaming-messages-json`: Claude-shaped flat records
 * (assistant/user message bodies, stream_event partial frames, a terminal
 * result) - the assistant/user/stream_event arms mirror the claude reader
 * because grok's format is the Messages wire. The SESSION lane is ACP
 * `session/update` notifications: this reader restates `params.update` the
 * way the codex reader restates item notifications, so one vocabulary
 * serves both lanes.
 *
 * Deliberately silent (the first slice, per the scope of the task): thought
 * chunks (no HarnessEvent kind - the codex/pi precedent for reasoning),
 * plan updates (dropped like codex's plan items), the user's own echoed
 * input, command/mode/config/session-info updates, and COMPACTION records
 * - no compaction claim is made for grok until a capture shows the channel,
 * so `compactionReporting` stays null and nothing decodes a boundary. */
const grokAssistantFrames = (r: Record<string, unknown>): ContentEvent[] => {
  const events: ContentEvent[] = [];
  const parentCallId =
    !isMainLoopLine(r) && typeof r.parent_tool_use_id === "string"
      ? { parentCallId: r.parent_tool_use_id }
      : {};
  if (r.type === "assistant") {
    const content = at(r, "message.content");
    if (Array.isArray(content)) {
      for (const raw of content) {
        const block = asRecord(raw);
        if (block?.type === "tool_use" && typeof block.name === "string") {
          events.push({
            kind: "tool",
            name: block.name,
            input: block.input,
            ...callIdOf(block.id),
            ...parentCallId,
          });
        }
      }
    }
    const text = textOfBlocks(content);
    if (text !== "") events.push({ kind: "message", role: "assistant", text, ...parentCallId });
  } else if (r.type === "user") {
    const content = at(r, "message.content");
    if (Array.isArray(content)) {
      for (const raw of content) {
        const block = asRecord(raw);
        if (block?.type !== "tool_result") continue;
        events.push({
          kind: "tool-result",
          ...callIdOf(block.tool_use_id),
          ...(typeof block.name === "string" ? { name: block.name } : {}),
          ...(Object.hasOwn(block, "content") ? { result: block.content } : {}),
          ...(typeof block.is_error === "boolean" ? { isError: block.is_error } : {}),
          ...parentCallId,
        });
      }
    }
  } else if (r.type === "stream_event") {
    const delta = asRecord(at(r, "event.delta"));
    if (delta?.type === "text_delta" && typeof delta.text === "string") {
      events.push({ kind: "token", text: delta.text });
    }
  } else if (r.type === "result" && r.is_error === true) {
    // grok's error subtypes carry their reasons in `errors[]` (the
    // weekly-limit wall travels there); the text rides the terminal error
    // so the failure classification reads the same wording as stderr.
    const sub = typeof r.subtype === "string" ? r.subtype : "result error";
    const errors = Array.isArray(r.errors)
      ? r.errors.filter((e): e is string => typeof e === "string").join("; ")
      : "";
    const detail = errors !== "" ? ` (${errors.slice(0, 512)})` : "";
    events.push({ kind: "error", message: `grok turn failed: ${sub}${detail}`, terminal: true });
  }
  return events;
};

/** One ACP `session/update` payload (grok's session lane). */
const grokUpdateEvents = (update: Record<string, unknown>): ContentEvent[] => {
  switch (update.sessionUpdate) {
    case "agent_message_chunk": {
      const content = asRecord(update.content);
      if (content?.type === "text" && typeof content.text === "string" && content.text !== "")
        return [{ kind: "token", text: content.text }];
      return [];
    }
    case "tool_call": {
      // `name` is the programmatic tool id (grok's own streaming-json
      // `toolName` is sourced from it); `title` is human text, the fallback
      // only when the agent sent no name.
      const name =
        typeof update.name === "string" && update.name !== ""
          ? update.name
          : typeof update.title === "string" && update.title !== ""
            ? update.title
            : "tool";
      return [
        {
          kind: "tool",
          name,
          input: update.rawInput,
          ...callIdOf(update.toolCallId),
        },
      ];
    }
    case "tool_call_update": {
      const status = update.status;
      if (status !== "completed" && status !== "failed") return [];
      const name =
        typeof update.name === "string" && update.name !== "" ? { name: update.name } : {};
      return [
        {
          kind: "tool-result",
          ...name,
          ...callIdOf(update.toolCallId),
          ...(Object.hasOwn(update, "rawOutput")
            ? { result: update.rawOutput }
            : Object.hasOwn(update, "content")
              ? { result: update.content }
              : {}),
          // ACP's status vocabulary: completed is the harness's own
          // success verdict, failed its failure verdict.
          isError: status === "failed",
        },
      ];
    }
    default:
      // agent_thought_chunk, plan, user_message_chunk,
      // available_commands_update, current_mode_update,
      // config_option_update, session_info_update, usage_update (the
      // usage reader owns that one), and anything unrecognized.
      return [];
  }
};

/** The grok reader: flat one-shot records plus the ACP session lane, with
 * the claude reader's turn-model tracking (grok's assistant frames attest
 * `model`; "unknown" is grok's own placeholder and never a model). */
const grokWithState = (
  r: Record<string, unknown>,
  state: GrokReaderState,
): { readonly events: ContentEvent[]; readonly state: GrokReaderState } => {
  if (r.jsonrpc === "2.0") {
    // The session lane: session/update carries the content...
    if (r.method === "session/update") {
      const update = asRecord(asRecord(r.params)?.update);
      const events = update === null ? [] : grokUpdateEvents(update);
      const chunk = events[0];
      return {
        events,
        state: chunk?.kind === "token" ? { ...state, reply: state.reply + chunk.text } : state,
      };
    }
    // ACP only sends chunks. Consumers may discard every token, so emit
    // the complete assistant message when the prompt settles.
    if (r.id !== undefined) {
      const stopReason = asRecord(r.result)?.stopReason;
      const events: ContentEvent[] = [];
      if (state.reply !== "")
        events.push({ kind: "message", role: "assistant", text: state.reply });
      if (acpStopReasonIsError(stopReason)) {
        const reason = typeof stopReason === "string" && stopReason !== "" ? stopReason : "unknown";
        events.push({
          kind: "error",
          message: `grok turn ended with stopReason ${reason}`,
          terminal: true,
        });
      }
      return { events, state: freshGrokReaderState() };
    }
    return { events: [], state };
  }
  // The one-shot lane: flat Claude-shaped records.
  const events = grokAssistantFrames(r);
  let turnModels = state.turnModels;
  if (r.type === "assistant" && isMainLoopLine(r)) {
    const model = at(r, "message.model");
    if (
      typeof model === "string" &&
      model !== "" &&
      model !== "unknown" &&
      model !== "<synthetic>" &&
      !turnModels.includes(model)
    )
      turnModels = [...turnModels, model];
  } else if (r.type === "result" && turnModels.length > 0) {
    turnModels = [];
  }
  return { events, state: turnModels === state.turnModels ? state : { ...state, turnModels } };
};

const compactDetail = (value: unknown): string => {
  if (typeof value === "string") return value.slice(0, 512);
  try {
    return JSON.stringify(value).slice(0, 512);
  } catch {
    return String(value).slice(0, 512);
  }
};

/** Antigravity stream-json contract. Permission errors are decoded
 * only from structured tool_info.error fields. General model prose is not
 * evidence that a native permission rule denied a call. */ const antigravity = (
  r: Record<string, unknown>,
): ContentEvent[] => {
  if (r.event === "step_update") {
    const step = asRecord(r.step_update);
    if (step === null) return [];
    if (step.step_type === "agent_response" && typeof step.text_delta === "string") {
      return [{ kind: "token", text: step.text_delta }];
    }
    // ADR 0009 / #240. Antigravity announces compaction with one record and
    // no payload: a `checkpoint` step in state DONE. There is no ACTIVE
    // phase, no summary, no reason and no token counts - every compaction
    // in the 1.2.8 probe emitted exactly this shape and nothing else, so
    // `compacted` is the only state antigravity can report and no `started`
    // precedes it (docs/research/2026-09-22-compaction-signals/antigravity).
    //
    // DONE is the record's own completion evidence, and it is the only
    // outcome evidence it carries. The token count on the surrounding
    // records is deliberately NOT read as a signal: it drops with and
    // without compaction, so it would report compactions that never ran.
    if (step.step_type === "checkpoint") {
      if (step.state !== "DONE") return [];
      // Antigravity reports seconds and this event's unit is milliseconds,
      // so the value is converted and rounded to the millisecond. That
      // conversion is the whole of it; no other number is derived.
      const seconds = numberOr(step.duration_seconds);
      return [
        {
          kind: "compaction",
          state: "compacted",
          ...(seconds !== undefined ? { durationMs: Math.round(seconds * 1000) } : {}),
        },
      ];
    }
    if (step.step_type !== "tool" || (step.state !== "DONE" && step.state !== "ERROR")) return [];

    const info = asRecord(step.tool_info);
    const name =
      typeof info?.name === "string"
        ? info.name
        : typeof step.tool_name === "string"
          ? step.tool_name
          : "tool";
    const tool: ContentEvent = {
      kind: "tool",
      name,
      ...(info !== null && Object.hasOwn(info, "parameters") ? { input: info.parameters } : {}),
    };
    const nativeError = info?.error;
    const results: ContentEvent[] = [tool];
    if (info !== null && (Object.hasOwn(info, "output") || nativeError != null)) {
      results.push({
        kind: "tool-result",
        name,
        result: nativeError != null ? info : info.output,
        // An ERROR state or tool_info.error marks failure; DONE output
        // alone does not report whether a shell command succeeded.
        ...(nativeError != null || step.state === "ERROR" ? { isError: true } : {}),
      });
    }
    if (nativeError === undefined || nativeError === null) return results;

    const error = asRecord(nativeError);
    const type = typeof error?.type === "string" ? error.type : "";
    const reason = typeof error?.message === "string" ? error.message : compactDetail(nativeError);
    const isDenial = /permission|denied|rejected|not[_ -]?allowed/i.test(`${type} ${reason}`);
    return [
      ...results,
      {
        kind: "error",
        message: `antigravity tool ${name} failed: ${reason}`,
        ...(isDenial ? { denial: { tool: name, reason } } : {}),
      },
    ];
  }

  if (r.event !== "result") return [];
  const result = asRecord(r.result);
  if (result === null) {
    return [{ kind: "error", message: "antigravity result was malformed", terminal: true }];
  }
  const status = typeof result.status === "string" ? result.status : "INVALID";
  if (status !== "SUCCESS") {
    const detail = Object.hasOwn(result, "error")
      ? compactDetail(result.error)
      : "no native error detail";
    return [
      {
        kind: "error",
        message: `antigravity turn ended with status ${status}: ${detail}`,
        terminal: true,
      },
    ];
  }
  return typeof result.response === "string" && result.response !== ""
    ? [{ kind: "message", role: "assistant", text: result.response }]
    : [];
};

/** Opaque per-reader decoder state (cursor only in v1): pending tool
 * call ids, tombstoned ids evicted from pending that must never re-emit
 * a tool event, completed ids that must not re-emit on a duplicate
 * completion, and query args by toolCallId for completions that arrive
 * with no preceding start. Owned by interpretation, threaded by execution
 * without inspection; reset per turn. Each collection is bounded
 * (drop-oldest) so a pathological turn cannot grow memory without bound;
 * the two text fields hold only the current segment's assistant text.
 * Completions land in their own set precisely so settling normal calls
 * never pushes an evicted id out of the tombstones. `sdk` carries the
 * SDK worker-envelope reader's state (issue #440); the legacy fields
 * above are untouched by SDK records and vice versa. */
export interface CursorReaderState {
  readonly reader: "cursor";
  readonly pending: readonly string[];
  readonly tombstones: readonly string[];
  readonly completed: readonly string[];
  readonly queryArgs: readonly { readonly toolCallId: string; readonly args: unknown }[];
  /** Token text since the last message, tool call or notification. */
  readonly pendingText: string;
  /** Text already ended as a message at a notification, which Cursor's
   * next full-text record repeats as its prefix. */
  readonly emittedText: string;
  readonly sdk?: CursorSdkReaderState;
}

export const freshCursorReaderState = (): CursorReaderState => ({
  reader: "cursor",
  pending: [],
  tombstones: [],
  completed: [],
  queryArgs: [],
  pendingText: "",
  emittedText: "",
});

/** Claude reader state (issue #456, review round 1 F10): the distinct
 * MAIN-LOOP models the turn's assistant records attested, so the
 * turn-scoped usage event can carry them - the result record that
 * carries the turn's usage names no model of its own. Each distinct
 * model is kept in first-seen order; the result that ends the turn
 * clears the list. A turn that attested several (a mid-turn settings
 * change) keeps the truthful list and singles out no `model`
 * (review rounds 3 H1, 4 J1/J2).
 */
export interface ClaudeReaderState {
  readonly reader: "claude";
  readonly turnModels: readonly string[];
  /** Background jobs by their native id: the job a later task_progress /
   * task_updated / task_notification names when its own line carries no
   * task_type. Each entry lives until its terminal task_notification
   * (kept through the preceding terminal task_updated). It spans the
   * session, so a job's end after a turn boundary still finds its job. */
  readonly backgroundJobs: readonly KnownJob[];
  /** Shell tool calls (descriptor canonical `shell`) whose result has not
   * arrived, by native `tool_use_id`: a result block names only its call,
   * and only a shell call's result may carry an exit status (ADR 0015).
   * Bounded drop-oldest; a result whose call was never seen claims none. */
  readonly shellCalls: readonly string[];
}

export const freshClaudeReaderState = (): ClaudeReaderState => ({
  reader: "claude",
  turnModels: [],
  backgroundJobs: [],
  shellCalls: [],
});

/** Grok reader state: the same turn-model tracking over grok's
 * Claude-shaped assistant frames (every frame carries `model`). The
 * session lane's ACP updates attest no model, so the list stays empty
 * there and the turn-scoped usage event singles out no model. */
export interface GrokReaderState {
  readonly reader: "grok";
  readonly reply: string;
  readonly turnModels: readonly string[];
}

export const freshGrokReaderState = (): GrokReaderState => ({
  reader: "grok",
  reply: "",
  turnModels: [],
});

/** Narrowing guards for the two stateful readers; execution holds the
 * state without inspection (ADR 0005). */
/** Narrowing guards for the two turn-model readers; execution holds the
 * state without inspection (ADR 0005). */
export const isClaudeReaderState = (state: ReaderState): state is ClaudeReaderState =>
  state !== null && state.reader === "claude";

export const isGrokReaderState = (state: ReaderState): state is GrokReaderState =>
  state !== null && state.reader === "grok";

export const isCursorReaderState = (state: ReaderState): state is CursorReaderState =>
  state !== null && state.reader === "cursor";

/** Per-harness reader state: cursor state for cursor, the turn-model
 * trackers for claude and grok, null otherwise. Execution holds it without
 * inspection (ADR 0005). */
export type ReaderState = CursorReaderState | ClaudeReaderState | GrokReaderState | null;

const STATE_FACTORIES: Record<HarnessName, () => ReaderState> = {
  claude: freshClaudeReaderState,
  codex: () => null,
  pi: () => null,
  muse: () => null,
  cursor: freshCursorReaderState,
  antigravity: () => null,
  opencode: () => null,
  grok: freshGrokReaderState,
};

export const freshReaderState = (harness: HarnessName): ReaderState => STATE_FACTORIES[harness]();

const assistantText = (r: Record<string, unknown>): string => {
  const message = asRecord(r.message);
  if (message === null) return "";
  return textOfBlocks(message.content);
};

/** One collection bound for every cursor reader map: drop-oldest past it. */
const CURSOR_STATE_BOUND = 128;

const boundedAdd = (ids: readonly string[], id: string): readonly string[] =>
  [...ids.filter((known) => known !== id), id].slice(-CURSOR_STATE_BOUND);

const boundedForget = (ids: readonly string[], id: string): readonly string[] =>
  ids.filter((known) => known !== id);

/** The native *ToolCall entry of a tool_call record, if it names one. */
const toolCallEntry = (
  r: Record<string, unknown>,
): { readonly name: string; readonly call: Record<string, unknown> } | null => {
  const toolCall = asRecord(r.tool_call);
  if (toolCall === null) return null;
  for (const [key, value] of Object.entries(toolCall)) {
    if (key.endsWith("ToolCall")) {
      const call = asRecord(value);
      if (call !== null) return { name: key, call };
    }
  }
  return null;
};

/** Query args recorded under one toolCallId, both observed paths: the id
 * sits beside args for ask/createPlan and inside args for web
 * fetch/search. A future query kind works without a code change. */
const queryRecordOf = (
  query: Record<string, unknown>,
): { readonly toolCallId: string; readonly args: unknown } | null => {
  for (const value of Object.values(query)) {
    const inner = asRecord(value);
    if (inner === null) continue;
    if (typeof inner.toolCallId === "string") {
      return { toolCallId: inner.toolCallId, args: asRecord(inner.args) ?? inner };
    }
    const args = asRecord(inner.args);
    if (args !== null && typeof args.toolCallId === "string") {
      return { toolCallId: args.toolCallId, args };
    }
  }
  return null;
};

/** Input for a completion with no preceding start: the recorded query
 * args matched by toolCallId, else the completion's own args, else none. */
const unknownInputOf = (
  state: CursorReaderState,
  r: Record<string, unknown>,
  entry: { readonly call: Record<string, unknown> },
): unknown => {
  const toolCall = asRecord(r.tool_call);
  const id =
    typeof toolCall?.toolCallId === "string"
      ? toolCall.toolCallId
      : typeof r.call_id === "string"
        ? r.call_id
        : null;
  const recorded = id === null ? undefined : state.queryArgs.find((q) => q.toolCallId === id)?.args;
  return recorded ?? asRecord(entry.call.args) ?? undefined;
};

const cursorWithState = (
  r: Record<string, unknown>,
  state: CursorReaderState,
): { readonly events: ContentEvent[]; readonly state: CursorReaderState } => {
  // The SDK worker envelope (issue #440): every wire record carries the
  // private `hcn` discriminator, which no captured CLI record ever did,
  // so the two cursor readers cannot collide. The SDK mapping is the
  // pure module's; the legacy fields of this state are untouched.
  if (r.hcn !== undefined) {
    const sdkState = state.sdk ?? freshCursorSdkReaderState();
    const decoded = cursorSdkContentEvents(r, sdkState);
    return { events: decoded.events, state: { ...state, sdk: decoded.state } };
  }
  if (r.type === "retry" || r.type === "connection") {
    const label = typeof r.subtype === "string" ? r.subtype : r.type;
    return { events: [{ kind: "progress", label }], state };
  }
  if (r.type === "system") {
    // The init line is the identity announcement, handled upstream. Named
    // liveness lines surface as droppable progress; any other system
    // subtype is ignored like any unknown shape.
    if (r.subtype === "task_notification" || r.subtype === "background_shell_timeout") {
      // A notification ends the assistant message in progress. Cursor's
      // next full-text record would otherwise join the text before and
      // after it into one message.
      const progress: ContentEvent = { kind: "progress", label: r.subtype };
      if (state.pendingText === "") return { events: [progress], state };
      return {
        events: [{ kind: "message", role: "assistant", text: state.pendingText }, progress],
        state: { ...state, pendingText: "", emittedText: state.emittedText + state.pendingText },
      };
    }
    return { events: [], state };
  }
  if (r.type === "tool_call" && r.subtype === "started") {
    // One tool event per invocation, on start (the pi/codex precedent).
    // No canonical mapping in v1: the tools surface is null, so the
    // native *ToolCall key is data. Ids evicted from pending by the bound
    // tombstone, so a late completion for them cannot double-count.
    const entry = toolCallEntry(r);
    if (typeof r.call_id !== "string" || entry === null) return { events: [], state };
    const args = asRecord(entry.call.args);
    const pending = boundedAdd(state.pending, r.call_id);
    const evicted = state.pending.filter((id) => !pending.includes(id));
    return {
      events: [
        {
          kind: "tool",
          name: entry.name,
          callId: r.call_id,
          ...(args !== null ? { input: args } : {}),
        },
      ],
      state: {
        ...state,
        // A tool call ends the segment: Cursor settles the text before it as
        // its own record, and the next flush repeats only later text.
        pendingText: "",
        emittedText: "",
        pending,
        tombstones: [...state.tombstones, ...evicted].slice(-CURSOR_STATE_BOUND),
      },
    };
  }
  if (r.type === "tool_call" && r.subtype === "completed") {
    const entry = toolCallEntry(r);
    const outcome = entry === null ? null : cursorToolOutcome(entry.call, entry.name);
    if (typeof r.call_id !== "string" || entry === null || outcome === null) {
      return { events: [], state };
    }
    const settled: CursorReaderState = {
      ...state,
      pending: boundedForget(state.pending, r.call_id),
      completed: boundedAdd(state.completed, r.call_id),
    };
    const seen =
      state.pending.includes(r.call_id) ||
      state.tombstones.includes(r.call_id) ||
      state.completed.includes(r.call_id);
    const events: ContentEvent[] = [];
    if (!seen) {
      const input = unknownInputOf(state, r, entry);
      events.push({
        kind: "tool",
        name: entry.name,
        callId: r.call_id,
        ...(input !== undefined ? { input } : {}),
      });
    }
    if (!state.completed.includes(r.call_id)) {
      events.push({
        kind: "tool-result",
        name: entry.name,
        callId: r.call_id,
        result: entry.call.result,
        ...(outcome.kind === "unknown" || outcome.isError === undefined
          ? {}
          : { isError: outcome.isError }),
        ...outcomeExit(outcome),
      });
    }
    if (outcome.kind === "rejected") events.push(cursorDenialEvent(entry.name, outcome.reason));
    return { events, state: settled };
  }
  if (r.type === "interaction_query") {
    // Handshake internals: record the query args by toolCallId for the
    // unknown-call_id rule above and emit nothing. Response records carry
    // no args and leave the state untouched.
    const query = asRecord(r.query);
    const found = query === null ? null : queryRecordOf(query);
    if (found === null) return { events: [], state };
    return {
      events: [],
      state: {
        ...state,
        queryArgs: [
          ...state.queryArgs.filter((q) => q.toolCallId !== found.toolCallId),
          found,
        ].slice(-CURSOR_STATE_BOUND),
      },
    };
  }
  if (r.type === "result") {
    // Any other subtype, or is_error, is a forward rule to a terminal
    // error through the task failure path.
    if (r.subtype === "success" && r.is_error !== true) return { events: [], state };
    const subtype = typeof r.subtype === "string" ? r.subtype : "result error";
    return {
      events: [{ kind: "error", message: `cursor turn failed: ${subtype}`, terminal: true }],
      state,
    };
  }
  if (r.type === "assistant") {
    const text = assistantText(r);
    // Partial deltas carry timestamp_ms without model_call_id (probes 11,
    // 43); full-text segments carry model_call_id, with or without a
    // timestamp (probes 13/15), and so does the end-of-turn flush, which
    // carries neither field (probes 11/11b). Timestamp presence alone is
    // NOT the discriminator: plain-stream tool segments carry
    // timestamp_ms and would otherwise decode as tokens.
    if (typeof r.timestamp_ms === "number" && typeof r.model_call_id !== "string") {
      if (text === "") return { events: [], state };
      return {
        events: [{ kind: "token", text }],
        state: { ...state, pendingText: state.pendingText + text },
      };
    }
    // A full-text record repeats text a notification already ended as a
    // message; keep only the rest. Text that does not start with it passes
    // through unchanged.
    const settled = { ...state, pendingText: "", emittedText: "" };
    const rest =
      state.emittedText !== "" && text.startsWith(state.emittedText)
        ? text.slice(state.emittedText.length)
        : text;
    if (rest === "") return { events: [], state: settled };
    return { events: [{ kind: "message", role: "assistant", text: rest }], state: settled };
  }
  return { events: [], state };
};

type StatefulReader = (
  r: Record<string, unknown>,
  state: ReaderState,
) => { readonly events: ContentEvent[]; readonly state: ReaderState };

const stateless =
  (read: (r: Record<string, unknown>) => ContentEvent[]): StatefulReader =>
  (r, state) => ({ events: read(r), state });

const rememberJob = (
  jobs: readonly KnownJob[],
  id: string,
  job: BackgroundJob,
): readonly KnownJob[] => {
  const known = jobs.find((entry) => entry.id === id);
  if (known?.job === job) return jobs;
  return [...jobs.filter((entry) => entry.id !== id), { id, job }];
};

/** The terminal task_notification: no later record needs the entry. */
const dropJob = (jobs: readonly KnownJob[], id: string): readonly KnownJob[] =>
  jobs.filter((known) => known.id !== id);

/** claude's own task types onto the closed job vocabulary. Anything else
 * is not hcn's to name. */
const jobOfTaskType = (value: unknown): BackgroundJob | undefined =>
  value === "local_bash" ? "shell" : value === "local_agent" ? "agent" : undefined;

/** claude's own end statuses onto the closed state vocabulary; killed,
 * stopped and cancelled all read as `stopped`, the closest closed state.
 * `killed` is not necessarily a stop the caller asked for - the harness
 * kills its own tasks too - and hcn cannot tell who asked. */
const stateOfTaskStatus = (value: unknown): BackgroundState | undefined =>
  value === "completed"
    ? "completed"
    : value === "failed"
      ? "failed"
      : value === "killed" || value === "stopped" || value === "cancelled"
        ? "stopped"
        : value === "running"
          ? "running"
          : undefined;

/** The claude reader with its turn-model tracking: MAIN-LOOP assistant
 * records collect the distinct models they attest, the result record
 * forgets them (the turn is over). A subagent record
 * (`parent_tool_use_id` set) and Claude's `<synthetic>` placeholder are
 * not main-loop output - the result's turn usage covers the main loop
 * only - so neither may enter the list (review round 4, J1). */
const claudeWithState = (
  r: Record<string, unknown>,
  state: ClaudeReaderState,
): { readonly events: ContentEvent[]; readonly state: ClaudeReaderState } => {
  // Background job records are decoded before the stateless reader: they
  // need the job registry this reader threads, and they replace the
  // droppable progress labels these subtypes carried before.
  const background = claudeBackground(r, state);
  if (background !== null) return background;
  const shell = claudeShellExits(r, claude(r), state.shellCalls);
  const events = shell.events;
  const tracked =
    shell.shellCalls === state.shellCalls ? state : { ...state, shellCalls: shell.shellCalls };
  if (r.type === "assistant" && isMainLoopLine(r)) {
    const model = at(r, "message.model");
    if (
      typeof model === "string" &&
      model !== "" &&
      model !== "<synthetic>" &&
      !tracked.turnModels.includes(model)
    )
      return {
        events,
        state: {
          ...tracked,
          turnModels: [...tracked.turnModels, model],
        },
      };
  } else if (r.type === "result" && tracked.turnModels.length > 0) {
    return { events, state: { ...tracked, turnModels: [] } };
  }
  return { events, state: tracked };
};

/** Claude's shell tools: the descriptor's builtins whose canonical name is
 * `shell` (Bash today). */
const CLAUDE_SHELL_TOOLS: ReadonlySet<string> = new Set(
  claudeCode.tools.builtins.filter((tool) => tool.canonical === "shell").map((tool) => tool.name),
);

/** The status Claude prints first on a failed shell result: `Exit code N`,
 * then the output on later lines. */
const CLAUDE_EXIT_LINE = /^Exit code (\d+)(?:\n|$)/;

/** A failure's exit status read from `CLAUDE_EXIT_LINE`'s digits: 1
 * through 255. A failed call never exited 0, and digits are never negative
 * or fractional; any number of them above 255, Infinity included, is out
 * of range. */
const failureStatus = (digits: string | undefined): number | undefined => {
  const status = Number(digits);
  return status >= 1 && status <= 255 ? status : undefined;
};

/** The marks claude 2.1.334 puts in a user record's `tool_result_meta`
 * when a plugin changed the record's tool results, or may have. A rewrite
 * can put any text in a result, an `Exit code N` line included. */
const CLAUDE_REWRITE_MARKS = ["rewritten_by_plugin", "screened_by_plugin"] as const;

/** A plugin rewrite mark anywhere Claude records one: an entry of the
 * record's `tool_result_meta` (an array, or one object, as Claude itself
 * reads it) or a tool_result block. Present counts, whatever the value. */
const claudeRewritten = (r: Record<string, unknown>): boolean =>
  [r.tool_result_meta, at(r, "message.content")].flat().some((place) => {
    const marked = asRecord(place);
    return marked !== null && CLAUDE_REWRITE_MARKS.some((mark) => Object.hasOwn(marked, mark));
  });

/**
 * A Claude shell result's exit status (ADR 0015; stream-json captures in
 * test/fixtures/shell-exit-code). Claude states a status only on a failure:
 * `is_error: true` with text starting `Exit code N`, N from 1 to 255, is
 * exit N. Hook and permission denials are errors without that line and
 * claim nothing. Nothing Claude emits proves an exit 0, so a result that is
 * not such a failure claims no status.
 *
 * A `tool.call` hook answer can carry the line with no command having run,
 * with no rewrite mark to tell it apart (#530): claude's records carry no
 * positive provenance mark for a Bash result (`tool_result_meta` holds
 * only `permission_decision`), so the reader cannot check one. The cost of
 * reading the line anyway is a wrong failure code, never a false success.
 */
const claudeFailureStatus = (event: ToolResultEvent): number | undefined => {
  if (event.isError !== true) return undefined;
  const text = typeof event.result === "string" ? event.result : textOfBlocks(event.result);
  const line = CLAUDE_EXIT_LINE.exec(text);
  return line === null ? undefined : failureStatus(line[1]);
};

/** Tracks the shell calls an assistant record opens and attaches the exit
 * status to the results a user record settles for them. A record a plugin
 * rewrote claims none: its text is no longer the tool's own. */
const claudeShellExits = (
  r: Record<string, unknown>,
  events: ContentEvent[],
  shellCalls: readonly string[],
): { readonly events: ContentEvent[]; readonly shellCalls: readonly string[] } => {
  if (r.type === "assistant") {
    let calls = shellCalls;
    for (const event of events)
      if (event.kind === "tool" && event.callId !== undefined && CLAUDE_SHELL_TOOLS.has(event.name))
        calls = boundedAdd(calls, event.callId);
    return { events, shellCalls: calls };
  }
  // Only a user record carries tool_result blocks; any other record has no
  // tool-result event and passes through unchanged. The rewrite mark is
  // read lazily, once, on the first tracked shell result the record settles
  // (#530): most records settle none, and the flattening the mark check
  // does is pure waste for them.
  let rewritten: boolean | undefined;
  let calls = shellCalls;
  const settled = events.map((event): ContentEvent => {
    if (event.kind !== "tool-result" || event.callId === undefined) return event;
    if (!calls.includes(event.callId)) return event;
    calls = boundedForget(calls, event.callId);
    if (rewritten === undefined) rewritten = claudeRewritten(r);
    const exitCode = rewritten ? undefined : claudeFailureStatus(event);
    if (exitCode === undefined) return event;
    // Before parentCallId, where the wire order of the other fields keeps.
    const { parentCallId, ...rest } = event;
    return { ...rest, exitCode, ...(parentCallId === undefined ? {} : { parentCallId }) };
  });
  return { events: settled, shellCalls: calls };
};

/**
 * Claude's background job records (evidence 2026-11-09, claude 2.1.319:
 * a `run_in_background` Bash loop and a background Agent, both observed
 * start to finish). `background_tasks_changed` re-announces the FULL
 * running set after every change and `task_summary` adds nothing the
 * notification did not carry, so both emit nothing. Returns null for any
 * record that is not one of these subtypes, so the reader falls through
 * to the compaction/progress arms unchanged.
 */
const claudeBackground = (
  r: Record<string, unknown>,
  state: ClaudeReaderState,
): { readonly events: ContentEvent[]; readonly state: ClaudeReaderState } | null => {
  if (r.type !== "system" || typeof r.subtype !== "string") return null;
  switch (r.subtype) {
    case "task_started":
    case "task_progress":
    case "task_updated":
    case "task_notification":
    case "background_tasks_changed":
    case "task_summary":
      break;
    default:
      return null;
  }
  if (r.subtype === "background_tasks_changed" || r.subtype === "task_summary")
    return { events: [], state };
  // Task records cover inline and background Agent calls; backgrounded
  // forwards is_backgrounded and tells them apart, only on the record
  // that carries the boolean (task_started today). The tool input's
  // run_in_background is unreliable: Claude may background a call that
  // omits it (2026-11-09 native captures).
  // A line without a task_id names no job. An unrecognized task_type is
  // not hcn's to guess at either: it emits nothing and records nothing.
  const id = typeof r.task_id === "string" && r.task_id !== "" ? r.task_id : null;
  if (id === null) return { events: [], state };
  const known = state.backgroundJobs.find((entry) => entry.id === id);
  let job: BackgroundJob | undefined;
  if (r.task_type !== undefined) {
    job = jobOfTaskType(r.task_type);
    if (job === undefined) return { events: [], state };
  }
  if (job === undefined) {
    // task_progress/task_updated/task_notification carry no task_type:
    // the job last seen for this id. Never seen, nothing to say.
    job = known?.job;
    if (job === undefined) return { events: [], state };
  }
  // The line's own boolean only: no later record for the job carries
  // the flag, and nothing is remembered for it.
  const backgrounded = typeof r.is_backgrounded === "boolean" ? r.is_backgrounded : undefined;
  const textOf = (value: unknown, key: string): { readonly [k: string]: string } =>
    typeof value === "string" && value !== "" ? { [key]: value } : {};
  const usage = asRecord(r.usage);
  const observation = {
    kind: "background",
    id,
    job,
    ...(backgrounded === undefined ? {} : { backgrounded }),
  } as const;
  const events: ContentEvent[] = [];
  // A line carrying task_type (re)names the job, and that alone
  // refreshes the entry, which lives until the terminal notification
  // supplies outputFile/summary.
  let jobs =
    r.task_type === undefined ? state.backgroundJobs : rememberJob(state.backgroundJobs, id, job);
  switch (r.subtype) {
    case "task_started":
      events.push({
        ...observation,
        state: "running",
        ...textOf(r.description, "description"),
        ...callIdOf(r.tool_use_id),
        ...textOf(r.subagent_type, "agent"),
      });
      break;
    case "task_progress":
      events.push({
        ...observation,
        state: "running",
        ...textOf(r.description, "detail"),
        ...(numberOr(usage?.tool_uses) !== undefined
          ? { toolUses: numberOr(usage?.tool_uses) }
          : {}),
        ...(numberOr(usage?.total_tokens) !== undefined
          ? { totalTokens: numberOr(usage?.total_tokens) }
          : {}),
        ...(numberOr(usage?.duration_ms) !== undefined
          ? { durationMs: numberOr(usage?.duration_ms) }
          : {}),
        ...callIdOf(r.tool_use_id),
        ...textOf(r.subagent_type, "agent"),
      });
      break;
    case "task_updated": {
      // Only a status patch says anything; any other status value (and no
      // patch at all) emits nothing rather than guessing a state.
      const patch = asRecord(r.patch);
      const stateOfPatch = patch === null ? undefined : stateOfTaskStatus(patch.status);
      if (stateOfPatch === undefined) return { events: [], state };
      events.push({ ...observation, state: stateOfPatch });
      break;
    }
    case "task_notification": {
      const stateOfStatus = stateOfTaskStatus(r.status);
      if (stateOfStatus === undefined) return { events: [], state };
      events.push({
        ...observation,
        state: stateOfStatus,
        ...textOf(r.output_file, "outputFile"),
        ...textOf(r.summary, "summary"),
        ...callIdOf(r.tool_use_id),
      });
      if (stateOfStatus !== "running") jobs = dropJob(jobs, id);
      break;
    }
  }
  return {
    events,
    state: jobs === state.backgroundJobs ? state : { ...state, backgroundJobs: jobs },
  };
};

const STATEFUL_READERS: Record<HarnessName, StatefulReader> = {
  claude: (r, state) =>
    claudeWithState(r, isClaudeReaderState(state) ? state : freshClaudeReaderState()),
  codex: stateless(codex),
  pi: stateless(pi),
  muse: stateless(muse),
  cursor: (r, state) =>
    cursorWithState(r, isCursorReaderState(state) ? state : freshCursorReaderState()),
  antigravity: stateless(antigravity),
  opencode: stateless(opencode),
  grok: (r, state) => grokWithState(r, isGrokReaderState(state) ? state : freshGrokReaderState()),
};

/** Stateful entry point: every harness returns { events, state }.
 * decode.ts is the one production call site; contentEventsOf below keeps
 * the array shape for stateless callers. */
export const contentEventsWithState = (
  harness: HarnessName,
  raw: unknown,
  state: ReaderState,
): { readonly events: ContentEvent[]; readonly state: ReaderState } => {
  const record = asRecord(raw);
  if (record === null) return { events: [], state };
  const decoded = STATEFUL_READERS[harness](record, state);
  // The turn-scoped usage of a result record needs the models attested
  // BEFORE this record: pass the prior state's turn models, not the
  // reader's new ones (which the result just cleared). `usageEventsOf`
  // reports the list and singles out `model` only when exactly one was
  // attested (review rounds 3 H1, 4 J1/J2). Grok tracks the same list over
  // its Claude-shaped assistant frames.
  const priorTurnModels =
    isClaudeReaderState(state) || isGrokReaderState(state) ? state.turnModels : undefined;
  return {
    events: [...decoded.events, ...usageEventsOf(harness, record, priorTurnModels)],
    state: decoded.state,
  };
};

export const contentEventsOf = (harness: HarnessName, raw: unknown): ContentEvent[] =>
  contentEventsWithState(harness, raw, freshReaderState(harness)).events;
