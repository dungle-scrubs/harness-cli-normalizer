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
 *   hcn inspect cursor --argv --mode headless-session --no-skills
 *     // → exit 2, failure then done, as hcn session cursor --no-skills refuses
 *     // → issue unsupported-option, option discovery, facet skills, as that launch says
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
 * Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-15: for every codex
 * closed session preview (fresh, --session-id; with and without
 * --system-prompt), argv is codex app-server, the memory-off pair, the documented
 * closed switches, the catalog override under the state directory, then the
 * system prompt; the `cwd:` line names the state directory's empty working
 * directory and the `env:` line its empty home and the dedicated CODEX_HOME.
 * --closed beside --cwd, --skills (any value), --memory or --runtime exits 2, and
 * so does an unset, default or forbidden-file CODEX_HOME (docs/reference.md, the
 * Codex closed paragraph; .evidence/codex-closed-session/verification.md).
 * Amended by Kevin Frilot (GitHub dungle-scrubs), 2026-12-15: each of those
 * refusals exits 2 with a refusal naming option closed, so a build that refuses
 * --closed as an unknown flag does not pass. Widened by Kevin Frilot (GitHub
 * dungle-scrubs), 2026-12-15: --closed beside a native tail or
 * --native-approvals refuses the same way. Changed by Kevin Frilot (GitHub
 * dungle-scrubs), 2026-12-15, refusing closed resume: --closed beside --resume
 * or --resume-last refuses the same way, and a closed preview has no resume
 * origin. Widened by Kevin Frilot (GitHub dungle-scrubs), 2026-12-15, issue
 * #592: the closed preview's one `catalog:` line is a JSON object of the fields
 * the closed catalog copy overrides on every model entry, in a fixed key order
 * (docs/reference.md, the Codex closed paragraph), because the argv names only
 * the copy's path. Widened by Kevin Frilot (GitHub dungle-scrubs), 2026-12-16:
 * the system prompt rides as a TOML basic string, so Codex, which reads an
 * override value as TOML first, reads exactly the given text (`--system-prompt
 * true` is not a Boolean; issue #583), and --closed in the --capabilities
 * inspection or a turn's --runtime inspection refuses naming option closed
 * (issue #585). The same day: for every harness with a session mode, a session
 * preview with --timeout shows the argv it shows without it, as the launch arms
 * the timeout for every harness and adds no native flag (issue #582). And
 * for every codex preview with --resume that the preview accepts (a plain one: a
 * closed preview refuses --resume), stderr carries the divergence line that
 * memory follows the thread's start; a fresh or --session-id preview and a claude
 * or pi resume carry none (issue #577, docs/reference.md Machine session).
 *
 * Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-16: for every
 * session harness, the session argv preview refuses (exit 2) each option its
 * launch refuses: cursor and antigravity refuse --system-prompt,
 * --append-system-prompt, --no-skills, --no-extensions, --no-instruction-files
 * and a native tail; and the runtime inspection also refuses --timeout
 * (docs/reference.md, the session preview paragraph, which lists the extras
 * each harness's session accepts). The refusal belongs to the option: the same
 * preview without it is valid, so a preview that refuses for another reason does
 * not pass. The same day, for issue #602: for every session harness, the
 * session argv preview refuses each of the system prompts, --no-skills,
 * --no-extensions, --no-instruction-files and a native tail that its launch
 * refuses with the same issue, option and facet as the launch; and the session
 * runtime inspection refuses --timeout and those five options with issue
 * unsupported-option and the option's canonical name, and a native tail with
 * unsupported-passthrough. A caller branches on those fields, not on the
 * message. For each spelling in the #607 grid, both previews give the option's
 * canonical name. If every launch refuses it, the issue is invalid-option-value,
 * as for --env. If a launch accepts it, the issue is unsupported-option.
 * For example, a launch accepts --skills= and registered skill names even
 * though it rejects an unknown skill. In plain previews a selected
 * --max-steps with a nonfinite value instead reports invalid-option-value.
 * Plain Codex and Cursor previews honor all static checks before agent,
 * including session identity, native tails, permissions, prompts, discovery
 * and turn options. Explicit tool lists precede tool discovery, then
 * autonomy and access. The selected plain pairs check static flag support. Native approvals
 * lead only where the session lacks an approval channel. After the nine
 * shared guards, unsupported prompts and discovery switches precede --agent
 * on Codex and Cursor. Agent wins against valid timeout, max steps and a valid Codex
 * replacement prompt. Blank replacement text fails before agent. With --agent, Cursor refuses a nonempty skill
 * list before agent and Codex names agent. Empty lists leave agent first.
 * Launch can reject an unknown skill first. Without a static refusal the
 * preview uses argument order. Closed argv keeps argument order for agent
 * and max steps. The preview checks no skill names or installed extensions.
 * Combining either view and --native-approvals with --context, --models or
 * --capabilities instead preserves the unnamed preflight refusal. Its
 * nativeApproval records that neither a process nor a prompt was attempted.
 *
 * The input grids vary the six Claude options independently on fresh and resumed
 * previews. The model compares flag/value groups so independent flags may move.
 * The tail must stay in order. A separate grid checks each harness's command
 * form and compares omitted mode with explicit turn mode. The last grid checks
 * the wire format on good requests and rejected options, including empty prompts.
 * The memory grid crosses the three session harnesses with the three memory
 * inputs on a fresh, a named and a resumed preview; the model reads the
 * documented rendering table, and the driver reads the argv and the `env:` line.
 * The same grid carries the resume note. The closed grid builds a synthetic state
 * directory, dedicated home and operator home per history, crosses the two
 * origins a closed preview accepts (fresh and --session-id) with no system
 * prompt, a one-line one and one whose second line reads `catalog: {}`, so a
 * diagnostic that splits on the prompt's line break shows as a second catalog
 * line, plus `true` and one with quotes, a backslash and control characters,
 * which the check reads back the way Codex reads a TOML basic string; it names
 * each refusal, a resume and the two other inspections among them; the driver
 * rewrites that temporary root to `<root>` so the model can name the paths.
 * The timeout grid runs each session harness's preview with and without
 * --timeout and compares the two argv. The refusal grid takes each extra a
 * harness's session does not accept, runs the preview with and without it, and
 * expects the base to pass and the extra to refuse; its runtime rows empty PATH
 * so the version probe spawns nothing. The refusal-field grid adds the six
 * extras to the runtime rows and reads each refusal's exit status, record kinds
 * and issue, option and facet against one table: the launch's refusal of each
 * extra. The memory observation reads a config
 * override in each spelling Codex takes (-c, --config, attached or not).
 *
 * This tests plain argv previews with synthetic text and no user or project
 * configuration. It does not test native execution, store existence, runtime
 * probes, secret masking, or the wording of diagnostics.
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

// The session timeout belongs to hcn: the launch arms it for every harness
// with a session mode and adds no native flag, so a preview with --timeout must
// show the argv the same preview shows without it. The relation needs no table
// of argv per harness: each history runs both previews and compares them.
const timeoutHarnesses = ["claude", "codex", "pi", "cursor", "antigravity"] as const;
const timeoutCases = timeoutHarnesses.flatMap((harness) =>
  ["5", "0"].map((seconds) => ({ harness, seconds })),
);

oracleProperty({
  id: "session-timeout",
  owns: ["src/cli/inspect-session.ts#inspectSessionRuntime"],
  law: {
    statement:
      "For every harness with a session mode (claude, codex, pi, cursor, antigravity), a session preview with --timeout <s> (a positive value or 0) exits 0 with the argv of the same preview without it.",
    authority:
      "Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-16, issue #582, widening the 2026-12-12 decision that the timeout belongs to hcn to every session harness: src/cli/session.ts arms --timeout for every harness, and a caller previews the command line it launches.",
    limits:
      "Fresh previews with no other options; no user configuration. Invalid timeout values are outside this law.",
  },
  histories: {
    enumerated: timeoutCases,
    states: [...timeoutHarnesses, "disabled timeout"],
  },
  label: ({ harness, seconds }) => `${harness} --timeout ${seconds}`,
  reached: ({ harness, seconds }) => [harness, ...(seconds === "0" ? ["disabled timeout"] : [])],
  model: () => ({ status: 0, sameArgv: true }),
  driver: async ({ harness, seconds }, observe) => {
    observe("exit", {
      without: await preview({ harness, args: session }),
      with: await preview({ harness, args: [...session, "--timeout", seconds] }),
    });
  },
  check: (_, trace, expected) => {
    const { without, with: timed } = (trace[0]?.value ?? {}) as { without: Reply; with: Reply };
    const base = argvOf(without);
    if (base === undefined) return violation("exit", "expected a valid preview", "timeout argv");
    const argv = argvOf(timed);
    return (
      differs(
        "exit",
        "timeout argv",
        { status: timed.status, sameArgv: JSON.stringify(argv) === JSON.stringify(base) },
        expected,
      ) ?? pass
    );
  },
  calibrations: [
    {
      name: "a timeout that adds a native flag",
      law: "timeout argv",
      history: { enumerated: 0 },
      corrupt: (trace) => {
        const value = trace[0]?.value as { without: Reply; with: Reply };
        const argv = argvOf(value.with) ?? [];
        return [
          {
            checkpoint: "exit",
            value: { ...value, with: { ...value.with, lines: [[...argv, "--timeout", "5"]] } },
          },
        ];
      },
    },
  ],
});

// The extras a session accepts are a table in docs/reference.md (the session
// preview paragraph); everything else a session launch refuses, and its
// preview must refuse the same option rather than render an argv the launch
// would never run. Pi takes only its supported native switches after --, so an
// unknown one is a refused tail there too. The refusal grid is the complement of
// that table over the session harnesses, plus --timeout on the runtime inspection.
const extras = {
  "system-prompt": ["--system-prompt", "guide"],
  "append-system-prompt": ["--append-system-prompt", "more text"],
  "no-skills": ["--no-skills"],
  "no-extensions": ["--no-extensions"],
  "no-instruction-files": ["--no-instruction-files"],
  "native tail": ["--", "--hcn-oracle-unknown"],
} as const;
type Extra = keyof typeof extras;
const accepted: Record<(typeof timeoutHarnesses)[number], readonly Extra[]> = {
  claude: ["system-prompt", "append-system-prompt", "no-skills", "no-extensions", "native tail"],
  pi: [
    "system-prompt",
    "append-system-prompt",
    "no-skills",
    "no-extensions",
    "no-instruction-files",
  ],
  codex: ["system-prompt"],
  cursor: [],
  antigravity: [],
};
type RefusalCase = {
  view: "--argv" | "--runtime";
  harness: (typeof timeoutHarnesses)[number];
  option: string;
  base: string[];
  added: string[];
};
const refusalCases: RefusalCase[] = [
  ...timeoutHarnesses.flatMap((harness) =>
    (Object.keys(extras) as Extra[])
      .filter((option) => !accepted[harness].includes(option))
      .map((option) => ({
        view: "--argv" as const,
        harness,
        option,
        base: session,
        added: [...extras[option]],
      })),
  ),
  // Every session harness has a runtime base: cursor and antigravity resolve
  // memory to their native defaults there as the argv preview does (issue
  // #601). Cursor resumes an SDK conversation id, the others a UUID.
  ...timeoutHarnesses.flatMap((harness) =>
    ["5", "0"].map((seconds) => ({
      view: "--runtime" as const,
      harness,
      option: "timeout",
      base: [...session, "--resume", harness === "cursor" ? `agent-${id}` : id],
      added: ["--timeout", seconds],
    })),
  ),
];
const refusalIndex = (view: RefusalCase["view"], harness: string, option: string) =>
  refusalCases.findIndex((c) => c.view === view && c.harness === harness && c.option === option);

// The runtime inspection probes the native binary's version. PATH names a
// directory that never exists (inside a private temporary one this oracle
// creates), so the probe finds nothing and spawns nothing on any machine.
async function withoutSpawn(view: RefusalCase["view"], run: () => Promise<Reply>) {
  if (view !== "--runtime") return run();
  const path = process.env.PATH;
  const root = mkdtempSync(join(tmpdir(), "hcn-oracle-path-"));
  process.env.PATH = join(root, "absent");
  try {
    return await run();
  } finally {
    if (path === undefined) delete process.env.PATH;
    else process.env.PATH = path;
    rmSync(root, { recursive: true, force: true });
  }
}

// The base is a control: it shows the preview is valid without the extra, so
// it must be the inspection's own record, not only exit 0. A dispatch that
// threw, or wrote nothing, also leaves status 0 in the driver.
function baseOf(view: RefusalCase["view"], result: Reply): string {
  if (result.error !== undefined) return "crashed";
  if (view === "--argv") return argvOf(result) === undefined ? "invalid" : "argv";
  const [record] = result.lines as { v?: unknown; argvKind?: unknown; argv?: unknown }[];
  const argv = record?.argv;
  return result.status === 0 &&
    result.lines.length === 1 &&
    record?.v === 1 &&
    record.argvKind === "redacted-preview" &&
    Array.isArray(argv) &&
    argv.length > 0 &&
    argv.every((token) => typeof token === "string")
    ? "runtime record"
    : "invalid";
}

oracleProperty({
  id: "session-preview-refusals",
  owns: ["src/cli/inspect-session.ts#inspectSessionRuntime"],
  law: {
    statement:
      "For every session harness, the session argv preview refuses (exit 2) each option its launch refuses: cursor and antigravity refuse --system-prompt, --append-system-prompt, --no-skills, --no-extensions, --no-instruction-files and a native tail; the runtime inspection also refuses --timeout.",
    authority:
      "Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-16: docs/reference.md, the session preview paragraph (Claude and Pi accept the system prompts, --no-skills, --no-extensions and their supported native arguments after --, Pi also --no-instruction-files, Codex --system-prompt; these extras apply only to plain --argv).",
    limits:
      "The grid is the documented support matrix (docs/reference.md, the session preview paragraph, taken as the launch's policy) for single extras: one spelling and one synthetic value per extra, one unknown switch as the native tail, fresh argv previews and one resumed runtime inspection, no user configuration. Other inputs the launch refuses (an empty --system-prompt, --setting-sources on codex, several extras at once) are outside this grid, and an accepted extra, such as a supported pi native switch, is excluded from it. The check compares the base, the exit status and the failure-then-done pair; which option the refusal names is the refusal fields law (session-preview-refusal-fields). Acceptance of the documented extras is outside this law (claude-session-arguments covers Claude's).",
  },
  histories: {
    enumerated: refusalCases,
    states: [...timeoutHarnesses, "runtime timeout", "native tail"],
  },
  label: ({ view, harness, added }) => `${harness} ${view} ${added.join(" ")}`,
  reached: ({ view, harness, option }) => [
    harness,
    ...(view === "--runtime" ? ["runtime timeout"] : []),
    ...(option === "native tail" ? ["native tail"] : []),
  ],
  model: ({ view }) => ({
    base: view === "--argv" ? "argv" : "runtime record",
    status: 2,
    pair: ["failure", "done"],
    crashed: false,
  }),
  driver: async ({ view, harness, base, added }, observe) => {
    observe("exit", {
      without: await withoutSpawn(view, () => preview({ harness, args: base, view })),
      with: await withoutSpawn(view, () => preview({ harness, args: [...base, ...added], view })),
    });
  },
  check: ({ view }, trace, expected) => {
    const { without, with: refused } = (trace[0]?.value ?? {}) as { without: Reply; with: Reply };
    return (
      differs(
        "exit",
        "preview refusal",
        {
          base: baseOf(view, without),
          status: refused.status,
          pair: refused.lines.map((line) => (line as { kind?: unknown }).kind),
          crashed: refused.error !== undefined,
        },
        expected,
      ) ?? pass
    );
  },
  calibrations: [
    {
      name: "a cursor preview that renders --no-skills",
      law: "preview refusal",
      history: { enumerated: refusalIndex("--argv", "cursor", "no-skills") },
      corrupt: (trace) => {
        const value = trace[0]?.value as { without: Reply; with: Reply };
        return [
          {
            checkpoint: "exit",
            value: { ...value, with: { status: 0, lines: [["hcn-cursor-sdk-worker"]] } },
          },
        ];
      },
    },
    {
      name: "a runtime inspection that ignores --timeout",
      law: "preview refusal",
      history: { enumerated: refusalIndex("--runtime", "codex", "timeout") },
      corrupt: (trace) => {
        const value = trace[0]?.value as { without: Reply; with: Reply };
        return [{ checkpoint: "exit", value: { ...value, with: value.without } }];
      },
    },
    {
      name: "a runtime base inspection that writes nothing",
      law: "preview refusal",
      history: { enumerated: refusalIndex("--runtime", "codex", "timeout") },
      corrupt: (trace) => {
        const value = trace[0]?.value as { without: Reply; with: Reply };
        return [{ checkpoint: "exit", value: { ...value, without: { status: 0, lines: [] } } }];
      },
    },
    {
      name: "an argv base preview that crashed",
      law: "preview refusal",
      history: { enumerated: refusalIndex("--argv", "cursor", "no-skills") },
      corrupt: (trace) => {
        const value = trace[0]?.value as { without: Reply; with: Reply };
        return [
          {
            checkpoint: "exit",
            value: { ...value, without: { status: 0, lines: [], error: "TypeError: synthetic" } },
          },
        ];
      },
    },
    {
      name: "a refusal the preview gives without the option too",
      law: "preview refusal",
      history: { enumerated: refusalIndex("--argv", "codex", "native tail") },
      corrupt: (trace) => {
        const value = trace[0]?.value as { without: Reply; with: Reply };
        return [{ checkpoint: "exit", value: { ...value, without: value.with } }];
      },
    },
  ],
});

// What a launch says when it refuses each extra, and what a runtime inspection
// says for an option it does not take. Only the option decides the fields, not
// the harness or the view: the launch refuses an extra on every session harness
// without it in the same vocabulary (RefusalOption, DiscoveryFacet), and the
// runtime inspection uses the launch's names for the same options. A native tail
// names no option: the launch refuses the tail as a whole.
type RefusalFields = { issue: string; option?: string; facet?: string };
const refusalFields: Record<Extra | "timeout", RefusalFields> = {
  "system-prompt": { issue: "unsupported-option", option: "systemPrompt" },
  "append-system-prompt": { issue: "unsupported-option", option: "appendSystemPrompt" },
  "no-skills": { issue: "unsupported-option", option: "discovery", facet: "skills" },
  "no-extensions": { issue: "unsupported-option", option: "discovery", facet: "extensions" },
  "no-instruction-files": {
    issue: "unsupported-option",
    option: "discovery",
    facet: "instructionFiles",
  },
  "native tail": { issue: "unsupported-passthrough" },
  timeout: { issue: "unsupported-option", option: "timeout" },
};

// Issue #607: every other option the session preview refuses, one spelling and
// one synthetic value each. Nine refuse at launch on every session harness with
// invalid-option-value and the option's name, and the preview owes the same; the
// other seven are options some launch takes and no preview renders, refused as
// unsupported-option with the name. --skills is one of the seven: a launch takes
// a registered selection and an empty one (PR #611 review).
const generic = {
  "--sandbox": [["--sandbox", "read-only"], { issue: "invalid-option-value", option: "sandbox" }],
  "--skills": [["--skills", "none"], { issue: "unsupported-option", option: "skills" }],
  "--write": [["--write"], { issue: "invalid-option-value", option: "write" }],
  "--no-write": [["--no-write"], { issue: "invalid-option-value", option: "write" }],
  "--shell": [["--shell"], { issue: "invalid-option-value", option: "shell" }],
  "--no-shell": [["--no-shell"], { issue: "invalid-option-value", option: "shell" }],
  "--isolation": [
    ["--isolation", "worktree"],
    { issue: "invalid-option-value", option: "isolation" },
  ],
  "--resume-last": [["--resume-last"], { issue: "invalid-option-value", option: "resumeLast" }],
  "--env": [["--env", "A=1"], { issue: "invalid-option-value", option: "env" }],
  "--native-settings-fingerprint": [
    ["--native-settings-fingerprint", "abc"],
    { issue: "invalid-option-value", option: "nativeSettingsFingerprint" },
  ],
  "--agent": [["--agent", "helper"], { issue: "unsupported-option", option: "agent" }],
  "--native-approvals": [
    ["--native-approvals"],
    { issue: "unsupported-option", option: "nativeApprovals" },
  ],
  "--max-steps": [["--max-steps", "3"], { issue: "unsupported-option", option: "maxSteps" }],
  "--extension": [["--extension", "x.ts"], { issue: "unsupported-option", option: "extensions" }],
  "--stall": [["--stall", "5"], { issue: "unsupported-option", option: "stall" }],
  "--prompt-file": [["--prompt-file", "x"], { issue: "unsupported-option", option: "promptFile" }],
} as const satisfies Record<string, readonly [readonly string[], RefusalFields]>;
type Generic = keyof typeof generic;
const isGeneric = (option: string): option is Generic => Object.hasOwn(generic, option);
const fieldsOf = (option: string): RefusalFields =>
  isGeneric(option) ? generic[option][1] : refusalFields[option as Extra | "timeout"];
// The refusal grid, plus each extra on the runtime inspection of every session
// harness: the runtime inspection takes none of them (docs/reference.md, "These
// extra options apply only to plain --argv").
type FieldCase = RefusalCase & {
  second?: Generic;
  conflict?: string;
  staticAgent?: true;
};

// Each adjacent pair distinguishes two priorities. Both directions reject
// implementations that always pick the first or last argument.
const launchPriority: Generic[] = [
  "--resume-last",
  "--write",
  "--no-write",
  "--shell",
  "--no-shell",
  "--sandbox",
  "--env",
  "--native-settings-fingerprint",
  "--isolation",
];
const pairs: [Generic, Generic][] = [
  ...launchPriority
    .slice(1)
    .map((flag, i): [Generic, Generic] => [launchPriority[i] as Generic, flag]),
  ["--native-approvals", "--resume-last"],
  ["--native-approvals", "--env"],
  ["--env", "--write"],
  ["--agent", "--skills"],
  ["--extension", "--isolation"],
  ["--stall", "--prompt-file"],
  ["--max-steps", "--agent"],
  ["--agent", "--isolation"],
  ["--agent", "--native-approvals"],
];
const refusalCombinations: FieldCase[] = timeoutHarnesses.flatMap((harness) =>
  (["--argv", "--runtime"] as const).flatMap((view) => {
    const common = { harness, view, base: session };
    return [
      ...pairs.flatMap(([a, b]) => [
        { ...common, option: a, second: b, added: [...generic[a][0], ...generic[b][0]] },
        { ...common, option: b, second: a, added: [...generic[b][0], ...generic[a][0]] },
      ]),
      ...["--capabilities", "--context", "--models"].map((conflict) => ({
        ...common,
        option: "--native-approvals",
        conflict,
        added: [conflict, "--native-approvals"],
      })),
    ];
  }),
);
// Read only the HCN side of the histories. An option may carry its value
// in the same token. Repeated scalar options use the last supplied value.
function previewInputs(flags: readonly string[]) {
  const boundary = flags.indexOf("--");
  const beforeTail = boundary < 0 ? flags : flags.slice(0, boundary);
  const options: string[] = [];
  for (let index = 0; index < beforeTail.length; index++) {
    const token = beforeTail[index] as string;
    // A detached prompt consumes its text even when it looks like a flag.
    if (token === "--prompt") index++;
    else options.push(token);
  }
  const indexOf = (key: string) =>
    options.findLastIndex((flag) => flag === key || flag.startsWith(`${key}=`));
  const value = (key: string) => {
    const index = indexOf(key);
    if (index < 0) return undefined;
    return options[index] === key ? options[index + 1] : options[index]?.slice(key.length + 1);
  };
  return {
    has: (key: string) => indexOf(key) >= 0,
    value,
    tail: boundary >= 0 && boundary + 1 < flags.length,
  };
}

function malformedMaxSteps(raw: string | undefined): boolean {
  return raw !== undefined && !(Math.abs(Number(raw)) <= Number.MAX_VALUE);
}

function expectedFields({
  harness,
  option,
  second,
  conflict,
  base,
  added,
  staticAgent,
}: FieldCase): RefusalFields {
  if (staticAgent) return agentRefusal(harness, added);
  if (conflict) return { issue: "invalid-option-value" };
  if (base.includes("--closed")) return fieldsOf(option);
  const first: RefusalFields =
    option === "--max-steps" && malformedMaxSteps(previewInputs(added).value(option))
      ? { issue: "invalid-option-value", option: "maxSteps" }
      : fieldsOf(option);
  if (!second) return first;
  if (!isGeneric(option)) {
    return option === "timeout" || accepted[harness].includes(option as Extra)
      ? fieldsOf("--agent")
      : fieldsOf(option);
  }
  const includes = (flag: string) => flag === option || flag === second;
  if (includes("--native-approvals") && harness !== "claude" && harness !== "pi") {
    return fieldsOf("--native-approvals");
  }
  const shared = launchPriority.find(includes);
  if (shared) return fieldsOf(shared);
  if (includes("--agent") && (harness === "cursor" || harness === "codex")) {
    if (harness === "cursor" && includes("--skills")) return fieldsOf("--skills");
    return fieldsOf("--agent");
  }
  return first;
}

function agentPairs(): FieldCase[] {
  const cases: FieldCase[] = [];
  const options = {
    ...extras,
    timeout: ["--timeout", "5"],
    "--max-steps": generic["--max-steps"][0],
  };
  for (const harness of ["codex", "cursor"] as const) {
    const resume = ["--resume", harness === "cursor" ? `agent-${id}` : id];
    for (const [option, flags] of Object.entries(options)) {
      if (option === "native tail") continue;
      for (const view of ["--argv", "--runtime"] as const) {
        for (const suffix of [[], resume]) {
          if (option === "--max-steps" && !suffix.length) continue; // already in pairs
          const agent = generic["--agent"][0];
          for (const added of [
            [...flags, ...agent],
            [...agent, ...flags],
          ]) {
            cases.push({
              harness,
              view,
              base: [...session, ...suffix],
              option,
              second: "--agent",
              added,
            });
          }
        }
      }
    }
    for (const [option, second] of [
      ["--max-steps", "--agent"],
      ["--agent", "--max-steps"],
    ] as const) {
      cases.push({
        harness,
        view: "--argv",
        base: [...session, "--closed"],
        option,
        second,
        added: [...generic[option][0], ...generic[second][0]],
      });
    }
  }
  return cases;
}

// The fixture outcomes constrain which refusal wins when options overlap.
// No descriptor or production validation code supplies these expectations.
function agentRefusal(harness: string, flags: readonly string[]): RefusalFields {
  const { has, value, tail } = previewInputs(flags);
  const unsupported = (option: string): RefusalFields => ({ issue: "unsupported-option", option });
  if (has("--native-approvals")) return fieldsOf("--native-approvals");
  const shared = launchPriority.find(has);
  if (shared) return fieldsOf(shared);
  if (has("--resume") && has("--session-id")) return { issue: "mutually-exclusive-options" };
  const identity = value("--resume") ?? value("--session-id");
  if (
    identity !== undefined &&
    identity !== id &&
    !(harness === "cursor" && identity === `agent-${id}`)
  )
    return { issue: "invalid-option-value" };
  const invalid = (option: string): RefusalFields => ({ issue: "invalid-option-value", option });
  const questions = value("--questions");
  if (questions !== undefined && !["ask", "assume", "none"].includes(questions))
    return invalid("questions");
  const seconds = Number(value("--timeout"));
  if (has("--timeout") && !(seconds >= 0 && seconds % 1 === 0)) return invalid("timeout");
  if (malformedMaxSteps(value("--max-steps"))) return invalid("maxSteps");
  if (harness === "cursor" && (value("--session-id") === id || value("--resume") === id))
    return { issue: "invalid-option-value" };
  if (has("--setting-sources") && harness === "codex") return unsupported("settingSources");
  const sources = value("--setting-sources")
    ?.split(",")
    .map((source) => source.trim());
  if (
    sources &&
    (new Set(sources).size !== sources.length ||
      sources.some((source) => !["user", "project"].includes(source)))
  )
    return invalid("settingSources");
  if (tail) return refusalFields["native tail"];
  if (has("--tools")) return unsupported("tools");
  if (has("--exclude-tools")) return unsupported("excludeTools");
  if (has("--no-tools")) return unsupported("discovery.tools");
  if (has("--autonomy") || has("--no-autonomy")) return unsupported("autonomy");
  if (has("--access")) return unsupported("access");
  if (harness === "cursor" && has("--system-prompt")) return unsupported("systemPrompt");
  if (has("--append-system-prompt")) return unsupported("appendSystemPrompt");
  for (const facet of ["no-instruction-files", "no-extensions", "no-skills"] as const) {
    if (has(`--${facet}`)) return refusalFields[facet];
  }
  if (value("--system-prompt")?.trim() === "") return invalid("systemPrompt");
  if (harness === "cursor" && /[^,\s]/.test(value("--skills") ?? "")) return fieldsOf("--skills");
  if (["unknown", ""].includes(value("--model") ?? "default")) return { issue: "unknown-model" };
  if (["invalid", ""].includes(value("--effort") ?? "default"))
    return { issue: "unknown-effort", option: "effort" };
  if (has("--context-window") && harness === "cursor") return unsupported("contextWindow");
  const context = Number(value("--context-window"));
  if (has("--context-window") && !(context >= 1 && context <= 272000 && context % 1 === 0))
    return invalid("contextWindow");
  if (has("--provider")) return unsupported("provider");
  return fieldsOf("--agent");
}

// A native tail must come last. Test both orders of every ordinary pair.
function staticAgentCases(): FieldCase[] {
  const cases: FieldCase[] = [];
  const agent = generic["--agent"][0];
  for (const harness of ["codex", "cursor"] as const) {
    const resume = ["--resume", harness === "cursor" ? `agent-${id}` : id];
    const permissions = [
      ["--tools", "read"],
      ["--exclude-tools", "read"],
      ["--no-tools"],
      ["--autonomy"],
      ["--access", "read"],
    ];
    const inputs: readonly (readonly string[])[] = [
      ...permissions.flatMap((left, index) =>
        permissions.slice(index + 1).flatMap((right) => [
          [...left, ...right],
          [...right, ...left],
        ]),
      ),
      ...launchPriority.map((key) => generic[key][0]),
      generic["--native-approvals"][0],
      ["--no-tools"],
      ["--tools", "read"],
      ["--exclude-tools", "read"],
      ["--autonomy"],
      ["--no-autonomy"],
      ["--access", "read"],
      ["--max-steps=Infinity"],
      ["--max-steps=1e999"],
      ["--max-steps=1.5"],
      ["--max-steps=0"],
      ["--max-steps=10001"],
      ["--system-prompt="],
      ["--system-prompt= "],
      ["--append-system-prompt="],
      ["--system-prompt=hi", "--append-system-prompt=bye"],
      ["--prompt", "--native-approvals"],
      ["--prompt=--native-approvals"],
      ["--prompt", "--env"],
      ["--prompt", "--no-skills"],
      ["--prompt", "--timeout=bad"],
      ["--timeout=Infinity"],
      ["--timeout=-1"],
      ["--timeout=0.5"],
      ["--questions="],
      ["--setting-sources=bogus"],
      ["--setting-sources="],
      ["--effort="],
      ["--model="],
      ["--provider="],
      ["--context-window=bad"],
      ...["0", "1", "1.5", "272000", "272001"].map((n) => [`--context-window=${n}`]),
      ["--setting-sources=user,user"],
      ["--setting-sources=project,project"],
      ["--setting-sources=user,project"],
      ["--setting-sources=project,user"],
      ["--setting-sources=user, user"],
      ["--system-prompt=", "--no-skills"],
      ["--skills=sample", "--system-prompt="],
      ...[
        "--model=unknown",
        "--effort=invalid",
        "--context-window=bad",
        "--provider=sample",
      ].flatMap((left, index, all) =>
        all.slice(index + 1).flatMap((right) => [
          [left, right],
          [right, left],
        ]),
      ),
      ["--access=bad"],
      ["--tools="],
      ["--exclude-tools="],
      ["--skills", "sample"],
      ["--skills="],
      ["--skills=sample"],
      ["--skills= , "],
      ["--skills=sample", "--skills="],
      ["--skills=", "--skills=sample"],
      ["--skills", " , , "],
      ["--skills", " , sample, "],
      ["--skills", "sample", "--no-skills"],
      ["--skills", "sample", "--", "--native-flag"],
      ["--skills", "sample", "--provider", "sample"],
      ["--skills", "sample", "--model", "unknown"],
      ["--skills", "sample", "--effort", "invalid"],
      ["--provider", "sample"],
      ["--context-window", "100000"],
      ["--setting-sources", "user"],
      ["--memory"],
      ["--no-memory"],
      ["--effort", "high"],
      ["--model", "unknown"],
      ["--no-skills", "--no-extensions"],
      ["--no-extensions", "--no-skills"],
      ["--no-skills", "--no-extensions", "--no-instruction-files"],
      ["--no-tools", "--no-skills"],
      ["--", "--native-flag"],
      ["--", "--native-approvals"],
      ["--", "--resume", "bad"],
      ["--", "--timeout", "bad"],
      ["--", "--env", "A=B"],
      ["--", "--skills=sample"],
      ["--", "--no-skills"],
      ["--questions", "bad"],
      ["--timeout", "bad"],
      ["--effort", "invalid"],
      ["--setting-sources", "user", "--", "--native-flag"],
      ["--max-steps", "bad"],
      ["--max-steps", "bad", "--timeout", "bad"],
      ["--timeout", "bad", "--max-steps", "bad"],
      ["--max-steps", "bad", "--questions", "bad", "--timeout", "bad"],
    ];
    for (const view of ["--argv", "--runtime"] as const) {
      const valid = harness === "cursor" ? `agent-${id}` : id;
      const identities = [
        [`--resume=${valid}`, `--session-id=${valid}`],
        [`--session-id=${valid}`, `--resume=${valid}`],
        ["--resume", valid, "--session-id", valid],
        ["--session-id", valid, "--resume", valid],
        ...["--session-id", "--resume"].flatMap((flag) => [
          [flag, valid],
          [flag, "bad"],
          [flag, "bad", "--timeout", "bad"],
          ...(harness === "cursor"
            ? [
                [flag, id],
                [flag, id, "--", "--native-flag"],
                [flag, id, "--timeout", "bad"],
                [flag, id, "--questions", "bad"],
                [flag, id, "--max-steps", "bad"],
              ]
            : []),
        ]),
      ];
      for (const flags of identities) {
        const orders = [[...agent, ...flags]];
        if (!flags.includes("--")) orders.push([...flags, ...agent]);
        for (const added of orders)
          cases.push({ harness, view, base: session, option: "--agent", added, staticAgent: true });
      }
    }
    for (const flags of inputs) {
      for (const view of ["--argv", "--runtime"] as const) {
        for (const suffix of [[], resume]) {
          if (!suffix.length && ["--isolation", "--native-approvals"].includes(flags[0] ?? ""))
            continue;
          const orders = [[...agent, ...flags]];
          if (!flags.includes("--")) orders.push([...flags, ...agent]);
          for (const added of orders)
            cases.push({
              harness,
              view,
              base: [...session, ...suffix],
              option: "--agent",
              added,
              staticAgent: true,
            });
        }
      }
    }
  }
  return cases;
}

function maxStepCases(): FieldCase[] {
  const cases: FieldCase[] = [];
  for (const harness of timeoutHarnesses) {
    const resume = ["--resume", harness === "cursor" ? `agent-${id}` : id];
    const option = "--max-steps";
    for (const view of ["--argv", "--runtime"] as const) {
      for (const suffix of [[], resume]) {
        const base = [...session, ...suffix];
        for (const value of ["bad", "Infinity", "1e999", "0", "-1", "0.5", "1.5", "10001", ""]) {
          cases.push({ harness, view, base, option, added: [`${option}=${value}`] });
        }
        for (const value of ["bad", "Infinity", "1e999", "1", "10000"]) {
          cases.push({ harness, view, base, option, added: [option, value] });
        }
        cases.push({
          harness,
          view,
          base,
          option,
          second: "--env",
          added: [option, "bad", ...generic["--env"][0]],
        });
        cases.push(
          {
            harness,
            view,
            base,
            option,
            second: "--stall",
            added: [option, "bad", ...generic["--stall"][0]],
          },
          {
            harness,
            view,
            base,
            option: "--stall",
            second: option,
            added: [...generic["--stall"][0], option, "bad"],
          },
        );
      }
    }
    if (harness === "codex" || harness === "cursor")
      cases.push({
        harness,
        view: "--argv",
        base: [...session, "--closed"],
        option,
        added: [option, "bad"],
      });
  }
  return cases;
}

const fieldCases: FieldCase[] = [
  ...refusalCases,
  ...timeoutHarnesses.flatMap((harness) =>
    (Object.keys(extras) as Extra[]).map((option) => ({
      view: "--runtime" as const,
      harness,
      option,
      base: [...session, "--resume", harness === "cursor" ? `agent-${id}` : id],
      added: [...extras[option]],
    })),
  ),
  ...timeoutHarnesses.flatMap((harness) =>
    (Object.keys(generic) as Generic[]).flatMap((option) => [
      { view: "--argv" as const, harness, option, base: session, added: [...generic[option][0]] },
      {
        view: "--runtime" as const,
        harness,
        option,
        base: [...session, "--resume", harness === "cursor" ? `agent-${id}` : id],
        added: [...generic[option][0]],
      },
    ]),
  ),
  ...refusalCombinations,
  ...agentPairs(),
  ...staticAgentCases(),
  ...maxStepCases(),
];
const fieldIndex = (view: RefusalCase["view"], harness: string, option: string) =>
  fieldCases.findIndex((c) => c.view === view && c.harness === harness && c.option === option);

// The refusal as a caller reads it: the exit status, each record's kind and
// the failure line's issue, option and facet. Each field is ["present", value]
// or ["absent"], so a missing field differs from every value the line could
// carry, null, a number or the string "absent" included; a reply that is not a
// failure record reads as kind null.
function refusalRecord(reply: Reply, conflict?: string) {
  const record = (line: unknown) =>
    line !== null && typeof line === "object" && !Array.isArray(line)
      ? (line as Record<string, unknown>)
      : undefined;
  const first = record(reply.lines[0]);
  const field = (key: string) =>
    first !== undefined && Object.hasOwn(first, key) ? ["present", first[key]] : ["absent"];
  return {
    status: reply.status,
    kinds: reply.lines.map((line) => record(line)?.kind ?? null),
    issue: field("issue"),
    option: field("option"),
    facet: field("facet"),
    ...(conflict ? { nativeApproval: field("nativeApproval") } : {}),
    crashed: reply.error !== undefined,
  };
}
type RefusalRecord = ReturnType<typeof refusalRecord>;

oracleProperty({
  id: "session-preview-refusal-fields",
  owns: ["src/cli/inspect.ts#inspect", "src/cli/inspect-session.ts#inspectSessionRuntime"],
  law: {
    statement:
      "For every session harness, the session argv preview refuses each of --system-prompt, --append-system-prompt, --no-skills, --no-extensions, --no-instruction-files and a native tail that its launch refuses with the same issue, option and facet as the launch; the session runtime inspection refuses --timeout and those five options with issue unsupported-option and the option's canonical name, and a native tail with issue unsupported-passthrough; both views refuse --sandbox, --write, --no-write, --shell, --no-shell, --isolation, --resume-last, --env and --native-settings-fingerprint with issue invalid-option-value and the option's name, as the launch refuses them, and --skills, --agent, --native-approvals, valid --max-steps, --extension, --stall and --prompt-file with issue unsupported-option and the option's name; when plain previews select --max-steps they report invalid-option-value and maxSteps for a nonfinite value, leaving earlier refusals and closed behavior intact. Plain Codex and Cursor previews with --agent honor all static launch refusals before agent, including native tails, permissions, prompts, discovery and turn options. The tested plain pairs follow static launch checks (native approvals first only without an approval channel, unsupported session prompts and discovery facets before agent on Codex and Cursor, agent before a valid timeout and accepted prompts). Closed argv keeps argument order for agent and max steps. With agent, Cursor refuses any nonempty skill selection before agent, after discovery and before provider. Empty selections and Codex leave agent first. Previews never resolve names, so launch can reject an unknown name separately. Without a static refusal the preview uses argument order. Conflicting views with native approvals retain the unnamed invalid-option-value refusal and preflight evidence. Each refusal exits 2 with a failure then done.",
    authority:
      "Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-16, issue #602: a session preview refusal names the refused option in the refusal's own fields, in the vocabulary the launch's refusal uses (src/interpretation/refusal.ts RefusalOption, DiscoveryFacet); for the runtime inspection, issue unsupported-option and the option's canonical name. The same day the law was narrowed to these options and a native tail. Decision by Kevin Frilot, 2026-12-16, issue #607: every other option the session preview refuses names itself, with the launch's issue and option where the launch refuses it and unsupported-option and the name where some launch takes it; RefusalOption gains env, stall and promptFile. Decision for #611 on the same date extends the law to combined flags and conflicting views, including all static refusals before named agents on plain Codex and Cursor previews, and preserving closed behavior. The maintainer also approved checking nonempty Cursor skill selections before agent without consulting the registry, including unknown names. The maintainer approved matching launch for malformed max steps when selected on both plain views of all five session harnesses.",
    limits:
      "The same single-extra grid as preview refusal, plus the six extras on a resumed runtime inspection of each session harness, plus the sixteen spellings of issue #607 on both views of each session harness, one synthetic value each, no user configuration. Closed controls cover the agent and max steps argv pair and malformed max steps on Codex and Cursor. Plain max steps cases cover bad, Infinity, overflow, empty, negative, zero, fractions, 1, 10000, 10001 and priority against env and stall. Joined ID aliases, flag-like prompt text and HCN-looking native arguments check the option boundary. Agent controls include empty prompts, invalid and duplicate setting sources, every pair of model, effort, context and provider refusals in both orders, nonfinite max steps, fractional timeouts and empty model or effort values. Only the fixture UUID and its SDK spelling model valid identities. Agent cases include every pair of permission dimensions in both orders, setting sources, a synthetic unknown model, and malformed questions, timeout, max steps and effort. Invalid questions precede invalid timeout, which precedes invalid max steps. Skill inputs include empty, comma-separated, joined and repeated selections. Identity cases distinguish conflicting aliases and malformed IDs before controls from bare Cursor UUIDs after controls. Registry checks and live services are outside the grid. Combined cases cover selected pairs in both orders and both views, plus each view with --native-approvals and one of --capabilities, --models or --context. Only these conflicts check nativeApproval. The check reads the exit status, each record's kind and the failure line's issue, option and facet; supportedBy, hint and the message wording are outside this law.",
  },
  histories: {
    enumerated: fieldCases,
    states: [
      ...timeoutHarnesses,
      "runtime extra",
      "runtime timeout",
      "native tail",
      "generic option",
      "combined flags",
      "mode conflict",
    ],
  },
  label: ({ view, harness, added, base }) => `${harness} ${view} ${[...base, ...added].join(" ")}`,
  reached: ({ view, harness, option, second, conflict, staticAgent }) => [
    ...(second || staticAgent ? ["combined flags"] : []),
    ...(conflict ? ["mode conflict"] : []),
    harness,
    ...(isGeneric(option)
      ? ["generic option"]
      : view === "--runtime"
        ? [option === "timeout" ? "runtime timeout" : "runtime extra"]
        : []),
    ...(option === "native tail" ? ["native tail"] : []),
  ],
  // A refusal exits 2 with a failure then done (docs/reference.md, Refusals);
  // the fields come from the table, and a field it does not name is absent.
  model: (plan) => {
    const fields = expectedFields(plan);
    const owed = (value: string | undefined) =>
      value === undefined ? ["absent"] : ["present", value];
    return {
      status: 2,
      kinds: ["failure", "done"],
      issue: owed(fields.issue),
      option: owed(fields.option),
      facet: owed(fields.facet),
      ...(plan.conflict
        ? {
            nativeApproval: [
              "present",
              {
                phase: "preflight",
                process: "not-attempted",
                prompt: "not-submitted",
                reason: "request-refused",
              },
            ],
          }
        : {}),
      crashed: false,
    };
  },
  driver: async ({ view, harness, base, added, conflict }, observe) => {
    observe(
      "refusal",
      refusalRecord(
        await withoutSpawn(view, () => preview({ harness, args: [...base, ...added], view })),
        conflict,
      ),
    );
  },
  check: (_history, trace, expected) =>
    differs("refusal", "refusal fields", trace[0]?.value, expected) ?? pass,
  calibrations: [
    {
      name: "max steps masks an unsupported Cursor agent",
      law: "refusal fields",
      history: {
        enumerated: fieldCases.findIndex(
          (c) => c.harness === "cursor" && c.option === "--max-steps" && c.second === "--agent",
        ),
      },
      corrupt: (trace) => [
        {
          checkpoint: "refusal",
          value: { ...(trace[0]?.value as RefusalRecord), option: ["present", "maxSteps"] },
        },
      ],
    },
    {
      name: "argument order overrides launch order",
      law: "refusal fields",
      history: {
        enumerated: fieldCases.findIndex(
          (c) => c.option === "--native-settings-fingerprint" && c.second === "--env",
        ),
      },
      corrupt: (trace) => [
        {
          checkpoint: "refusal",
          value: {
            ...(trace[0]?.value as RefusalRecord),
            option: ["present", "nativeSettingsFingerprint"],
          },
        },
      ],
    },
    {
      name: "a mode conflict loses preflight evidence",
      law: "refusal fields",
      history: { enumerated: fieldCases.findIndex((c) => c.conflict === "--models") },
      corrupt: (trace) => [
        {
          checkpoint: "refusal",
          value: { ...(trace[0]?.value as RefusalRecord), nativeApproval: ["absent"] },
        },
      ],
    },
    {
      name: "a cursor refusal that names no option",
      law: "refusal fields",
      history: { enumerated: fieldIndex("--argv", "cursor", "no-skills") },
      corrupt: (trace) => {
        const value = trace[0]?.value as RefusalRecord;
        return [
          { checkpoint: "refusal", value: { ...value, option: ["absent"], facet: ["absent"] } },
        ];
      },
    },
    {
      name: "a discovery refusal with the wrong facet",
      law: "refusal fields",
      history: { enumerated: fieldIndex("--argv", "codex", "no-extensions") },
      corrupt: (trace) => {
        const value = trace[0]?.value as RefusalRecord;
        return [{ checkpoint: "refusal", value: { ...value, facet: ["present", "skills"] } }];
      },
    },
    {
      name: "a runtime timeout refusal with the bad-value issue",
      law: "refusal fields",
      history: { enumerated: fieldIndex("--runtime", "claude", "timeout") },
      corrupt: (trace) => {
        const value = trace[0]?.value as RefusalRecord;
        return [
          {
            checkpoint: "refusal",
            value: { ...value, issue: ["present", "invalid-option-value"] },
          },
        ];
      },
    },
    {
      name: "a native tail refusal that names an option",
      law: "refusal fields",
      history: { enumerated: fieldIndex("--argv", "cursor", "native tail") },
      corrupt: (trace) => {
        const value = trace[0]?.value as RefusalRecord;
        return [{ checkpoint: "refusal", value: { ...value, option: ["present", 42] } }];
      },
    },
    {
      name: 'a native tail refusal whose option is the string "absent"',
      law: "refusal fields",
      history: { enumerated: fieldIndex("--argv", "codex", "native tail") },
      corrupt: (trace) => {
        const value = trace[0]?.value as RefusalRecord;
        return [{ checkpoint: "refusal", value: { ...value, option: ["present", "absent"] } }];
      },
    },
    {
      name: "a native tail refusal with a null facet",
      law: "refusal fields",
      history: { enumerated: fieldIndex("--runtime", "codex", "native tail") },
      corrupt: (trace) => {
        const value = trace[0]?.value as RefusalRecord;
        return [{ checkpoint: "refusal", value: { ...value, facet: ["present", null] } }];
      },
    },
    {
      name: "a runtime refusal with the right fields that exits 0 and never ends",
      law: "refusal fields",
      history: { enumerated: fieldIndex("--runtime", "pi", "system-prompt") },
      corrupt: (trace) => {
        const value = trace[0]?.value as RefusalRecord;
        return [{ checkpoint: "refusal", value: { ...value, status: 0, kinds: ["failure"] } }];
      },
    },
    {
      name: "a sandbox refusal that names no option",
      law: "refusal fields",
      history: { enumerated: fieldIndex("--argv", "claude", "--sandbox") },
      corrupt: (trace) => {
        const value = trace[0]?.value as RefusalRecord;
        return [{ checkpoint: "refusal", value: { ...value, option: ["absent"] } }];
      },
    },
    {
      name: "a finite max steps selection rejected for exceeding the advertised range",
      law: "refusal fields",
      history: {
        enumerated: fieldCases.findIndex(
          (c) =>
            c.option === "--max-steps" &&
            c.added.length === 1 &&
            c.added[0] === "--max-steps=10001",
        ),
      },
      corrupt: (trace) => {
        const value = trace[0]?.value as RefusalRecord;
        return [
          {
            checkpoint: "refusal",
            value: { ...value, issue: ["present", "invalid-option-value"] },
          },
        ];
      },
    },
    {
      name: "a preview gap refused as a bad value",
      law: "refusal fields",
      history: { enumerated: fieldIndex("--runtime", "pi", "--max-steps") },
      corrupt: (trace) => {
        const value = trace[0]?.value as RefusalRecord;
        return [
          {
            checkpoint: "refusal",
            value: { ...value, issue: ["present", "invalid-option-value"] },
          },
        ];
      },
    },
    {
      name: "a --no-write refusal named after its spelling",
      law: "refusal fields",
      history: { enumerated: fieldIndex("--argv", "antigravity", "--no-write") },
      corrupt: (trace) => {
        const value = trace[0]?.value as RefusalRecord;
        return [{ checkpoint: "refusal", value: { ...value, option: ["present", "noWrite"] } }];
      },
    },
    {
      name: "an accepted extra",
      law: "refusal fields",
      history: { enumerated: fieldIndex("--runtime", "pi", "system-prompt") },
      corrupt: () => [
        {
          checkpoint: "refusal",
          value: {
            status: 0,
            kinds: [null],
            issue: ["absent"],
            option: ["absent"],
            facet: ["absent"],
            crashed: false,
          },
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

// A harness without sessions must also refuse when option validation
// precedes the session-mode check. No approval channel exists to inspect.
for (const harness of harnesses) {
  if (sessionForms[harness] === null) {
    modeCases.push({
      harness,
      mode: "headless-session",
      args: [...session, "--native-approvals", "--env", "A=1"],
    });
  }
}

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
  label: ({ harness, mode, args }) =>
    `${harness} ${mode}${args.includes("--env") ? " with refused options" : ""}`,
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
const requests = harnesses.flatMap((harness) => [
  { harness, args: prompt, valid: true },
  ...invalid.map((args) => ({ harness, args, valid: false })),
]);
requests.push(
  ...[
    ["--system-prompt", ""],
    ["--timeout", "1.5"],
    ["--setting-sources", "user", "--no-extensions"],
  ].map((args) => ({ harness: "claude" as const, args: [...session, ...args], valid: false })),
  // --cwd is refused only beside --closed: a plain session preview takes it.
  ...(["claude", "codex", "pi"] as const).map((harness) => ({
    harness,
    args: [...session, "--cwd", "."],
    valid: true,
  })),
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
  reached: ({ valid }) => [valid ? "valid" : "invalid"],
  model: ({ valid }) => (valid ? 0 : 2),
  driver: ({ harness, args }, observe) => drive({ harness, args }, observe),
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
const memoryOff: Record<(typeof memoryHarnesses)[number], { switches: string[][]; env?: string }> =
  {
    claude: { switches: [], env: "CLAUDE_CODE_DISABLE_AUTO_MEMORY=1" },
    codex: { switches: [["--disable", "memories"]] },
    pi: { switches: [] },
  };
const memoryCases = memoryHarnesses.flatMap((harness) =>
  memoryInputs.flatMap((input) => memoryOrigins.map((origin) => ({ harness, input, origin }))),
);

// The observation: every memory switch in argv, in order (a feature flag naming
// memories, or a config override of it), and which memory variables the `env:`
// line names. A later switch can undo an earlier one, so all of them count.
function memoryRendering(result: Reply) {
  const argv = argvOf(result);
  if (!argv) return undefined;
  const switches = argv.flatMap((token, i) => {
    const next = argv[i + 1] ?? "";
    if ((token === "--disable" || token === "--enable") && next === "memories")
      return [[token, next]];
    // Codex takes a config override as -c or --config, the value as the
    // next token or attached (-cKEY=V, -c=KEY=V, --config=KEY=V). It splits
    // on the first '=' and trims the key, whitespace and newlines included,
    // so the key must be memories itself (or a table under it), never a
    // longer name such as memories-extra.
    const attached = /^(?:(-c)=?|(--config)=)([\s\S]+)$/.exec(token);
    const [flag, setting] =
      token === "-c" || token === "--config"
        ? [token, next]
        : attached !== null
          ? [(attached[1] ?? attached[2]) as string, attached[3] as string]
          : [undefined, ""];
    if (flag !== undefined && /^(features\.)?memories\s*[=.]/.test(setting.trimStart()))
      return [[flag, setting]];
    return [];
  });
  const line = (result.stderr ?? "").split("\n").find((l) => l.startsWith("env: ")) ?? "";
  const env = line
    .slice("env: ".length)
    .split(" ")
    .filter((entry) => entry.includes("MEMORY"));
  return { switches, env };
}

// One memory preview: the session grammar, the memory input, then the origin.
async function memoryPreview(
  { harness, input, origin }: (typeof memoryCases)[number],
  observe: (checkpoint: "exit", value: Reply) => void,
) {
  const args = [
    ...session,
    ...(input === "omitted" ? [] : [input]),
    ...(origin === "fresh" ? [] : [origin, id]),
  ];
  observe("exit", await preview({ harness, args }, { stderr: true }));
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
      switches: off ? rendering.switches : [],
      env: off && rendering.env !== undefined ? [rendering.env] : [],
    };
  },
  driver: memoryPreview,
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
    {
      name: "codex memory off, then enabled again through -c=",
      law: "memory rendering",
      history: { enumerated: memoryCases.findIndex((c) => c.harness === "codex") },
      corrupt: (trace) => [
        {
          checkpoint: "exit",
          value: {
            ...reply(trace),
            lines: [[...(argvOf(reply(trace)) ?? []), "-c=features.memories=true"]],
          },
        },
      ],
    },
    {
      name: "codex memory off, then enabled again through a key Codex trims",
      law: "memory rendering",
      history: { enumerated: memoryCases.findIndex((c) => c.harness === "codex") },
      corrupt: (trace) => [
        {
          checkpoint: "exit",
          value: {
            ...reply(trace),
            lines: [[...(argvOf(reply(trace)) ?? []), "--config", " features.memories=true"]],
          },
        },
      ],
    },
    {
      name: "codex memory off, then enabled again through -c= with a newline before the key",
      law: "memory rendering",
      history: { enumerated: memoryCases.findIndex((c) => c.harness === "codex") },
      corrupt: (trace) => [
        {
          checkpoint: "exit",
          value: {
            ...reply(trace),
            lines: [[...(argvOf(reply(trace)) ?? []), "-c=\nfeatures.memories=true"]],
          },
        },
      ],
    },
    {
      name: "codex memory off, then enabled again through the long --config spelling",
      law: "memory rendering",
      history: { enumerated: memoryCases.findIndex((c) => c.harness === "codex") },
      corrupt: (trace) => [
        {
          checkpoint: "exit",
          value: {
            ...reply(trace),
            lines: [[...(argvOf(reply(trace)) ?? []), "--config", "features.memories=true"]],
          },
        },
      ],
    },
    {
      name: "codex memory off, then enabled again",
      law: "memory rendering",
      history: { enumerated: memoryCases.findIndex((c) => c.harness === "codex") },
      corrupt: (trace) => [
        {
          checkpoint: "exit",
          value: {
            ...reply(trace),
            lines: [["codex", "app-server", "--disable", "memories", "--enable", "memories"]],
          },
        },
      ],
    },
  ],
});

// The resume note: the memory grid again, observing the divergence line. The
// line's text is the documented one (docs/reference.md, Machine session).
oracleProperty({
  id: "preview-resume-memory",
  owns: ["src/cli/inspect-session.ts#inspectSessionRuntime"],
  law: {
    statement:
      "For every codex session preview with --resume that the preview accepts (a plain session; a closed preview refuses --resume), stderr carries the divergence line that memory follows the thread's start; a fresh or --session-id preview and a claude or pi resume carry none.",
    authority:
      "Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-15: issue #577. docs/reference.md, Machine session.",
    limits: "No user configuration and no store lookup; the three session harnesses with memory.",
  },
  histories: {
    enumerated: memoryCases,
    states: [...memoryHarnesses, ...memoryInputs, ...memoryOrigins],
  },
  label: ({ harness, input, origin }) => `${harness} ${input} ${origin}`,
  reached: ({ harness, input, origin }) => [harness, input, origin],
  model: ({ harness, input, origin }) =>
    harness === "codex" && origin === "--resume"
      ? [
          `divergence: memory = ${input === "--memory"} applies to threads codex starts; a resumed codex thread keeps the memory context it recorded when it started`,
        ]
      : [],
  driver: memoryPreview,
  check: (_, trace, expected) => {
    const result = reply(trace);
    if (!argvOf(result)) return violation("exit", "expected a valid preview", "resume note");
    const notes = (result.stderr ?? "")
      .split("\n")
      .filter((line) => line.startsWith("divergence: "));
    return differs("exit", "resume note", notes, expected) ?? pass;
  },
  calibrations: [
    {
      name: "a codex resume without the note",
      law: "resume note",
      history: {
        enumerated: memoryCases.findIndex((c) => c.harness === "codex" && c.origin === "--resume"),
      },
      corrupt: (trace) => [{ checkpoint: "exit", value: { ...reply(trace), stderr: "" } }],
    },
  ],
});

// The closed launch, as .evidence/codex-closed-session/verification.md records
// it: the memory-off pair and the verified switches, in order.
const closedSwitches = [
  ...[
    "memories",
    "plugins",
    "hooks",
    "apps",
    "shell_tool",
    "unified_exec",
    "image_generation",
    "view_image",
    "multi_agent",
    "multi_agent_v2",
    "sleep_tool",
    "goals",
    "browser_use",
    "computer_use",
    "tool_suggest",
    "code_mode",
    "code_mode_host",
    "in_app_browser",
    "default_mode_request_user_input",
    "model_catalog_lookup",
    "model_catalog_in_context",
    "shell_snapshot",
  ].flatMap((feature) => ["--disable", feature]),
  "--enable",
  "skip_host_skill_discovery",
  ...[
    'web_search="disabled"',
    "project_doc_max_bytes=0",
    "include_permissions_instructions=false",
    "include_apps_instructions=false",
    "include_collaboration_mode_instructions=false",
    "include_environment_context=false",
    "skills.include_instructions=false",
    "skills.bundled.enabled=false",
    "tools.experimental_request_user_input={enabled=false}",
    'approval_policy="never"',
    'sandbox_mode="read-only"',
    "project_root_markers=[]",
  ].flatMap((setting) => ["-c", setting]),
];

// Each history names its dedicated home and what rides beside --closed. A valid
// launch varies the origin and the system prompt; each refusal varies one thing.
// The multiline prompts' second line reads like a catalog line, after a line
// feed or a lone carriage return: the argv keeps it verbatim, and the stderr
// diagnostics, read with either as a line break, must still carry one
// catalog line.
// A closed session never resumes, so its origins are a fresh thread, with or
// without a caller's id.
const closedOrigins = ["fresh", "--session-id"] as const;
const closedPrompts = {
  none: null,
  plain: "guide",
  multiline: "guide\ncatalog: {}",
  carriage: "guide\rcatalog: {}",
  literal: "true",
  escapes: ' say "hi" \\ \t\u0001\u007f ',
} as const;
type ClosedPrompt = keyof typeof closedPrompts;
type ClosedCase =
  | { kind: "valid"; origin: (typeof closedOrigins)[number]; prompt: ClosedPrompt }
  | { kind: "beside"; flag: string[] }
  | { kind: "view"; view: "--capabilities" | "--runtime" }
  | { kind: "home"; home: "unset" | "default" | string };
const forbiddenFiles = ["AGENTS.md", "AGENTS.override.md", "config.toml", "hooks.json"];
// The refusal issues docs/reference.md (Refusals) lists, transcribed rather
// than imported so the model does not share the code's vocabulary.
const REFUSAL_ISSUES = new Set([
  "unsupported-option",
  "unsupported-option-facet",
  "extension-option-unavailable",
  "unsupported-on-resume",
  "invalid-option-value",
  "unknown-effort",
  "unknown-model",
  "invalid-env",
  "invalid-tool-grant",
  "unknown-tool-name",
  "mutually-exclusive-options",
  "prompt-flag-injection",
  "no-autonomy-mode",
  "no-session-mode",
  "native-settings-unavailable",
  "native-settings-changed",
  "unsupported-passthrough",
  "config-invalid",
]);

const closedCases: ClosedCase[] = [
  ...closedOrigins.flatMap((origin) =>
    (Object.keys(closedPrompts) as ClosedPrompt[]).map((prompt) => ({
      kind: "valid" as const,
      origin,
      prompt,
    })),
  ),
  ...[
    ["--cwd", "."],
    ["--skills="],
    ["--skills", "demo"],
    ["--memory"],
    ["--runtime"],
    ["--native-approvals"],
    ["--resume", id],
    ["--resume-last"],
    // A native tail comes last, after the separator: a config override, a
    // native flag with a value, and a lone native flag.
    ["--", "-c", "model=fixture"],
    ["--", "--sandbox", "read-only"],
    ["--", "--yolo"],
  ].map((flag) => ({ kind: "beside" as const, flag })),
  ...(["--capabilities", "--runtime"] as const).map((view) => ({ kind: "view" as const, view })),
  ...["unset", "default", ...forbiddenFiles].map((home) => ({ kind: "home" as const, home })),
];
const promptLabels: Record<ClosedPrompt, string> = {
  none: "",
  plain: " prompt",
  multiline: " multiline prompt",
  carriage: " carriage-return prompt",
  literal: " TOML-literal prompt",
  escapes: " escaped prompt",
};
const closedLabel = (c: ClosedCase) =>
  c.kind === "valid"
    ? `valid ${c.origin}${promptLabels[c.prompt]}`
    : c.kind === "beside"
      ? c.flag[0] === "--"
        ? `beside a native tail ${c.flag.slice(1).join(" ")}`
        : `beside ${c.flag[0]}${c.flag[0] === "--skills" ? ` ${c.flag[1]}` : ""}`
      : c.kind === "view"
        ? `in the ${c.view} inspection`
        : `home ${c.home}`;

// What Codex reads from `-c instructions=<value>`. It parses the value as TOML
// first, so the law asks for a TOML basic string (TOML 1.0, Basic strings):
// quotes around the text, with a backslash escape for a quote, a backslash and
// every control character but tab. A value that is not one would be Codex's
// guess (it trims the raw text and strips quotes), so it reads as a marker.
const BASIC_ESCAPES: Record<string, string> = {
  b: "\b",
  t: "\t",
  n: "\n",
  f: "\f",
  r: "\r",
  '"': '"',
  "\\": "\\",
};
function readTomlBasicString(value: string): string | undefined {
  if (value.length < 2 || !value.startsWith('"') || !value.endsWith('"')) return undefined;
  const body = value.slice(1, -1);
  let text = "";
  for (let i = 0; i < body.length; i++) {
    const char = body[i] as string;
    const code = char.charCodeAt(0);
    if (char === '"' || (code < 0x20 && char !== "\t") || code === 0x7f) return undefined;
    if (char !== "\\") {
      text += char;
      continue;
    }
    i += 1;
    const marker = body[i] ?? "";
    if (marker === "u" || marker === "U") {
      const hex = body.slice(i + 1, i + 1 + (marker === "u" ? 4 : 8));
      const point = Number.parseInt(hex, 16);
      const scalar = point <= 0x10ffff && (point < 0xd800 || point > 0xdfff);
      if (!/^[0-9A-Fa-f]+$/.test(hex) || hex.length !== (marker === "u" ? 4 : 8) || !scalar)
        return undefined;
      text += String.fromCodePoint(point);
      i += hex.length;
      continue;
    }
    const simple = BASIC_ESCAPES[marker];
    if (simple === undefined) return undefined;
    text += simple;
  }
  return text;
}
// A value Codex would not read as a basic string becomes an object, which no
// string in the model's argv can equal.
const asCodexReadsIt = (token: string): string | { notTomlBasicString: string } => {
  if (!token.startsWith("instructions=")) return token;
  const value = token.slice("instructions=".length);
  const text = readTomlBasicString(value);
  return text === undefined ? { notTomlBasicString: value } : `instructions=${text}`;
};

// Run one closed preview under a synthetic operator home, dedicated home and
// state directory, then put the environment back and remove them.
async function closedPreview(c: ClosedCase): Promise<Reply> {
  const root = mkdtempSync(join(tmpdir(), "hcn-oracle-closed-"));
  const real = realpathSync(root);
  const saved = {
    HOME: process.env.HOME,
    CODEX_HOME: process.env.CODEX_HOME,
    HCN_STATE_DIR: process.env.HCN_STATE_DIR,
  };
  try {
    mkdirSync(join(root, "home", ".codex"), { recursive: true });
    mkdirSync(join(root, "dedicated"), { recursive: true });
    process.env.HOME = join(root, "home");
    process.env.HCN_STATE_DIR = join(root, "state");
    if (c.kind === "home" && c.home === "unset") delete process.env.CODEX_HOME;
    else if (c.kind === "home" && c.home === "default")
      process.env.CODEX_HOME = join(root, "home", ".codex");
    else process.env.CODEX_HOME = join(root, "dedicated");
    if (c.kind === "home" && forbiddenFiles.includes(c.home)) {
      writeFileSync(join(root, "dedicated", c.home), "");
    }
    // The capabilities view takes the session mode; the runtime view is
    // asked of a turn, so neither reaches the session preview's own checks.
    const args = [
      ...(c.kind === "view" && c.view === "--runtime" ? [] : session),
      "--closed",
      ...(c.kind === "valid" && c.prompt !== "none"
        ? ["--system-prompt", closedPrompts[c.prompt]]
        : []),
      ...(c.kind === "valid" && c.origin !== "fresh" ? [c.origin, id] : []),
      ...(c.kind === "beside" ? c.flag : []),
    ];
    const result = await preview(
      { harness: "codex", args, ...(c.kind === "view" ? { view: c.view } : {}) },
      { stderr: true },
    );
    const rooted = (text: string) => text.replaceAll(real, "<root>").replaceAll(root, "<root>");
    return {
      ...result,
      lines: JSON.parse(rooted(JSON.stringify(result.lines))) as unknown[],
      stderr: rooted(result.stderr ?? ""),
    };
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(root, { recursive: true, force: true });
  }
}

oracleProperty({
  id: "preview-closed",
  owns: ["src/cli/inspect-session.ts#inspectSessionRuntime", "src/cli/inspect.ts#inspect"],
  law: {
    statement:
      "For every codex closed session preview (fresh, --session-id; with and without --system-prompt), argv is codex app-server, the memory-off pair, the documented closed switches, the catalog override under the state directory, then the system prompt as a TOML basic string, which Codex reads as exactly the given text; the cwd: line names the state's empty working directory and the env: line its empty home and the dedicated CODEX_HOME, and the one catalog: line is the JSON object of the fields the closed copy overrides on every model entry: tool_mode direct, multi_agent_version disabled, experimental_supported_tools [], apply_patch_tool_type null, supports_search_tool false, in that order. --closed beside --cwd, --skills (any value), --memory, --runtime, --native-approvals, --resume, --resume-last or a native tail exits 2 with a refusal naming option closed, and so does --closed in the --capabilities inspection or a turn's --runtime inspection, and an unset, default or forbidden-file CODEX_HOME.",
    authority:
      "Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-15, amended the same day to name option closed on each refusal, widened the same day to a native tail and --native-approvals, changed the same day to refuse closed resume (--resume, --resume-last), and widened the same day to the catalog: line (issue #592); widened 2026-12-16 to a TOML-encoded system prompt (issue #583; Codex 0.177.3 codex-rs/utils/cli/src/config_override.rs reads an override value as TOML first, then trims it and strips its quotes) and to --closed outside the session argv preview (issue #585). docs/reference.md, the Codex closed paragraph; .evidence/codex-closed-session/verification.md, The verified closed argv.",
    limits:
      "The preview writes no catalog; no native execution. Synthetic directories with no symlinks below the temporary root. No user configuration. Prompts are well-formed Unicode: a lone surrogate, which has no TOML spelling, is refused before rendering (test/knowledge, test/interpretation), outside this grammar.",
  },
  histories: {
    enumerated: closedCases,
    states: [
      "valid",
      "beside",
      "home",
      ...closedOrigins,
      "prompt",
      "multiline prompt",
      "carriage-return prompt",
      "TOML-literal prompt",
      "escaped prompt",
      "view",
    ],
  },
  label: closedLabel,
  reached: (c) => [
    c.kind,
    ...(c.kind === "valid"
      ? [
          c.origin,
          ...(c.prompt === "none" ? [] : ["prompt"]),
          ...(c.prompt === "multiline" ? ["multiline prompt"] : []),
          ...(c.prompt === "carriage" ? ["carriage-return prompt"] : []),
          ...(c.prompt === "literal" ? ["TOML-literal prompt"] : []),
          ...(c.prompt === "escapes" ? ["escaped prompt"] : []),
        ]
      : []),
  ],
  model: (c) =>
    c.kind !== "valid"
      ? null
      : {
          argv: [
            "codex",
            "app-server",
            ...closedSwitches,
            "-c",
            'model_catalog_json="<root>/state/closed-session/codex/catalog.json"',
            // Codex reads the prompt exactly, line break, quotes and all;
            // the check reads the value the way Codex does.
            ...(c.prompt === "none" ? [] : ["-c", `instructions=${closedPrompts[c.prompt]}`]),
          ],
          cwd: "cwd: <root>/state/closed-session/codex/work",
          env: "env: HOME=<root>/state/closed-session/codex/home CODEX_HOME=<root>/dedicated",
          // The documented line, once: the overrides the closed copy applies.
          catalog: [
            'catalog: {"tool_mode":"direct","multi_agent_version":"disabled","experimental_supported_tools":[],"apply_patch_tool_type":null,"supports_search_tool":false}',
          ],
          // A fresh thread carries no resume memory note.
          notes: [],
        },
  driver: async (c, observe) => observe("exit", await closedPreview(c)),
  check: (_, trace, expected) => {
    const result = reply(trace);
    if (expected === null) {
      // A refusal (docs/reference.md, Refusals): one rejected failure whose
      // issue is from the closed set and whose `supported` names an
      // alternative, then done with cause failed; the amendment adds that it
      // names --closed. Diagnostic wording stays out (see the limits above).
      const [first, last] = result.lines as Array<Record<string, unknown> | undefined>;
      const supported = first?.supported;
      const alternatives =
        Array.isArray(supported) &&
        supported.length > 0 &&
        supported.every((s) => typeof s === "string" && s.length > 0)
          ? (supported as string[])
          : [];
      const message = first?.message;
      return (
        differs(
          "exit",
          "closed launch",
          {
            status: result.status,
            lines: result.lines.length,
            failure: [first?.kind, first?.class, first?.option],
            documentedIssue: typeof first?.issue === "string" && REFUSAL_ISSUES.has(first.issue),
            supportedNamesAlternative: alternatives.length > 0,
            messageNamesAlternative:
              typeof message === "string" && alternatives.some((a) => message.includes(a)),
            done: [last?.kind, last?.cause],
          },
          {
            status: 2,
            lines: 2,
            failure: ["failure", "rejected", "closed"],
            documentedIssue: true,
            supportedNamesAlternative: true,
            messageNamesAlternative: true,
            done: ["done", "failed"],
          },
        ) ?? pass
      );
    }
    // A reader may take a lone carriage return as a line break too.
    const lines = (result.stderr ?? "").split(/\r\n|\r|\n/);
    const observed = {
      argv: argvOf(result)?.map(asCodexReadsIt) ?? result,
      cwd: lines.find((line) => line.startsWith("cwd: ")),
      env: lines.find((line) => line.startsWith("env: ")),
      // Every line that could be read as a catalog line, with or without the
      // space, so a second one written any way is seen.
      catalog: lines.filter((line) => line.startsWith("catalog:")),
      notes: lines.filter((line) => line.startsWith("divergence: ")),
    };
    return differs("exit", "closed launch", observed, expected) ?? pass;
  },
  calibrations: [
    {
      name: "a closed preview that keeps the caller's working directory",
      law: "closed launch",
      history: { enumerated: 0 },
      corrupt: (trace) => [
        {
          checkpoint: "exit",
          value: { ...reply(trace), stderr: (reply(trace).stderr ?? "").replace(/cwd: .*\n/, "") },
        },
      ],
    },
    {
      name: "a closed preview whose catalog line drops an override",
      law: "closed launch",
      history: { enumerated: 0 },
      corrupt: (trace) => [
        {
          checkpoint: "exit",
          value: {
            ...reply(trace),
            stderr: (reply(trace).stderr ?? "").replace(',"supports_search_tool":false', ""),
          },
        },
      ],
    },
    {
      // The pre-#583 rendering: Codex reads `true` as a Boolean.
      name: "a closed preview that passes the system prompt unencoded",
      law: "closed launch",
      history: {
        enumerated: closedCases.findIndex((c) => c.kind === "valid" && c.prompt === "literal"),
      },
      corrupt: (trace) => [
        {
          checkpoint: "exit",
          value: {
            ...reply(trace),
            lines: [
              (argvOf(reply(trace)) ?? []).map((token) =>
                token.startsWith("instructions=") ? "instructions=true" : token,
              ),
            ],
          },
        },
      ],
    },
    {
      name: "a closed refusal whose issue is not a documented string",
      law: "closed launch",
      history: { enumerated: closedCases.findIndex((c) => c.kind === "beside") },
      corrupt: (trace) => {
        const [first, ...rest] = reply(trace).lines as Array<Record<string, unknown>>;
        return [
          {
            checkpoint: "exit",
            value: { ...reply(trace), lines: [{ ...first, issue: [first?.issue] }, ...rest] },
          },
        ];
      },
    },
    {
      name: "a closed refusal with no message",
      law: "closed launch",
      history: { enumerated: closedCases.findIndex((c) => c.kind === "beside") },
      corrupt: (trace) => {
        const [first, ...rest] = reply(trace).lines as Array<Record<string, unknown>>;
        const { message: _message, ...withoutMessage } = first ?? {};
        return [
          { checkpoint: "exit", value: { ...reply(trace), lines: [withoutMessage, ...rest] } },
        ];
      },
    },
    {
      name: "a closed refusal that names no alternative",
      law: "closed launch",
      history: { enumerated: closedCases.findIndex((c) => c.kind === "beside") },
      corrupt: (trace) => {
        const [first, ...rest] = reply(trace).lines as Array<Record<string, unknown>>;
        return [
          {
            checkpoint: "exit",
            value: { ...reply(trace), lines: [{ ...first, supported: [] }, ...rest] },
          },
        ];
      },
    },
    {
      name: "a closed resume that previews instead of refusing",
      law: "closed launch",
      history: {
        enumerated: closedCases.findIndex((c) => c.kind === "beside" && c.flag[0] === "--resume"),
      },
      corrupt: (trace) => [
        {
          checkpoint: "exit",
          value: { ...reply(trace), status: 0, lines: [["codex", "app-server"]] },
        },
      ],
    },
    {
      name: "a refusal of --closed as an unknown flag",
      law: "closed launch",
      history: { enumerated: closedCases.findIndex((c) => c.kind === "beside") },
      corrupt: (trace) => [
        {
          checkpoint: "exit",
          value: {
            ...reply(trace),
            lines: [{ kind: "failure", class: "rejected", issue: "invalid-option-value" }],
          },
        },
      ],
    },
  ],
});
