import { deepFreeze } from "./descriptor.js";

export const NATIVE_APPROVAL_LIMITS = deepFreeze({
  choices: 16,
  decisionBytes: 4096,
  detailsBytes: 65536,
  exitGraceMs: 2000,
  identities: 4096,
  nativeFrameBytes: 1024 * 1024,
  pending: 32,
  protocolDeadlineMs: 30000,
  /** Issue #470: the bounds of hcn's own structured question format (the
   * marked pi editor dialog): at most this many questions, each with at
   * most this many options. */
  structuredQuestions: 16,
  structuredOptions: 32,
} as const);

export const NATIVE_APPROVAL_PROTOCOLS = deepFreeze({
  claude: null,
  codex: { argv: ["app-server", "--listen", "stdio://"], kind: "codex-app-server-v1" },
  muse: null,
  pi: null,
  // RFC-05 v1 has no approval channel (no ACP client); null like the rest.
  cursor: null,
  antigravity: null,
  // `opencode run` auto-rejects permission requests; there is no approval
  // channel to forward.
  opencode: null,
  // Grok sessions answer their own permission requests (cancelled, or the
  // allow option under autonomy - grok's own headless rule); there is no
  // host-forwarding channel.
  grok: null,
} as const);

export const NATIVE_APPROVAL_REQUEST_IDS = deepFreeze({
  initialize: "hcn-initialize",
  resume: "hcn-resume",
  start: "hcn-turn",
} as const);

export type ApprovalCategory =
  | "command"
  | "file-change"
  | "permissions"
  /** Issue #454/#455: the Claude session lane's categories. `tool` is an
   * ordinary permission-gated tool call, `question` is AskUserQuestion,
   * `plan` is ExitPlanMode. */
  | "tool"
  | "question"
  | "plan";

export interface ApprovalChoice {
  readonly id: string;
  readonly label: string;
  readonly scope: "once" | "turn" | "session" | "persistent" | "deny" | "cancel";
}

/** Issue #455: one AskUserQuestion question, normalized from the native
 * tool input. `question` keys the answers map a decision carries. */
export interface ApprovalQuestionOption {
  readonly label: string;
  readonly description?: string;
}

export interface ApprovalQuestion {
  readonly question: string;
  readonly header?: string;
  readonly multiSelect?: boolean;
  /** Issue #469: true when the answer is free text rather than one of
   * `options` (pi's `input` dialog); `options` is then empty. */
  readonly freeText?: boolean;
  /** Issue #469: the native placeholder of a free-text question, when the
   * harness sends one. */
  readonly placeholder?: string;
  /** Issue #470: the answer may be free text instead of, or (with
   * `multiSelect`) besides, the offered labels. Claude's AskUserQuestion
   * accepts any string as an answer (its "Other"), so its questions set
   * this; pi's plain `select` dialog does not, and hcn's own structured
   * question format sets it per question. */
  readonly allowOther?: boolean;
  /** Issue #470: the decision may carry a note for this question. Claude
   * accepts per-question annotations (its `annotations`), so its
   * questions set this; pi's plain dialogs do not, and hcn's own
   * structured question format sets it per question. */
  readonly allowNotes?: boolean;
  readonly options: readonly ApprovalQuestionOption[];
}

export type NativeApprovalEvent =
  | {
      readonly category: ApprovalCategory;
      readonly choices: readonly ApprovalChoice[];
      readonly details: string;
      /** The native tool input, unchanged. Present on the Claude session
       * lane (issue #454); the Codex lane offers `details` alone. */
      readonly input?: unknown;
      readonly kind: "approval-request";
      /** Issue #455: the normalized questions of an AskUserQuestion. */
      readonly questions?: readonly ApprovalQuestion[];
      readonly requestId: string;
      /** The exact resumable thread ID, not Codex's root-group sessionId. */
      readonly sessionId: string;
      /** Issue #455: the plan text of an ExitPlanMode request. */
      readonly plan?: string;
      /** Issue #454: the native tool name on the Claude session lane. */
      readonly tool?: string;
      /** The turn the request was raised in. Absent when the request was
       * raised between turns (issue #469: pi's extension dialog can
       * arrive with no turn open). */
      readonly turnId?: string;
      readonly v: 1;
    }
  | {
      readonly id: string | null;
      readonly kind: "approval-disposition";
      readonly reason?: string;
      readonly requestId: string | null;
      readonly status: "sent" | "rejected";
      readonly v: 1;
    }
  | {
      readonly kind: "approval-cleared";
      readonly reason: "native-resolved" | "turn-ended" | "process-ended" | "channel-failed";
      readonly requestId: string;
      readonly v: 1;
    };

export type NativeApprovalPhase = "preflight" | "initialize" | "resume" | "turn-start" | "running";
export type NativeApprovalFailureReason =
  | "approval-channel-lost"
  | "inactivity"
  | "native-process-ended"
  | "native-process-failed"
  | "native-protocol-failed"
  | "native-protocol-timeout"
  | "native-settings-changed"
  | "native-settings-mismatch"
  | "native-settings-unavailable"
  | "request-refused"
  | "spawn-failed"
  | "timeout"
  | "unsupported-native-interaction";

export type NativeApprovalSubmission = "not-submitted" | "submission-unknown" | "acknowledged";

/** Evidence for one owned attempt. Unknown submission never authorizes replay. */
export interface NativeApprovalFailure {
  readonly phase: NativeApprovalPhase;
  readonly process: "not-attempted" | "not-started" | "started" | "unknown";
  readonly prompt: NativeApprovalSubmission;
  readonly reason: NativeApprovalFailureReason;
}

export const NATIVE_APPROVAL_METHODS = deepFreeze({
  command: "item/commandExecution/requestApproval",
  fileChange: "item/fileChange/requestApproval",
  permissions: "item/permissions/requestApproval",
  userInput: "item/tool/requestUserInput",
  mcpElicitation: "mcpServer/elicitation/request",
} as const);
