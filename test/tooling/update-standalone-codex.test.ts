import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

// The updater runs only on the Mini, against macOS's own bash and tools.
it.skipIf(process.platform !== "darwin")("updates only a verified standalone Codex", () => {
  const cases = fileURLToPath(new URL("./update-standalone-codex.test.sh", import.meta.url));
  const result = spawnSync("/bin/bash", [cases], { encoding: "utf8" });
  expect(`${result.stdout}${result.stderr}`).not.toContain("FAIL");
  expect(result.status).toBe(0);
});
