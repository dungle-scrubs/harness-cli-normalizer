import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const claimsAreBounded = (text: string): boolean => {
  const normalized = text.replace(/\s+(?:\/\/\s*|\*\s*)?/g, " ");
  return (
    normalized.includes("user-level hooks") &&
    normalized.includes("User skills still load") &&
    normalized.includes("User-level rule exclusion is unverified") &&
    !normalized.includes("opts out of the user's own Cursor settings") &&
    !normalized.includes("no user-level Cursor rules") &&
    !normalized.includes("no user-level hook registrations or user rules")
  );
};

for (const path of [
  "README.md",
  "docs/cursor-access.md",
  "docs/reference.md",
  "skills/hcn/references/harness-notes.md",
  "skills/hcn/references/reference.md",
  "src/cli/help.ts",
  "src/knowledge/cursor.ts",
]) {
  test(`${path} limits Cursor settings claims to the captured hook behavior`, () => {
    expect(
      claimsAreBounded(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8")),
      "State hook suppression, continued skill loading and unverified user-rule exclusion",
    ).toBe(true);
  });
}

test("the claim check rejects the reviewed overstatements despite nearby caveats", () => {
  const bounded =
    "project registers no user-level hooks. User skills still load. User-level rule exclusion is unverified.";
  expect(claimsAreBounded(bounded)).toBe(true);
  for (const overstatement of [
    "project opts out of the user's own Cursor settings",
    "project loads no user-level Cursor rules",
    "no user-level hook registrations or user rules",
  ]) {
    expect(claimsAreBounded(`${bounded} ${overstatement}`)).toBe(false);
  }
});
