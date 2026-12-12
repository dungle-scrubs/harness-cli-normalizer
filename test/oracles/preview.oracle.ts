/**
 * This oracle checks the exit status and stdout of hcn inspect --argv at command
 * completion. It covers mode selection in inspect, Claude options in
 * inspectSessionRuntime, and the JSON refusal pair in writeFailurePair.
 *
 *   hcn inspect claude --argv --mode headless-session --no-skills
 *     // → session arguments including --disable-slash-commands
 *   hcn inspect claude --argv --mode headless-session --timeout 0 -- --native
 *     // → session arguments ending in --native, without --timeout
 *   hcn inspect pi --argv --prompt x --mode headless-sesion --json
 *     // → exit 2, failure followed by done
 *
 * A typo in headless-session must never turn a preview into a one-shot command.
 * A valid session may also include options that add no new argument. The timeout
 * belongs to hcn, and disabling extensions selects the existing project default.
 *
 * Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-12:
 * For every valid Claude session preview, accept the launch combinations of system
 * prompts, discovery flags, timeout and native tail with the same argument meanings
 * and existing redaction (ADR 0016, What changed and Consequences).
 * For every harness, default to headless-turn and accept only headless-turn and
 * headless-session as argv modes. Session support still depends on the harness.
 * For every valid preview return argv without crashing, and for every JSON refusal
 * exit 2 with one failure then done (docs/reference.md, Refusals).
 *
 * The input grids vary the six Claude options independently on fresh and resumed
 * previews. The model compares flag/value groups so independent flags may move.
 * The tail must stay in order. A separate grid checks each harness's command
 * form and compares omitted mode with explicit turn mode. The last grid checks
 * the wire format on good requests and rejected options, including empty prompts.
 *
 * This tests plain argv previews with synthetic text and no user or project
 * configuration. It does not test native execution, store existence, runtime
 * probes, secret masking, or the wording of diagnostics.
 */
import { differs, oracleProperty, pass, violation } from "@tanstack/oracles";
import { argvOf, drive, harnesses, preview, reply } from "./preview-driver.js";

const decision = "Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-12";
const session = ["--mode", "headless-session"];
const prompt = ["--prompt", "x"];
const id = "11111111-1111-4111-8111-111111111111";
type Harness = (typeof harnesses)[number];

// Each selection supplies the caller's spelling and the native groups it adds
// under ADR 0016. A session already has one --setting-sources project pair.
const choices = [
  {
    input: ["--system-prompt", "guide"],
    groups: [["--system-prompt", "guide"], ["--exclude-dynamic-system-prompt-sections"]],
  },
  {
    input: ["--append-system-prompt", "more text"],
    groups: [["--append-system-prompt", "more text"]],
  },
  { input: ["--no-skills"], groups: [["--disable-slash-commands"]] },
  { input: ["--no-extensions"], groups: [] },
  { input: ["--timeout", "5"], groups: [] },
  { input: ["--", "--native", "two words"], groups: [] },
];
const origins = ["--session-id", "--resume"];
const combinations = origins.flatMap((origin) =>
  Array.from({ length: 2 ** choices.length }, (_, mask) => ({
    origin,
    selected: choices.filter((_, bit) => (mask & (1 << bit)) !== 0),
  })).concat({ origin, selected: [{ input: ["--timeout", "0"], groups: [] }] }),
);
const ordered = (groups: string[][]) => groups.map((group) => JSON.stringify(group)).sort();
const paired = new Set([
  "--input-format",
  "--output-format",
  "--setting-sources",
  ...origins,
  "--system-prompt",
  "--append-system-prompt",
]);

// Decode only the synthetic language above. A repeated flag remains visible,
// and a missing value cannot silently consume the start of the native tail.
function groupsOf(argv: string[]) {
  const groups: string[][] = [];
  for (let i = 0; i < argv.length; ) {
    const size = paired.has(argv[i] ?? "") ? 2 : 1;
    groups.push(argv.slice(i, i + size));
    i += size;
  }
  return ordered(groups);
}

oracleProperty({
  id: "claude-session-arguments",
  owns: ["src/cli/inspect-session.ts#inspectSessionRuntime"],
  law: {
    statement:
      "For every valid Claude session preview, accept the same prompt, discovery, timeout and passthrough combinations as launch and show the corresponding arguments with existing redaction.",
    authority: `${decision}: plain previews include timeout and passthrough. ADR 0016 and src/knowledge/claude-code.ts sessionMode specify the launch flags.`,
    limits:
      "Two origins, all subsets of six options plus timeout zero. Synthetic non-secret values, no store or native execution.",
  },
  histories: {
    enumerated: combinations,
    states: [...origins, ...choices.map((c) => c.input[0] as string), "disabled timeout"],
  },
  label: ({ origin, selected }) => [origin, ...selected.flatMap((c) => c.input)].join(" "),
  reached: ({ origin, selected }) => [
    origin,
    ...selected.map((c) => c.input[0] as string),
    ...(selected.some((c) => c.input[1] === "0") ? ["disabled timeout"] : []),
  ],
  model: ({ origin, selected }) => ({
    groups: ordered([
      ["-p"],
      ["--input-format", "stream-json"],
      ["--output-format", "stream-json"],
      ["--include-partial-messages"],
      ["--verbose"],
      ["--setting-sources", "project"],
      [origin, id],
      ...selected.flatMap((c) => c.groups),
    ]),
    tail: selected.find((c) => c.input[0] === "--")?.input.slice(1) ?? [],
  }),
  driver: ({ origin, selected }, observe) =>
    drive(
      {
        harness: "claude",
        args: [...session, origin, id, ...selected.flatMap((c) => c.input)],
      },
      observe,
    ),
  check: (_, trace, expected) => {
    const argv = argvOf(reply(trace));
    const split = (argv?.length ?? 0) - expected.tail.length;
    const observed = argv && {
      bin: argv[0],
      groups: groupsOf(argv.slice(1, split)),
      tail: argv.slice(split),
    };
    return (
      differs("exit", "launch arguments", observed ?? reply(trace), {
        bin: "claude",
        ...expected,
      }) ?? pass
    );
  },
  calibrations: [
    {
      name: "an extra native timeout",
      law: "launch arguments",
      history: { enumerated: 0 },
      corrupt: (trace) => [
        {
          checkpoint: "exit",
          value: { status: 0, lines: [[...(argvOf(reply(trace)) ?? []), "--timeout", "5"]] },
        },
      ],
    },
  ],
});

// The documented session grammars identify a session even without a prompt.
// Unsupported harnesses refuse. A missing memory feature cannot turn the profile
// default into a refusal (docs/reference.md, Defaults and Machine session).
const sessionForms: Record<Harness, string[] | null> = {
  claude: ["claude", "-p", "--input-format", "stream-json"],
  codex: ["codex", "app-server"],
  pi: ["pi", "--mode", "rpc"],
  cursor: ["hcn-cursor-sdk-worker"],
  antigravity: ["agy", "--input-format", "stream-json"],
  muse: null,
  opencode: null,
};
const modes = [
  "default",
  "headless-turn",
  "headless-session",
  "interactive",
  "unknown",
  "headless-sesion",
];
const modeCases = harnesses.flatMap((harness) =>
  modes.map((mode) => ({
    harness,
    mode,
    args: [
      ...(mode === "default" ? [] : ["--mode", mode]),
      ...(mode === "headless-session" ? [] : prompt),
    ],
  })),
);

oracleProperty({
  id: "preview-mode",
  owns: ["src/cli/inspect.ts#inspect", "src/cli/inspect-session.ts#inspectSessionRuntime"],
  law: {
    statement:
      "For every harness, omitted mode means headless-turn. Only headless-turn and supported headless-session requests produce argv.",
    authority: `${decision}: apply the runtime mode restriction to plain argv previews. See docs/reference.md, Inspection, and the seven sessionMode declarations.`,
    limits:
      "No user configuration, one simple prompt, two unknown mode strings and interactive. No session store lookup.",
  },
  histories: { enumerated: modeCases, states: [...modes, ...harnesses] },
  label: ({ harness, mode }) => `${harness} ${mode}`,
  reached: ({ harness, mode }) => [harness, mode],
  model: ({ harness, mode }) => {
    if (mode === "default" || mode === "headless-turn") return "turn";
    return mode === "headless-session" ? sessionForms[harness] : null;
  },
  driver: async (request, observe) => {
    await drive(request, observe);
    if (request.mode === "default") {
      observe(
        "explicit turn",
        await preview({ harness: request.harness, args: ["--mode", "headless-turn", ...prompt] }),
      );
    }
  },
  check: (_, trace, expected) => {
    const result = reply(trace);
    const argv = argvOf(result);
    if (expected === null) return differs("exit", "mode", result.status, 2) ?? pass;
    if (!argv)
      return violation("exit", "expected a valid preview", "mode", { actual: result, expected });
    if (expected === "turn") {
      return trace.length === 2 ? (differs("exit", "mode", result, trace[1]?.value) ?? pass) : pass;
    }
    return differs("exit", "mode", argv.slice(0, expected.length), expected) ?? pass;
  },
  calibrations: [
    {
      name: "default becomes a different command",
      law: "mode",
      history: { enumerated: 0 },
      corrupt: (trace) => [
        { checkpoint: "exit", value: { status: 0, lines: [["wrong"]] } },
        ...trace.slice(1),
      ],
    },
  ],
});

// In addition to mode selection, exercise refusals from parsing, turn planning
// and session validation. The summary must survive the wire round trip intact.
const invalid = [
  ["--bogus"],
  ["--effort", "impossible", ...prompt],
  [...session, "--resume", "bad", "--session-id", id],
];
const requests = harnesses.flatMap((harness) =>
  [prompt, ...invalid].map((args) => ({ harness, args })),
);
requests.push(
  ...[
    ["--system-prompt", ""],
    ["--timeout", "1.5"],
    ["--setting-sources", "user", "--no-extensions"],
  ].map((args) => ({ harness: "claude" as const, args: [...session, ...args] })),
);

oracleProperty({
  id: "preview-json",
  owns: ["src/cli/inspect.ts#inspect", "src/cli/refuse.ts#writeFailurePair"],
  law: {
    statement:
      "For every valid preview return argv without crashing. For every JSON refusal exit 2 with one failure then done carrying the same summary.",
    authority:
      "docs/reference.md, Refusals and test/cli/inspect-json-refusals.test.ts, failurePair",
    limits:
      "Plain JSON argv previews. Samples turn and session refusals, excluding diagnostic wording and alternative suggestions.",
  },
  histories: { enumerated: requests, states: ["valid", "invalid"] },
  label: ({ harness, args }) => [harness, ...args].join(" "),
  reached: ({ args }) => [args[0] === "--prompt" ? "valid" : "invalid"],
  model: ({ args }) => (args[0] === "--prompt" ? 0 : 2),
  driver: drive,
  check: (_, trace, status) => {
    const result = reply(trace);
    const law = "JSON completion";
    if (result.error) return violation("exit", result.error, law);
    const wrongExit = differs("exit", law, result.status, status);
    if (wrongExit) return wrongExit;
    if (status === 0) return argvOf(result) ? pass : violation("exit", "missing argv", law);
    const [first, last] = result.lines;
    if (!first || typeof first !== "object") return violation("exit", "missing failure", law);
    const { kind, ...summary } = first as Record<string, unknown>;
    return (
      differs(
        "exit",
        law,
        [result.lines.length, kind, summary.class, summary.retryable, typeof summary.issue],
        [2, "failure", "rejected", false, "string"],
      ) ??
      differs("exit", law, last, {
        kind: "done",
        exitCode: null,
        cause: "failed",
        failure: summary,
      }) ??
      pass
    );
  },
  calibrations: [
    {
      name: "missing done",
      law: "JSON completion",
      history: { enumerated: 1 },
      corrupt: (trace) => [
        { checkpoint: "exit", value: { status: 2, lines: reply(trace).lines.slice(0, 1) } },
      ],
    },
  ],
});
