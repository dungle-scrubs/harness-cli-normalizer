/**
 * This oracle checks the model and effort a caller gets from hcn inspect
 * --argv at exit. It covers resolveModel, validateModel and validateEffort,
 * and the built-in profile's effort default, in both one-shot and persistent
 * command planning.
 *
 *   hcn inspect claude --argv --prompt x --model opus
 *     // → --model claude-opus-5-5
 *   hcn inspect codex --argv --mode headless-session --model gpt-5.5 --effort high
 *     // → -c model="gpt-5.5" -c model_reasoning_effort="high"
 *   hcn inspect codex --argv --prompt x --model gpt-5.5 --effort max --json
 *     // → exit 2, unknown-effort with low, medium, high, xhigh
 *   hcn inspect antigravity --argv --prompt x --model gemini-4-neon-high
 *     // → --model gemini-4-neon-high with no --effort other than high
 *   hcn inspect antigravity --argv --prompt x --model gemini-4-neon-high --effort low --json
 *     // → exit 2, unknown-effort with high
 *
 * A known effort can still be wrong for a model. For every listed Claude
 * alias and effort, the alias and full ID select the same model and effort
 * or give the same refusal (test/interpretation/vocabulary.test.ts).
 * For every listed Codex model and effort, render that pair if supported,
 * else refuse with unknown-effort and that model's allowed list
 * (docs/reference.md, Turn flags and src/knowledge/codex.ts, effortsByModel).
 *
 * An Antigravity slug can name its own effort: agy refuses
 * `--model gemini-4-neon-high --effort medium` as a conflict, and hcn's
 * built-in profile supplies `effort: medium` to every bare run, so the
 * obvious resolution sends exactly that pair. The slug's effort is its last
 * dash-separated word when that word is one agy's `--effort` accepts (agy
 * 1.6.4 `--help`: none, low, medium, high, xhigh, max). Decision by Kevin
 * Frilot (GitHub dungle-scrubs), 2026-12-27: for every listed Antigravity
 * slug that names an effort, a run without --effort uses the slug's effort
 * (the profile default steps aside), a matching --effort runs, and a
 * different --effort exits 2 before spawning. "Uses the slug's effort"
 * allows either no --effort token or the matching one; the check accepts
 * both and nothing else.
 *
 * The histories take the catalog as input. The model looks up membership
 * independently of the CLI's selector and rendering functions. The check
 * decodes both Codex syntaxes, including the session form in
 * test/execution/open-session-codex.test.ts. This tests catalog consistency,
 * not the accuracy of the catalog against a live account. It excludes
 * user settings, dynamic model registries, and mid-session changes.
 */
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { antigravityCli } from "../../src/knowledge/antigravity.js";
import { claudeCode } from "../../src/knowledge/claude-code.js";
import { codexCli } from "../../src/knowledge/codex.js";
import { argvOf, preview, type Reply } from "./preview-driver.js";

const modes = ["headless-turn", "headless-session"] as const;
type Pick = { mode: (typeof modes)[number]; model: string; effort: string | null };
const claude = claudeCode.vocabulary;
const codex = codexCli.vocabulary;

// Vary mode independently. A missing effort is legal on Claude, and an
// unlisted word distinguishes rejection from falling back to the default.
const aliases = modes.flatMap((mode) =>
  Object.entries(claude.aliases).flatMap(([alias, model]) =>
    [null, ...claude.efforts, "impossible"].map((effort) => ({
      alias,
      model,
      mode,
      effort,
      allowed: claude.efforts,
    })),
  ),
);
const pairs = modes.flatMap((mode) =>
  codex.models.flatMap((model) =>
    codex.efforts.map((effort) => ({
      mode,
      model,
      effort,
      allowed: codex.effortsByModel?.[model] ?? codex.efforts,
    })),
  ),
);

function request(harness: "claude" | "codex" | "antigravity", pick: Pick) {
  return preview({
    harness,
    args: [
      "--mode",
      pick.mode,
      ...(pick.mode === "headless-turn" ? ["--prompt", "x"] : []),
      "--model",
      pick.model,
      ...(pick.effort === null ? [] : ["--effort", pick.effort]),
    ],
  });
}

// Normalize only the observed spelling. Keep duplicates and missing values
// visible. Refusal text can quote the caller's spelling of an alias.
function selection(result: Reply, pick: Pick) {
  const argv = argvOf(result);
  if (!argv) {
    const first = result.lines[0] as { issue?: string; supported?: string[] } | undefined;
    return { status: result.status, issue: first?.issue, supported: first?.supported };
  }
  const values = (flag: string, key: string) =>
    argv.flatMap((arg, i) => {
      const value = argv[i + 1];
      if (arg === flag) return [value];
      if (arg === "-c" && value?.startsWith(`${key}=`))
        return [value.slice(key.length + 1).replace(/^"(.*)"$/, "$1")];
      return [];
    });
  return {
    status: 0,
    model: values("--model", "model"),
    ...(pick.effort === null ? {} : { effort: values("--effort", "model_reasoning_effort") }),
  };
}

// A catalog row determines acceptance and the complete list to suggest on
// refusal. Omitting effort leaves the native or profile default unconstrained.
function predict({ model, effort, allowed }: Pick & { allowed: readonly string[] }) {
  return effort !== null && !allowed.includes(effort)
    ? { status: 2, issue: "unknown-effort", supported: allowed }
    : { status: 0, model: [model], ...(effort === null ? {} : { effort: [effort] }) };
}
const label = ({ mode, model, effort }: Pick) => [mode, model, effort ?? "default"].join(" ");

oracleProperty<(typeof aliases)[number], ReturnType<typeof predict>>({
  id: "claude-alias-selection",
  owns: [
    "src/interpretation/vocabulary.ts#resolveModel",
    "src/interpretation/vocabulary.ts#validateModel",
    "src/interpretation/vocabulary.ts#validateEffort",
  ],
  law: {
    statement:
      "For every Claude alias and effort, the alias and full ID must select the same model and effort or give the same refusal.",
    authority:
      "test/interpretation/vocabulary.test.ts, accepts full ids and resolves aliases to the harness's own spelling. src/knowledge/claude-code.ts, vocabulary.",
    limits:
      "Turn and session previews, all listed aliases and efforts plus omitted and one unknown effort. No live catalog verification.",
  },
  histories: {
    enumerated: aliases,
    states: [...modes, ...Object.keys(claude.aliases), "default", "unknown"],
  },
  label: (p) => `${p.alias} ${label(p)}`,
  reached: (p) => [
    p.mode,
    p.alias,
    ...(p.effort === null ? ["default"] : p.allowed.includes(p.effort) ? [] : ["unknown"]),
  ],
  model: predict,
  driver: async (p, observe) => {
    observe("alias", await request("claude", { ...p, model: p.alias }));
    observe("full ID", await request("claude", p));
  },
  check: (p, trace, expected) =>
    differs("alias", "alias resolution", selection(trace[0]?.value as Reply, p), expected) ??
    differs("full ID", "alias resolution", selection(trace[1]?.value as Reply, p), expected) ??
    pass,
  calibrations: [
    {
      name: "alias forwarded literally",
      law: "alias resolution",
      history: { enumerated: 0 },
      corrupt: (trace, p) => [
        { checkpoint: "alias", value: { status: 0, lines: [["claude", "--model", p.alias]] } },
        ...trace.slice(1),
      ],
    },
  ],
});

oracleProperty<(typeof pairs)[number], ReturnType<typeof predict>>({
  id: "codex-effort-selection",
  owns: [
    "src/interpretation/vocabulary.ts#validateEffort",
    "src/interpretation/vocabulary.ts#effortLadder",
    "src/interpretation/vocabulary.ts#modelEffortLadder",
    "src/interpretation/vocabulary.ts#validateModel",
  ],
  law: {
    statement:
      "For every listed Codex model and effort, render the requested pair when supported. Otherwise refuse with unknown-effort and that model's allowed values.",
    authority:
      "docs/reference.md, Turn flags. src/knowledge/codex.ts, effortsByModel. test/cli/session-terminal.test.ts, off-ladder effort.",
    limits:
      "Catalog model IDs crossed with the harness-wide effort list. No unspecified efforts, resume or live provider.",
  },
  histories: { enumerated: pairs, states: [...modes, "accepted", "refused", ...codex.models] },
  label,
  reached: (p) => [p.mode, p.model, p.allowed.includes(p.effort) ? "accepted" : "refused"],
  model: predict,
  driver: async (p, observe) => observe("preview", await request("codex", p)),
  check: (p, trace, expected) =>
    differs("preview", "effort ladder", selection(trace[0]?.value as Reply, p), expected) ?? pass,
  calibrations: [
    {
      name: "accept max on gpt-5.5",
      law: "effort ladder",
      history: { enumerated: "headless-turn gpt-5.5 max" },
      corrupt: () => [
        {
          checkpoint: "preview",
          value: {
            status: 0,
            lines: [["codex", "exec", "--model", "gpt-5.5", "-c", 'model_reasoning_effort="max"']],
          },
        },
      ],
    },
  ],
});

// agy 1.6.4 `--help`, --effort: the words a slug's last segment can name.
const agyEffortWords = ["none", "low", "medium", "high", "xhigh", "max"] as const;
const slugEffort = (model: string): string | undefined => {
  const last = model.slice(model.lastIndexOf("-") + 1);
  return (agyEffortWords as readonly string[]).includes(last) ? last : undefined;
};
const slugPicks = modes.flatMap((mode) =>
  antigravityCli.vocabulary.models.flatMap((model) => {
    const named = slugEffort(model);
    return named === undefined
      ? []
      : [null, ...agyEffortWords].map((effort) => ({ mode, model, effort, named }));
  }),
);
type SlugPick = (typeof slugPicks)[number];

// Every --effort value the argv carries, so a default run that leaks the
// profile's medium shows as ["medium"] rather than disappearing.
function slugSelection(result: Reply) {
  const argv = argvOf(result);
  if (!argv) {
    const first = result.lines[0] as { issue?: string; supported?: string[] } | undefined;
    return { status: result.status, issue: first?.issue, supported: first?.supported };
  }
  // Both spellings agy parses: `--flag value` and `--flag=value`.
  const values = (flag: string) =>
    argv.flatMap((arg, i) =>
      arg === flag ? [argv[i + 1]] : arg.startsWith(`${flag}=`) ? [arg.slice(flag.length + 1)] : [],
    );
  return { status: 0, model: values("--model"), effort: values("--effort") };
}

// The allowed set: a default run may render the slug's effort or none; an
// explicit matching effort renders once; any other word refuses with the
// slug's effort as the only supported value.
function predictSlug({ model, effort, named }: SlugPick) {
  if (effort !== null && effort !== named)
    return [{ status: 2, issue: "unknown-effort", supported: [named] }];
  if (effort === named) return [{ status: 0, model: [model], effort: [named] }];
  return [
    { status: 0, model: [model], effort: [] },
    { status: 0, model: [model], effort: [named] },
  ];
}

oracleProperty<SlugPick, ReturnType<typeof predictSlug>>({
  id: "antigravity-slug-effort-selection",
  owns: [
    "src/interpretation/vocabulary.ts#validateEffort",
    "src/interpretation/vocabulary.ts#effortLadder",
    "src/interpretation/vocabulary.ts#modelEffortLadder",
  ],
  law: {
    statement:
      "For every listed Antigravity slug that names an effort, a run without --effort uses the slug's effort, a matching --effort runs, and a different --effort exits 2 before spawning.",
    authority:
      "Decision by Kevin Frilot (GitHub dungle-scrubs), 2026-12-27: the profile default steps aside, a matching effort runs, a conflicting explicit effort refuses before spawning. agy 1.6.4 refuses a slug and --effort that disagree.",
    limits:
      "Listed slugs whose last word is an agy effort word, crossed with omitted and every agy effort word, in turn and session previews under an empty user config. Slugs without an effort word, config-tier efforts and resume are outside it. No live catalog verification.",
  },
  histories: {
    enumerated: slugPicks,
    states: [...modes, "default", "matching", "conflicting"],
  },
  label: (p) => label(p),
  reached: (p) => [
    p.mode,
    p.effort === null ? "default" : p.effort === p.named ? "matching" : "conflicting",
  ],
  model: predictSlug,
  driver: async (p, observe) => observe("preview", await request("antigravity", p)),
  check: (_p, trace, allowed) => {
    const got = slugSelection(trace[0]?.value as Reply);
    const same = allowed.find(
      (member) => differs("preview", "slug effort", got, member) === undefined,
    );
    return same !== undefined ? pass : (differs("preview", "slug effort", got, allowed[0]) ?? pass);
  },
  calibrations: [
    {
      name: "profile medium leaks onto a high slug",
      law: "slug effort",
      history: { enumerated: "headless-turn gemini-4-neon-high default" },
      corrupt: () => [
        {
          checkpoint: "preview",
          value: {
            status: 0,
            lines: [["agy", "--print", "x", "--model", "gemini-4-neon-high", "--effort", "medium"]],
          },
        },
      ],
    },
    {
      name: "profile medium leaks onto a high slug in equals form",
      law: "slug effort",
      history: { enumerated: "headless-turn gemini-4-neon-high default" },
      corrupt: () => [
        {
          checkpoint: "preview",
          value: {
            status: 0,
            lines: [["agy", "--print", "x", "--model", "gemini-4-neon-high", "--effort=medium"]],
          },
        },
      ],
    },
    {
      name: "conflicting explicit effort reaches agy",
      law: "slug effort",
      history: { enumerated: "headless-turn gemini-4-neon-high low" },
      corrupt: () => [
        {
          checkpoint: "preview",
          value: {
            status: 0,
            lines: [["agy", "--print", "x", "--model", "gemini-4-neon-high", "--effort", "low"]],
          },
        },
      ],
    },
  ],
});
