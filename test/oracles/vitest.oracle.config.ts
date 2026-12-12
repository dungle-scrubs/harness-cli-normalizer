import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

// oracle-gaps runs these properties separately from the Node and Bun suites.
export default defineConfig({
  test: {
    include: ["test/oracles/*.oracle.ts"],
    env: { HCN_CONFIG_DIR: resolve("test/oracles/empty-config") },
  },
});
