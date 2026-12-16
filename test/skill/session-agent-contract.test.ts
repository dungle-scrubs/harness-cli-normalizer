import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

for (const path of ["docs/reference.md", "skills/hcn/references/reference.md"]) {
  test(`${path} distinguishes blank and valid Codex replacement prompts with an agent`, () => {
    const text = readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replace(
      /\s+/g,
      " ",
    );
    const line = text.match(
      /- Cursor also refuses `--system-prompt` first\..*?(?= Other unsupported flags)/,
    )?.[0];
    expect(line, "Distinguish valid Codex replacement text from a blank --system-prompt").toMatch(
      /Codex.*valid.*`agent`.*blank.*`invalid-option-value`.*`systemPrompt`/i,
    );
    expect(line).not.toContain("Codex accepts that flag at launch, so both previews name `agent`");
  });
}
