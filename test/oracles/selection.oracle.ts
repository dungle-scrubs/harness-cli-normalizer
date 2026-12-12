/**
 * This oracle checks the model and effort a caller gets from hcn inspect
 * --argv at exit. It covers resolveModel, validateModel and validateEffort
 * in both one-shot and persistent command planning.
 *
 *   hcn inspect claude --argv --prompt x --model opus
 *     // → --model claude-opus-5-5
 *   hcn inspect codex --argv --mode headless-session --model gpt-5.5 --effort high
 *     // → -c model="gpt-5.5" -c model_reasoning_effort="high"
 *   hcn inspect codex --argv --prompt x --model gpt-5.5 --effort max --json
 *     // → exit 2, unknown-effort with low, medium, high, xhigh
 *
 * A known effort can still be wrong for a model. For every listed Claude
 * alias and effort, the alias and full ID select the same model and effort
 * or give the same refusal (test/interpretation/vocabulary.test.ts).
 * For every listed Codex model and effort, render that pair if supported,
 * else refuse with unknown-effort and that model's allowed list
 * (docs/reference.md, Turn flags and src/knowledge/codex.ts, effortsByModel).
 *
 * The histories take the catalog as input. The model looks up membership
 * independently of the CLI's selector and rendering functions. The check
 * decodes both Codex syntaxes, including the session form in
 * test/execution/open-session-codex.test.ts. This tests catalog consistency,
 * not the accuracy of the catalog against a live account. It excludes
 * user settings, dynamic model registries, and mid-session changes.
 */
import { differs, oracleProperty, pass } from "@tanstack/oracles";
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

function request(harness: "claude" | "codex", pick: Pick) {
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
