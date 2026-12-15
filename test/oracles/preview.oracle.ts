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
 *   hcn inspect codex --argv --mode headless-session --no-memory
 *     // → codex app-server --disable memories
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
 * Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-15:
 * For every harness with a session grammar (claude, codex, pi) and every memory
 * input (omitted, --no-memory, --memory), a session preview carries the harness's
 * memory-off rendering exactly when memory resolves off: codex the
 * `--disable memories` pair in argv, claude the CLAUDE_CODE_DISABLE_AUTO_MEMORY=1
 * env line and no argv token, pi nothing (docs/reference.md, the memory row and
 * Machine session). A preview that only checks the command form misses this: a
 * codex preview without the pair still starts with `codex app-server`.
 *
 * The input grids vary the six Claude options independently on fresh and resumed
 * previews. The model compares flag/value groups so independent flags may move.
 * The tail must stay in order. A separate grid checks each harness's command
 * form and compares omitted mode with explicit turn mode. The last grid checks
 * the wire format on good requests and rejected options, including empty prompts.
 * The memory grid crosses the three session harnesses with the three memory
 * inputs on a fresh, a named and a resumed preview; the model reads the
 * documented rendering table, and the driver reads the argv and the `env:` line.
 *
 * This tests plain argv previews with synthetic text and no user or project
 * configuration. It does not test native execution, store existence, runtime
 * probes, secret masking, or the wording of diagnostics.
 */
import { differs, oracleProperty, pass, violation } from "@tanstack/oracles";
import { argvOf, drive, harnesses, preview, type Reply, reply } from "./preview-driver.js";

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

// Memory: the documented rendering of memory off, per session harness. The
// profile default is off, so an omitted input renders the same as --no-memory;
// --memory removes the override and renders nothing (docs/reference.md, memory
// row). The env value is what the `env:` diagnostic shows for the child.
const memoryHarnesses = ["claude", "codex", "pi"] as const;
const memoryInputs = ["omitted", "--no-memory", "--memory"] as const;
const memoryOrigins = ["fresh", "--session-id", "--resume"] as const;
const memoryOff: Record<(typeof memoryHarnesses)[number], { pair: boolean; env?: string }> = {
  claude: { pair: false, env: "CLAUDE_CODE_DISABLE_AUTO_MEMORY=1" },
  codex: { pair: true },
  pi: { pair: false },
};
const memoryCases = memoryHarnesses.flatMap((harness) =>
  memoryInputs.flatMap((input) => memoryOrigins.map((origin) => ({ harness, input, origin }))),
);

// The observation: whether argv carries the adjacent `--disable memories` pair,
// and which memory variables the `env:` line names.
function memoryRendering(result: Reply) {
  const argv = argvOf(result);
  if (!argv) return undefined;
  const pair = argv.some((token, i) => token === "--disable" && argv[i + 1] === "memories");
  const line = (result.stderr ?? "").split("\n").find((l) => l.startsWith("env: ")) ?? "";
  const env = line
    .slice("env: ".length)
    .split(" ")
    .filter((entry) => entry.includes("MEMORY"));
  return { pair, env };
}

oracleProperty({
  id: "preview-memory",
  owns: ["src/cli/inspect-session.ts#inspectSessionRuntime"],
  law: {
    statement:
      "For every harness with a session grammar (claude, codex, pi) and every memory input (omitted, --no-memory, --memory), the session preview carries the harness's memory-off rendering exactly when memory resolves off: codex the --disable memories pair in argv, claude the CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 env line and no argv token, pi nothing.",
    authority:
      "Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-15: issue #577. docs/reference.md, the memory row and Machine session.",
    limits:
      "No user configuration and no store lookup. Muse, cursor and antigravity are outside the domain: they refuse explicit memory or report divergence.",
  },
  histories: {
    enumerated: memoryCases,
    states: [...memoryHarnesses, ...memoryInputs, ...memoryOrigins],
  },
  label: ({ harness, input, origin }) => `${harness} ${input} ${origin}`,
  reached: ({ harness, input, origin }) => [harness, input, origin],
  model: ({ harness, input }) => {
    const off = input !== "--memory";
    const rendering = memoryOff[harness];
    return {
      pair: off && rendering.pair,
      env: off && rendering.env !== undefined ? [rendering.env] : [],
    };
  },
  driver: async ({ harness, input, origin }, observe) => {
    const args = [
      ...session,
      ...(input === "omitted" ? [] : [input]),
      ...(origin === "fresh" ? [] : [origin, id]),
    ];
    observe("exit", await preview({ harness, args }, { stderr: true }));
  },
  check: (_, trace, expected) => {
    const observed = memoryRendering(reply(trace));
    if (!observed) return violation("exit", "expected a valid preview", "memory rendering");
    return differs("exit", "memory rendering", observed, expected) ?? pass;
  },
  calibrations: [
    {
      name: "codex memory off without the switch",
      law: "memory rendering",
      history: { enumerated: memoryCases.findIndex((c) => c.harness === "codex") },
      corrupt: (trace) => [
        {
          checkpoint: "exit",
          value: { ...reply(trace), lines: [["codex", "app-server"]] },
        },
      ],
    },
  ],
});
