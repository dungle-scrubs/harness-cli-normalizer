/**
 * Pure validation and encoding for descriptor-declared persistent-session
 * input, and the decoding of the session records the runner cannot read
 * without harness knowledge. This module owns the wire records and their
 * field names (ADR 0005, RFC-02 change 4); the execution layer branches
 * on the closed kinds it returns and holds no field name of its own.
 */
import type {
  HarnessDescriptor,
  SessionDelivery,
  SessionInputContract,
  SessionInputKind,
} from "../knowledge/descriptor.js";
import { SESSION_INPUT_KINDS } from "../knowledge/descriptor.js";
import {
  CURSOR_SDK_TURN_END,
  cursorSdkWireKindOf,
  encodeCursorSdkAbort,
  encodeCursorSdkOpen,
  encodeCursorSdkPrompt,
} from "./cursor-sdk.js";
import { decodePiExtensionDialog, decodePiStructuredQuestion } from "./pi-extension-dialogs.js";
import {
  decodeClaudePermissionRequest,
  type SessionApprovalProposal,
} from "./session-approvals.js";
import {
  acpSettingsAnswerOf,
  claudeSettingsAnswerOf,
  type PiModelEntry,
  type PiStateAnswer,
  parseSettingsId,
  piCatalogOf,
  piSettingsAnswerOf,
  piStateOf,
} from "./session-settings.js";
import { asRecord, readPath } from "./shape.js";

export type SessionInputIssue =
  | "missing-session-input-contract"
  | "unsupported-session-input-kind"
  | "unsupported-delivery"
  | "unsupported-interrupt"
  | "unsupported-stop-background";

export class SessionInputRefusalError extends Error {
  constructor(readonly issue: SessionInputIssue) {
    super(`session input refused: ${issue}`);
    this.name = "SessionInputRefusalError";
  }
}

/** The marker ids hcn stamps on the rpc commands it writes, so their
 * responses cannot be confused with anything user-visible. */
export const IDENTITY_PROBE_ID = "hcn-identity";
export const SEND_ID = "hcn-send";
export const SEND_ID_PREFIX = `${SEND_ID}:`;
/** The JSON-RPC request id of the initialize handshake line, written
 * before the identity probe on a codex session. Its response carries
 * nothing hcn needs; the marker keeps it recognizable. */
export const INITIALIZE_ID = "hcn-initialize";
/** Issue #426: the marker prefix of a native interrupt command. The suffix
 * is the runner's internal correlation token, never a caller id. */
const INTERRUPT_ID_PREFIX = "hcn-interrupt:";
/** The marker prefix of a native stop-background request, same discipline. */
const STOP_BACKGROUND_ID_PREFIX = "hcn-stop-background:";

export interface SessionInputEncodingOptions {
  readonly busy: boolean;
  readonly id: string;
  readonly delivery?: SessionDelivery;
  /** Claude: the native message uuid stamped on an explicitly delivered
   * user frame, so turn records naming it correlate back to this input. */
  readonly uuid?: string;
  /** Codex requests carry the minted thread session id. */
  readonly sessionId?: string;
  /** Codex steer precondition: the tracked id of the currently running
   * native turn. A mismatch fails the request server-side, which is the
   * rejected disposition. */
  readonly activeTurnId?: string;
}

const isSessionInputKind = (value: unknown): value is SessionInputKind =>
  SESSION_INPUT_KINDS.some((kind) => kind === value);

export const resolveSessionInput = (harness: HarnessDescriptor): SessionInputContract => {
  const sessionMode = asRecord(harness.sessionMode);
  const input = asRecord(sessionMode?.input);
  if (input === null || !("kind" in input)) {
    throw new SessionInputRefusalError("missing-session-input-contract");
  }
  if (!isSessionInputKind(input.kind)) {
    throw new SessionInputRefusalError("unsupported-session-input-kind");
  }
  return { kind: input.kind };
};

export const encodeSessionInput = (
  input: SessionInputContract,
  text: string,
  options?: SessionInputEncodingOptions,
): string => {
  switch (input.kind) {
    case "claude-sdk-user-message":
      return `${JSON.stringify({
        type: "user",
        message: { role: "user", content: [{ type: "text", text }] },
        ...(options?.delivery === undefined
          ? {}
          : { priority: options.delivery === "queue" ? "later" : "next" }),
        ...(options?.uuid === undefined ? {} : { uuid: options.uuid }),
      })}\n`;
    case "pi-rpc-prompt":
      return `${JSON.stringify({
        id: options === undefined ? SEND_ID : `${SEND_ID_PREFIX}${options.id}`,
        message: text,
        ...(options?.delivery === "queue"
          ? { streamingBehavior: "followUp" }
          : options?.delivery === "steer" || options?.busy === true
            ? { streamingBehavior: "steer" }
            : {}),
        type: "prompt",
      })}\n`;
    case "antigravity-stream-user":
      if (options?.delivery !== undefined)
        throw new SessionInputRefusalError("unsupported-delivery");
      return `${JSON.stringify({ event: "user", message: { content: text } })}\n`;
    case "codex-jsonrpc": {
      if (options?.delivery === "queue") throw new SessionInputRefusalError("unsupported-delivery");
      // One JSON-RPC request line per send. Idle: turn/start opens the
      // native turn. Busy: turn/steer injects into the RUNNING turn under
      // the expectedTurnId precondition (verified 0.159.2: accepted with
      // {turnId} on match; -32600 on mismatch). The request id carries the
      // hcn send id so the response settles the disposition.
      const threadId = options?.sessionId ?? "";
      return `${JSON.stringify({
        jsonrpc: "2.0",
        id: options === undefined ? SEND_ID : `${SEND_ID_PREFIX}${options.id}`,
        method: options?.busy === true ? "turn/steer" : "turn/start",
        params:
          options?.busy === true
            ? {
                threadId,
                expectedTurnId: options.activeTurnId ?? "",
                input: [{ text, type: "text" }],
              }
            : {
                threadId,
                input: [{ text, type: "text" }],
              },
      })}\n`;
    }
    case "cursor-sdk": {
      // Issue #440: no explicit delivery modes - a busy Agent.send is
      // rejected natively and forwarded as that rejection, never queued.
      if (options?.delivery !== undefined)
        throw new SessionInputRefusalError("unsupported-delivery");
      return encodeCursorSdkPrompt(
        options === undefined ? SEND_ID : `${SEND_ID_PREFIX}${options.id}`,
        text,
      );
    }
    case "acp-jsonrpc": {
      // ACP (grok agent stdio): one session/prompt request line per send,
      // the prompt as a text content block. The JSON-Rpc response ENDS the
      // turn (stopReason), so the send's native receipt is that response.
      // A busy send is the same request - ACP defines no steer mechanism
      // - and no explicit delivery mode
      // is verified, so one refuses.
      if (options?.delivery !== undefined)
        throw new SessionInputRefusalError("unsupported-delivery");
      return `${JSON.stringify({
        jsonrpc: "2.0",
        id: options === undefined ? SEND_ID : `${SEND_ID_PREFIX}${options.id}`,
        method: "session/prompt",
        params: {
          sessionId: options?.sessionId ?? "",
          prompt: [{ type: "text", text }],
        },
      })}\n`;
    }
  }
};

/** Issue #426: the native command that requests cancellation of the active
 * turn, correlated by the runner's internal token. Pi rpc writes `abort`;
 * claude (issue #429) writes an `interrupt` control request without
 * `cancel_queued`, so queued inputs stay with the harness; the cursor SDK
 * worker (issue #440) writes its private abort line, which the worker
 * answers with a receipt and then settles with a native cancelled turn
 * end or an explicit cancellation of deferred input before any run exists.
 * ACP (grok) writes the `session/cancel` NOTIFICATION - no response ever
 * names the token, so the interrupt settles on the target turn's own
 * settlement (the prompt response's `cancelled` stopReason), never on
 * acceptance alone. Every other kind refuses. */
export const encodeSessionInterrupt = (
  input: SessionInputContract,
  token: string,
  opts?: { readonly sessionId?: string },
): string => {
  const id = `${INTERRUPT_ID_PREFIX}${token}`;
  switch (input.kind) {
    case "pi-rpc-prompt":
      return `${JSON.stringify({ id, type: "abort" })}\n`;
    case "claude-sdk-user-message":
      return `${JSON.stringify({
        type: "control_request",
        request_id: id,
        request: { subtype: "interrupt" },
      })}\n`;
    case "cursor-sdk":
      return encodeCursorSdkAbort(id);
    case "acp-jsonrpc":
      return `${JSON.stringify({
        jsonrpc: "2.0",
        method: "session/cancel",
        params: { sessionId: opts?.sessionId ?? "" },
      })}\n`;
    default:
      throw new SessionInputRefusalError("unsupported-interrupt");
  }
};

/** The native command that stops one background job, correlated by the
 * runner's internal token and naming the job by the id its `background`
 * events carry (claude's `task_id`). Claude writes the `stop_task` control
 * request (verified 2.1.319); every other kind refuses. The answer says
 * only whether the request was accepted - the job's own end arrives on
 * the stream as a `background` event, never claimed by the receipt. */
export const encodeSessionStopBackground = (
  input: SessionInputContract,
  token: string,
  job: string,
): string => {
  const id = `${STOP_BACKGROUND_ID_PREFIX}${token}`;
  switch (input.kind) {
    case "claude-sdk-user-message":
      return `${JSON.stringify({
        type: "control_request",
        request_id: id,
        request: { subtype: "stop_task", task_id: job },
      })}\n`;
    default:
      throw new SessionInputRefusalError("unsupported-stop-background");
  }
};

const isClaudeSessionInput = (
  kind: SessionInputKind | undefined,
): kind is "claude-sdk-user-message" => kind === "claude-sdk-user-message";

/** Issue #429: kinds whose interrupt support is a fact about the running
 * process, not the descriptor alone. Claude advertises it per process
 * (`interrupt_receipt_v1` in system/init `capabilities`), so the runner
 * reports interrupt unsupported until a record says otherwise. */
export const requiresInterruptAdvertisement = (kind: SessionInputKind): boolean =>
  isClaudeSessionInput(kind);

/** Issue #429: what a record says about the process's interrupt support:
 * null when it says nothing (anything but a claude system/init record),
 * else whether its capability list names `interrupt_receipt_v1`. A missing
 * or malformed list grants nothing. */
export const readInterruptAdvertisement = (
  h: HarnessDescriptor,
  parsed: Record<string, unknown>,
): boolean | null => {
  if (h.sessionMode === null || !requiresInterruptAdvertisement(h.sessionMode.input.kind))
    return null;
  if (parsed.type !== "system" || parsed.subtype !== "init") return null;
  const capabilities = parsed.capabilities;
  return (
    Array.isArray(capabilities) &&
    capabilities.every((capability) => typeof capability === "string") &&
    capabilities.includes("interrupt_receipt_v1")
  );
};

/** Issue #426: the native message uuids a claude record names as the
 * inputs it answers (`user_message_uuids`, else `user_message_uuid`).
 * Turn-level records carry them (system init/status, the first
 * message_start and assistant frames, result); inner frames and background
 * task output omit them, which reads as an empty list. */
export const readInputUuids = (
  h: HarnessDescriptor,
  parsed: Record<string, unknown>,
): readonly string[] => {
  if (!isClaudeSessionInput(h.sessionMode?.input.kind)) return [];
  const many = parsed.user_message_uuids;
  if (Array.isArray(many)) return many.filter((u): u is string => typeof u === "string");
  return typeof parsed.user_message_uuid === "string" ? [parsed.user_message_uuid] : [];
};

/** What one spawn must write to learn the session id, or null when the
 * harness announces identity on its stream unprompted. pi rpc is
 * identity-silent at startup (spike fixtures); the response echoes the
 * marker id. Codex app-server is
 * silent AND needs a handshake: the probe is two JSON-RPC lines,
 * `initialize` (required before any other request - verified 0.159.2:
 * everything else fails with -32600 "Not initialized") then the thread
 * open named by the descriptor's identityProbe.command - thread/start for
 * a fresh session, thread/resume with the requested id when isResume. */
export const encodeIdentityProbe = (
  h: HarnessDescriptor,
  opts?: {
    readonly sessionId?: string;
    readonly isResume?: boolean;
    readonly model?: string;
    readonly effort?: string;
    readonly clientVersion?: string;
    /** Issue #521: the setting-source selection a cursor-sdk open line
     * carries; every other input kind ignores it. */
    readonly settingSources?: readonly string[];
    /** ACP: the working directory the session/new (or session/resume)
     * request opens the session on - the protocol's cwd, which the ACP
     * spec binds the session to regardless of where the agent process
     * was spawned. Every other input kind ignores it. */
    readonly cwd?: string;
  },
): string | null => {
  const mode = h.sessionMode;
  if (mode === null || mode.identityProbe === null) return null;
  if (mode.input.kind === "pi-rpc-prompt")
    return `${JSON.stringify({ id: IDENTITY_PROBE_ID, type: mode.identityProbe.command })}\n`;
  if (mode.input.kind === "cursor-sdk")
    return encodeCursorSdkIdentityProbe({
      ...(opts?.sessionId !== undefined ? { sessionId: opts.sessionId } : {}),
      ...(opts?.isResume !== undefined ? { isResume: opts.isResume } : {}),
      ...(opts?.model !== undefined ? { model: opts.model } : {}),
      ...(opts?.effort !== undefined ? { effort: opts.effort } : {}),
      ...(opts?.settingSources !== undefined ? { settingSources: opts.settingSources } : {}),
    });
  if (mode.input.kind === "acp-jsonrpc") {
    // The ACP open sequence: the initialize handshake (no fs or terminal
    // client capabilities are advertised - hcn implements neither), then
    // the session open - session/new for a fresh session, session/resume
    // with the caller's id for a resume. Only session/new returns an id.
    const initialize = `${JSON.stringify({
      jsonrpc: "2.0",
      id: INITIALIZE_ID,
      method: "initialize",
      params: {
        protocolVersion: 1,
        clientCapabilities: {},
        clientInfo: { name: "hcn", version: opts?.clientVersion ?? "0" },
      },
    })}\n`;
    const open =
      opts?.isResume === true
        ? {
            jsonrpc: "2.0",
            id: IDENTITY_PROBE_ID,
            method: "session/resume",
            params: { sessionId: opts?.sessionId ?? "", cwd: opts?.cwd ?? "", mcpServers: [] },
          }
        : {
            jsonrpc: "2.0",
            id: IDENTITY_PROBE_ID,
            method: mode.identityProbe.command,
            params: { cwd: opts?.cwd ?? "", mcpServers: [] },
          };
    return `${initialize}${JSON.stringify(open)}\n`;
  }
  if (mode.input.kind !== "codex-jsonrpc") return null;
  const initialize = `${JSON.stringify({
    jsonrpc: "2.0",
    id: INITIALIZE_ID,
    method: "initialize",
    params: {
      clientInfo: { name: "hcn", version: opts?.clientVersion ?? "0" },
    },
  })}\n`;
  const open =
    opts?.isResume === true
      ? {
          jsonrpc: "2.0",
          id: IDENTITY_PROBE_ID,
          method: "thread/resume",
          params: { threadId: opts?.sessionId ?? "" },
        }
      : {
          jsonrpc: "2.0",
          id: IDENTITY_PROBE_ID,
          method: mode.identityProbe.command,
          params: {},
        };
  return `${initialize}${JSON.stringify(open)}\n`;
};

/** Issue #440: the cursor-sdk open line - the identity probe and the
 * worker's whole spawn configuration in one record. The session surface
 * takes no access options, so its open line adds no hcn tool restriction.
 * The SDK owns the native toolset and sandbox defaults. The explicit effort word
 * rides alongside the resolved model slug for the same reason it does on
 * a one-shot open: a tier the CLI grammar folds onto the bare slug would
 * otherwise run at the catalog's own default. Issue #521: the setting-source
 * selection rides here too. `project` alone registers no user-level hooks;
 * skills still load. A ~/.cursor/rules file loaded under neither scope;
 * account-level User Rules are untested. */
export const encodeCursorSdkIdentityProbe = (opts?: {
  readonly sessionId?: string;
  readonly isResume?: boolean;
  readonly model?: string;
  readonly effort?: string;
  readonly settingSources?: readonly string[];
}): string => {
  return encodeCursorSdkOpen({
    id: IDENTITY_PROBE_ID,
    ...(opts?.isResume === true && opts.sessionId !== undefined ? { resume: opts.sessionId } : {}),
    ...(opts?.model !== undefined ? { model: opts.model } : {}),
    ...(opts?.effort !== undefined ? { effort: opts.effort } : {}),
    ...(opts?.settingSources !== undefined ? { settingSources: opts.settingSources } : {}),
  });
};

/** Kinds whose send requests are answered by a native receipt the runner
 * can correlate (pi rpc responses; codex JSON-RPC responses; the cursor
 * SDK worker's receipt lines, which settle when Agent.send resolves; the
 * ACP prompt response, which arrives when the turn ends). The runner
 * settles the send's disposition on that receipt. */
export const hasNativeReceipts = (kind: SessionInputKind): boolean =>
  kind === "pi-rpc-prompt" ||
  kind === "codex-jsonrpc" ||
  kind === "cursor-sdk" ||
  kind === "acp-jsonrpc";

/** Kinds whose interrupt command is ANSWERED by the harness (pi's abort
 * response, claude's interrupt control_response, the cursor worker's
 * abort receipt). ACP's session/cancel is a notification with no
 * response ever naming the token, so an interrupt there settles on the
 * target turn's own settlement instead - acceptance is never read as
 * cancellation. */
export const hasInterruptReceipt = (kind: SessionInputKind): boolean =>
  kind === "pi-rpc-prompt" || kind === "claude-sdk-user-message" || kind === "cursor-sdk";

/** Issue #426: kinds whose turn records name the native message uuids of
 * the inputs they answer (claude `user_message_uuids`). The runner stamps
 * a uuid on every frame and opens a queued input's turn on a record naming
 * it; a turn record naming none is output no input opened. */
export const correlatesByInputUuid = (kind: SessionInputKind): boolean =>
  isClaudeSessionInput(kind);

/** Issue #426: kinds where a written prompt can produce no run at all (pi
 * `handled`: an extension consumed it; cursor-sdk: the native busy
 * rejection can beat the run output). The runner publishes such a turn
 * only on run evidence: a started receipt, run output, or a settlement. */
export const publishesTurnOnRunEvidence = (kind: SessionInputKind): boolean =>
  kind === "pi-rpc-prompt" || kind === "cursor-sdk";

/** What one parsed stdout record means to a session, as a closed kind. */
export type SessionRecord =
  /** The identity probe answered with the session id. */
  | { readonly kind: "identity"; readonly sessionId: string }
  /** The identity probe answered without an id - surfaced, never silent. */
  | { readonly kind: "probe-failed"; readonly message: string }
  /** A correlated rpc command was accepted by the harness. `inputId` is the
   * correlation id the runner wrote after the send marker (its per-command
   * token), not necessarily a caller id. `nativeTurnId`
   * is present when the response names the turn it started or steered
   * into (codex turn/start {turn.id}, turn/steer {turnId}); the runner
   * tracks it as the steer precondition for the next mid-turn send. */
  | {
      readonly inputId: string;
      readonly kind: "command-accepted";
      readonly nativeTurnId?: string;
      /** pi prompt receipts name what the harness did with the input:
       * `started` a new run, `queued` joined the active run, `handled`
       * consumed it with no run (an extension command). Absent on receipts
       * that carry no disposition. */
      readonly nativeDisposition?: NativeInputDisposition;
    }
  /** Issue #426: the native interrupt command was answered. Acceptance is
   * not confirmation; the settlement record says whether a run aborted. */
  | {
      readonly kind: "interrupt-answered";
      readonly token: string;
      readonly accepted: boolean;
      /** The worker explicitly had no cancellation target. */
      readonly inactive?: true;
    }
  /** The native stop-background request was answered. `ok` says only that
   * the harness accepted the stop request; the job's own end arrives as a
   * `background` event. */
  | { readonly kind: "stop-background-answered"; readonly token: string; readonly ok: boolean }
  /** A deferred input cancelled before any native run existed. */
  | { readonly kind: "command-cancelled"; readonly inputId: string }
  /** An rpc command hcn wrote was refused by the harness. */
  | { readonly inputId?: string; readonly kind: "command-failed"; readonly message: string }
  /** Protocol bookkeeping with nothing to surface. */
  | { readonly kind: "ignored" }
  /** Issue #454/#455: claude asked the host about a tool use
   * (`can_use_tool` under --permission-prompt-tool stdio). The proposal
   * is fully normalized; the runner forwards it as an approval-request
   * event when the session was opened with --native-approvals.
   *
   * Issue #469: pi raises an extension UI `select` dialog the same way.
   * `timeoutMs` is the dialog's own timeout, when it carries one: pi
   * resolves such a dialog itself when it expires. */
  | {
      readonly kind: "approval-request";
      readonly requestId: string;
      readonly proposal: SessionApprovalProposal;
      readonly timeoutMs?: number;
    }
  /** Issue #454: claude cancelled a permission request itself (an
   * interrupt while it waited); the request loses its answer right. */
  | { readonly kind: "approval-cancelled"; readonly requestId: string }
  /** Issue #470: a pi extension raised hcn's marked structured question
   * with a prefill hcn cannot read. The dialog is not forwarded and
   * nothing is written; the runner reports it as an error event so the
   * host sees why nothing arrived. */
  | { readonly kind: "approval-invalid"; readonly requestId: string; readonly message: string }
  /** Issue #456: the harness answered a settings command hcn wrote
   * (`set_model` / `apply_flag_settings` on claude; `set_model` /
   * `set_thinking_level` / `get_available_models` / `get_state` on pi;
   * `session/set_config_option` on ACP). `model` is the native
   * confirmation where the harness returns one, `models` is pi's catalog
   * answer, `state` pi's effective-state readback; else absent. */
  | {
      readonly kind: "settings-answered";
      readonly token: string;
      readonly part: "model" | "effort" | "catalog" | "state";
      readonly ok: boolean;
      readonly model?: string;
      readonly effort?: string;
      readonly models?: readonly PiModelEntry[];
      readonly state?: PiStateAnswer;
    }
  /** A JSON-Rpc REQUEST the agent sent to its client (ACP:
   * session/request_permission, or any method hcn does not implement).
   * The runner must answer or the agent hangs; `response` is the complete
   * reply line to write - cancelled for a permission request, -32601 for
   * an unknown method. */
  | {
      readonly kind: "agent-request";
      readonly method: string;
      readonly response: string;
    }
  /** The record that delimits a turn, with the harness's own error flag.
   * `aborted` is present when the harness reports the run was cancelled
   * (pi agent_settled.aborted true, claude result terminal_reason
   * aborted_streaming or aborted_tools). `inputId` is present when the
   * delimiter IS the native receipt of the send that opened the turn
   * (ACP: the prompt's JSON-Rpc response both settles the send and ends
   * the turn); the runner settles that send's disposition from it. */
  | {
      readonly kind: "turn-end";
      readonly isError: boolean;
      readonly aborted?: true;
      readonly inputId?: string;
    }
  /** Anything else: content for the stream decoder. */
  | { readonly kind: "content" };

export type NativeInputDisposition = "started" | "queued" | "handled";

const nativeDispositionOf = (data: unknown): NativeInputDisposition | undefined => {
  const disposition = asRecord(data)?.disposition;
  return disposition === "started" || disposition === "queued" || disposition === "handled"
    ? disposition
    : undefined;
};

const matchesTurnEnd = (
  record: Record<string, unknown>,
  spec: Readonly<Record<string, string>>,
): boolean => Object.entries(spec).every(([key, expected]) => record[key] === expected);

/** The error text of one JSON-Rpc error response, with the provider detail
 * grok nests in error.data.message (the weekly-limit wall travels there) so
 * the wall matchers read the same wording the one-shot lane sees. */
const jsonrpcErrorMessage = (parsed: Record<string, unknown>): string => {
  const error = asRecord(parsed.error);
  if (error === null || typeof error.message !== "string")
    return `jsonrpc request failed: ${JSON.stringify(parsed)}`;
  const data = asRecord(error.data);
  const detail =
    typeof data?.message === "string" && data.message !== "" ? `: ${data.message}` : "";
  return `jsonrpc request failed: ${JSON.stringify(parsed.id)} - ${error.message}${detail}`;
};

const agentRequestResponse = (parsed: Record<string, unknown>): string => {
  const reply = (result: unknown): string =>
    `${JSON.stringify({ jsonrpc: "2.0", id: parsed.id, result })}\n`;
  if (parsed.method === "session/request_permission")
    return reply({ outcome: { outcome: "cancelled" } });
  return `${JSON.stringify({
    jsonrpc: "2.0",
    id: parsed.id,
    error: { code: -32601, message: "Method not found" },
  })}\n`;
};

/** ACP stop reasons grok itself treats as failures. Grok's result records
 * map end_turn, refusal and max_tokens to SUCCESS shapes (a refused or
 * token-capped turn is success-shaped, exit 0), and cancelled is a
 * cancellation, not an error; the request cap (`max_turn_requests`) is
 * error-shaped, and an unrecognized stop reason is not a success either -
 * grok's own docs say so. Exported for the content reader, which surfaces
 * an error-shaped stop reason as the turn's terminal error. */
const ACP_SUCCESS_STOP_REASONS: ReadonlySet<string> = new Set([
  "end_turn",
  "refusal",
  "max_tokens",
]);

export const acpStopReasonIsError = (stopReason: unknown): boolean =>
  stopReason === "cancelled"
    ? false
    : typeof stopReason !== "string" ||
      stopReason === "" ||
      !ACP_SUCCESS_STOP_REASONS.has(stopReason);

const decodeAcpRecord = (
  parsed: Record<string, unknown>,
  mode: NonNullable<HarnessDescriptor["sessionMode"]>,
  resumeId?: string,
): SessionRecord => {
  const method = typeof parsed.method === "string" ? parsed.method : undefined;
  // An agent-to-client REQUEST (method + id): answered here, never routed
  // to the content reader (the agent waits for the reply).
  if (method !== undefined && "id" in parsed) {
    return { kind: "agent-request", method, response: agentRequestResponse(parsed) };
  }
  // Notifications: only session/update carries content (message chunks,
  // tool calls, plans, usage); grok's _x.ai/* bookkeeping and any other
  // extension notification are ignored - nothing hcn normalizes rides
  // them in the captured evidence.
  if (method !== undefined)
    return method === "session/update" ? { kind: "content" } : { kind: "ignored" };
  // Responses, correlated by the id hcn wrote.
  const id = typeof parsed.id === "string" ? parsed.id : undefined;
  if (id === INITIALIZE_ID && asRecord(parsed.error) !== null)
    return { kind: "probe-failed", message: jsonrpcErrorMessage(parsed) };
  if (id === undefined || id === INITIALIZE_ID) return { kind: "ignored" };
  if (id === IDENTITY_PROBE_ID) {
    if (asRecord(parsed.error) !== null)
      return { kind: "probe-failed", message: jsonrpcErrorMessage(parsed) };
    // ACP resume confirms the existing session without minting another id.
    if (resumeId !== undefined && asRecord(parsed.result) !== null)
      return { kind: "identity", sessionId: resumeId };
    const probe = mode.identityProbe;
    const announced = probe === null ? undefined : readPath(parsed, probe.responseIdField);
    return typeof announced === "string" && announced !== ""
      ? { kind: "identity", sessionId: announced }
      : { kind: "probe-failed", message: "session open response carried no session id" };
  }
  if (asRecord(parsed.error) !== null) {
    const named = parseSettingsId(id);
    if (named !== null)
      return { kind: "settings-answered", token: named.token, part: named.part, ok: false };
    const inputId = id.startsWith(SEND_ID_PREFIX) ? id.slice(SEND_ID_PREFIX.length) : undefined;
    return {
      ...(inputId === undefined ? {} : { inputId }),
      kind: "command-failed",
      message: jsonrpcErrorMessage(parsed),
    };
  }
  const named = parseSettingsId(id);
  if (named !== null) {
    const answer = acpSettingsAnswerOf(parsed, named.part);
    if (answer === null) return { kind: "ignored" };
    return {
      kind: "settings-answered",
      token: named.token,
      part: named.part,
      ...answer,
    };
  }
  const inputId = id.startsWith(SEND_ID_PREFIX) ? id.slice(SEND_ID_PREFIX.length) : undefined;
  if (inputId === undefined) return { kind: "ignored" };
  // The prompt response: both the turn delimiter and the send's receipt.
  const stopReason = asRecord(parsed.result)?.stopReason;
  if (stopReason === "cancelled")
    return { kind: "turn-end", isError: false, aborted: true, inputId };
  return { kind: "turn-end", isError: acpStopReasonIsError(stopReason), inputId };
};

export const decodeSessionRecord = (
  h: HarnessDescriptor,
  parsed: Record<string, unknown>,
  opts?: { readonly resumeId?: string },
): SessionRecord => {
  const mode = h.sessionMode;
  if (mode === null) return { kind: "content" };
  if (mode.input.kind === "acp-jsonrpc") return decodeAcpRecord(parsed, mode, opts?.resumeId);
  if (mode.input.kind === "codex-jsonrpc") {
    // JSON-RPC responses carry an id; notifications carry a method.
    if (parsed.method !== undefined) {
      if (
        typeof parsed.method === "string" &&
        matchesTurnEnd(parsed, { method: mode.turnEnd.method ?? "" })
      ) {
        // turn/completed delimits the turn; params.turn.status is the
        // harness's own verdict ("completed" | "interrupted" | "failed" |
        // "inProgress").
        const params = asRecord(parsed.params);
        const turn = asRecord(params?.turn);
        const status = turn === null ? undefined : turn.status;
        return {
          kind: "turn-end",
          isError: status === "failed" || status === "interrupted",
        };
      }
      // Every other notification is content (or protocol bookkeeping the
      // content reader drops).
      return { kind: "content" };
    }
    const inputId =
      typeof parsed.id === "string" && parsed.id.startsWith(SEND_ID_PREFIX)
        ? parsed.id.slice(SEND_ID_PREFIX.length)
        : undefined;
    const error = asRecord(parsed.error);
    if (error !== null) {
      const message =
        typeof error.message === "string"
          ? `jsonrpc request failed: ${JSON.stringify(parsed.id)} - ${error.message}`
          : `jsonrpc request failed: ${JSON.stringify(error)}`;
      if (parsed.id === IDENTITY_PROBE_ID) return { kind: "probe-failed", message };
      return {
        ...(inputId === undefined ? {} : { inputId }),
        kind: "command-failed",
        message,
      };
    }
    if (parsed.id === IDENTITY_PROBE_ID) {
      const probe = mode.identityProbe;
      const announced = probe === null ? undefined : readPath(parsed, probe.responseIdField);
      return typeof announced === "string" && announced !== ""
        ? { kind: "identity", sessionId: announced }
        : { kind: "probe-failed", message: "thread open response carried no thread id" };
    }
    if (inputId !== undefined) {
      // turn/start answers {turn:{id,...}}; turn/steer answers {turnId}.
      const result = asRecord(parsed.result);
      const turn = asRecord(result?.turn);
      const nativeTurnId =
        typeof result?.turnId === "string"
          ? result.turnId
          : typeof turn?.id === "string"
            ? turn.id
            : undefined;
      return {
        inputId,
        kind: "command-accepted",
        ...(nativeTurnId === undefined ? {} : { nativeTurnId }),
      };
    }
    // The initialize response (and any other uncorrelated response).
    return { kind: "ignored" };
  }
  if (mode.input.kind === "cursor-sdk") {
    // The private worker wire (issue #440). Every record carries the `hcn`
    // discriminator; the field names live in interpretation/cursor-sdk.ts.
    const wire = cursorSdkWireKindOf(parsed);
    if (wire === null) return { kind: "ignored" };
    if (wire === "opened" && parsed.id === IDENTITY_PROBE_ID) {
      const probe = mode.identityProbe;
      const announced = probe === null ? undefined : readPath(parsed, probe.responseIdField);
      return typeof announced === "string" && announced !== ""
        ? { kind: "identity", sessionId: announced }
        : { kind: "probe-failed", message: "cursor SDK worker announced no agent id" };
    }
    if (wire === "open-failed") {
      const message =
        typeof parsed.message === "string" && parsed.message !== ""
          ? parsed.message
          : "cursor SDK agent failed to open";
      return { kind: "probe-failed", message };
    }
    if (wire === "abort-receipt" && typeof parsed.id === "string") {
      if (!parsed.id.startsWith(INTERRUPT_ID_PREFIX)) return { kind: "ignored" };
      return {
        kind: "interrupt-answered",
        token: parsed.id.slice(INTERRUPT_ID_PREFIX.length),
        accepted: parsed.accepted === true,
        ...(parsed.accepted !== true && parsed.idle === true ? { inactive: true } : {}),
      };
    }
    if (wire === "receipt" || wire === "send-failed" || wire === "send-cancelled") {
      const inputId =
        typeof parsed.id === "string" && parsed.id.startsWith(SEND_ID_PREFIX)
          ? parsed.id.slice(SEND_ID_PREFIX.length)
          : undefined;
      if (wire === "send-cancelled") {
        return inputId === undefined ? { kind: "ignored" } : { kind: "command-cancelled", inputId };
      }
      if (wire === "receipt") {
        return inputId === undefined
          ? { kind: "ignored" }
          : { inputId, kind: "command-accepted", nativeDisposition: "started" };
      }
      const message =
        typeof parsed.message === "string" && parsed.message !== ""
          ? parsed.message
          : "cursor SDK send failed";
      return {
        ...(inputId === undefined ? {} : { inputId }),
        kind: "command-failed",
        message,
      };
    }
    if (matchesTurnEnd(parsed, CURSOR_SDK_TURN_END)) {
      // The worker's terminal record for one Run: status comes from
      // Run.wait, never an assistant-text heuristic. `cancelled` is the
      // native cancellation receipt an accepted interrupt settles on.
      const status = parsed.status;
      return status === "cancelled"
        ? { kind: "turn-end", isError: false, aborted: true }
        : {
            kind: "turn-end",
            isError: status === "error",
          };
    }
    return { kind: "content" };
  }
  if (mode.input.kind === "pi-rpc-prompt" && parsed.type === "response") {
    const probe = mode.identityProbe;
    if (
      probe !== null &&
      parsed.id === IDENTITY_PROBE_ID &&
      parsed.command === probe.command &&
      parsed.success === true
    ) {
      const announced = readPath(parsed, probe.responseIdField);
      return typeof announced === "string"
        ? { kind: "identity", sessionId: announced }
        : { kind: "probe-failed", message: "identity probe response carried no sessionId" };
    }
    if (
      typeof parsed.id === "string" &&
      parsed.id.startsWith(INTERRUPT_ID_PREFIX) &&
      parsed.command === "abort"
    ) {
      const token = parsed.id.slice(INTERRUPT_ID_PREFIX.length);
      return parsed.success === true
        ? { kind: "interrupt-answered", token, accepted: true }
        : {
            kind: "interrupt-answered",
            token,
            accepted: false,
          };
    }
    // Issue #456: the answer to a settings rpc command hcn wrote. The
    // command must be the one the id's part names - a thinking response
    // to a model id settles nothing.
    if (typeof parsed.id === "string") {
      const named = parseSettingsId(parsed.id);
      if (named !== null) {
        const answer = piSettingsAnswerOf(parsed, named.part);
        if (answer === null) return { kind: "ignored" };
        if (named.part === "catalog") {
          return {
            kind: "settings-answered",
            token: named.token,
            part: named.part,
            ok: answer.ok,
            models: piCatalogOf(parsed),
          };
        }
        if (named.part === "state") {
          return {
            kind: "settings-answered",
            token: named.token,
            part: named.part,
            ok: answer.ok,
            state: piStateOf(parsed),
          };
        }
        return {
          kind: "settings-answered",
          token: named.token,
          part: named.part,
          ok: answer.ok,
          ...(answer.model !== undefined ? { model: answer.model } : {}),
        };
      }
    }
    const inputId =
      typeof parsed.id === "string" && parsed.id.startsWith(SEND_ID_PREFIX)
        ? parsed.id.slice(SEND_ID_PREFIX.length)
        : undefined;
    if (parsed.command === "prompt" && parsed.success === true && inputId !== undefined) {
      const nativeDisposition = nativeDispositionOf(parsed.data);
      return {
        inputId,
        kind: "command-accepted",
        ...(nativeDisposition === undefined ? {} : { nativeDisposition }),
      };
    }
    // A failed command is a surfaced error, never a silent drop.
    if (parsed.success === false) {
      return {
        ...(inputId === undefined ? {} : { inputId }),
        kind: "command-failed",
        message: `rpc command failed: ${JSON.stringify(parsed.command)} - ${JSON.stringify(parsed.error ?? "unknown error")}`,
      };
    }
    return { kind: "ignored" };
  }
  if (mode.input.kind === "pi-rpc-prompt" && parsed.type === "extension_ui_request") {
    // Issue #469: pi raised an extension UI dialog. Only the dialog
    // methods the descriptor's channel names are forwarded; every other
    // extension UI record (the other dialog methods and the
    // fire-and-forget ones) stays on the content path, exactly as it read
    // before this channel existed.
    const channel = mode.controls.approvals;
    const dialogs = channel?.kind === "pi-extension-ui" ? channel.dialogs : [];
    // Issue #470: hcn's own structured question format - a marked
    // `editor` dialog whose prefill is the question JSON. It is read
    // before the plain dialogs, and an unmarked editor stays ignored.
    const structured = channel?.kind === "pi-extension-ui" ? channel.structuredQuestion : undefined;
    if (structured !== undefined) {
      const decodedQuestion = decodePiStructuredQuestion(parsed, structured);
      if (decodedQuestion !== null) {
        if (decodedQuestion.kind === "invalid") {
          return {
            kind: "approval-invalid",
            requestId: decodedQuestion.requestId,
            message: decodedQuestion.message,
          };
        }
        return {
          kind: "approval-request",
          requestId: decodedQuestion.dialog.requestId,
          proposal: decodedQuestion.dialog.proposal,
          ...(decodedQuestion.dialog.timeoutMs === undefined
            ? {}
            : { timeoutMs: decodedQuestion.dialog.timeoutMs }),
        };
      }
    }
    const decoded = decodePiExtensionDialog(parsed, dialogs);
    if (decoded === null) return { kind: "content" };
    return {
      kind: "approval-request",
      requestId: decoded.requestId,
      proposal: decoded.proposal,
      ...(decoded.timeoutMs === undefined ? {} : { timeoutMs: decoded.timeoutMs }),
    };
  }
  if (isClaudeSessionInput(mode.input.kind) && parsed.type === "control_request") {
    // Issue #454/#455: a permission-gated tool use the child asks the host
    // about (`can_use_tool`). Other control requests the child might send
    // (dialogs, hook callbacks) are not part of this channel and stay
    // ignored - they never reach a consumer unshaped.
    const decoded = decodeClaudePermissionRequest(parsed);
    return decoded === null
      ? { kind: "ignored" }
      : { kind: "approval-request", requestId: decoded.requestId, proposal: decoded.proposal };
  }
  if (isClaudeSessionInput(mode.input.kind) && parsed.type === "control_cancel_request") {
    // Issue #454: the child cancelled its own request (an interrupt while
    // it waited); it can no longer be answered.
    return typeof parsed.request_id === "string" && parsed.request_id !== ""
      ? { kind: "approval-cancelled", requestId: parsed.request_id }
      : { kind: "ignored" };
  }
  if (isClaudeSessionInput(mode.input.kind) && parsed.type === "control_response") {
    const response = asRecord(parsed.response);
    const requestId = response?.request_id;
    if (typeof requestId === "string" && requestId.startsWith(INTERRUPT_ID_PREFIX)) {
      const token = requestId.slice(INTERRUPT_ID_PREFIX.length);
      return response?.subtype === "success"
        ? { kind: "interrupt-answered", token, accepted: true }
        : {
            kind: "interrupt-answered",
            token,
            accepted: false,
          };
    }
    if (typeof requestId === "string" && requestId.startsWith(STOP_BACKGROUND_ID_PREFIX)) {
      const token = requestId.slice(STOP_BACKGROUND_ID_PREFIX.length);
      return {
        kind: "stop-background-answered",
        token,
        ok: response?.subtype === "success",
      };
    }
    // Issue #456: the answer to a settings control request hcn wrote.
    if (typeof requestId === "string") {
      const named = parseSettingsId(requestId);
      if (named !== null) {
        const answer = claudeSettingsAnswerOf(parsed);
        return answer === null
          ? { kind: "ignored" }
          : {
              kind: "settings-answered",
              token: named.token,
              part: named.part,
              ok: answer.ok,
              ...(answer.model !== undefined ? { model: answer.model } : {}),
            };
      }
    }
    // Any other control response answers something hcn never wrote;
    // the still_queued list inside an interrupt receipt is the harness's
    // queue, never read here.
    return { kind: "ignored" };
  }
  if (matchesTurnEnd(parsed, mode.turnEnd)) {
    // Issue #429: a claude result ended by an interrupt is the native
    // confirmation of cancellation, with no error of its own.
    if (
      isClaudeSessionInput(mode.input.kind) &&
      (parsed.terminal_reason === "aborted_streaming" || parsed.terminal_reason === "aborted_tools")
    ) {
      return { kind: "turn-end", isError: false, aborted: true };
    }
    // claude's result record carries is_error; pi's agent_settled has no
    // error flag of its own.
    const isError =
      (isClaudeSessionInput(mode.input.kind) && parsed.is_error === true) ||
      (mode.input.kind === "antigravity-stream-user" &&
        readPath(parsed, "result.status") !== "SUCCESS");
    return mode.input.kind === "pi-rpc-prompt" && parsed.aborted === true
      ? { kind: "turn-end", isError, aborted: true }
      : { kind: "turn-end", isError };
  }
  return { kind: "content" };
};
