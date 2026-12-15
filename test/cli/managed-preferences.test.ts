/** The forced-preference probe: off macOS nothing is forced; on macOS the
 * Core Foundation call runs under this runtime and answers per key. */
import { expect, test } from "vitest";
import { forcedPreferences } from "../../src/cli/managed-preferences.js";

const KEYS = ["config_toml_base64", "requirements_toml_base64"];

test("off macOS no managed preference is forced", () => {
  expect(forcedPreferences("com.openai.codex", KEYS, "linux")).toEqual({
    kind: "checked",
    forced: [],
  });
});

test("on macOS the Core Foundation call runs; a domain no profile manages forces nothing", () => {
  const result = forcedPreferences("hcn.test.unmanaged-domain", KEYS);
  expect(result).toEqual({ kind: "checked", forced: [] });
});
