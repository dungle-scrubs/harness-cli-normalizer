import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const promptRule =
  "- Cursor also refuses `--system-prompt` first. Codex accepts valid replacement text, " +
  "so both previews report `agent`. With a blank replacement such as `--system-prompt=`, " +
  "Codex launch and both previews report `invalid-option-value` for `systemPrompt` first.";

for (const path of ["docs/reference.md", "skills/hcn/references/reference.md"]) {
  test(`${path} distinguishes blank and valid Codex replacement prompts with an agent`, () => {
    const text = readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
    const rules = text
      .split(/\r?\n(?=- |\r?\n)/)
      .filter((block) => block.startsWith("- Cursor also refuses `--system-prompt`"))
      .map((block) => block.replace(/\s+/g, " ").trim());
    expect(rules, "Distinguish valid Codex replacement text from a blank --system-prompt").toEqual([
      promptRule,
    ]);
  });
}
