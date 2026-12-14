import { describe, expect, it } from "vitest";
import {
  canonicalNames,
  canonicalTable,
  mergeToolMaps,
} from "../../src/interpretation/tool-vocabulary.js";
import { defaultDescriptors } from "../../src/knowledge/overrides.js";

describe("tool vocabulary", () => {
  it("canonicalNames is sorted eleven", () => {
    const names = canonicalNames(defaultDescriptors());
    expect(names).toEqual([
      "edit",
      "glob",
      "grep",
      "list",
      "read",
      "shell",
      "skill",
      "subagent",
      "web-fetch",
      "web-search",
      "write",
    ]);
  });

  it("table built from defaultDescriptors equals spec table per harness", () => {
    const table = canonicalTable(defaultDescriptors());
    const expectEntry = (canonical: string, expected: Record<string, unknown>) => {
      const entry = table[canonical] as Record<string, unknown>;
      expect(entry, `missing canonical ${canonical}`).toBeDefined();
      for (const [harness, val] of Object.entries(expected)) {
        expect(entry[harness], `${canonical} -> ${harness}`).toEqual(val);
      }
      for (const [harness, val] of Object.entries(entry)) {
        expect(
          expected[harness],
          `unexpected ${canonical} -> ${harness} = ${JSON.stringify(val)}`,
        ).toEqual(val);
      }
    };

    expectEntry("read", {
      grok: { kind: "builtin", native: "read_file" },
      claude: { kind: "builtin", native: "Read" },
      pi: { kind: "builtin", native: "read" },
    });
    expectEntry("write", {
      grok: { kind: "builtin", native: "write" },
      claude: { kind: "builtin", native: "Write" },
      pi: { kind: "builtin", native: "write" },
      muse: { kind: "category", key: "write" },
    });
    expectEntry("edit", {
      grok: { kind: "builtin", native: "search_replace" },
      claude: { kind: "builtin", native: "Edit" },
      pi: { kind: "builtin", native: "edit" },
      muse: { kind: "category", key: "write" },
    });
    expectEntry("shell", {
      grok: { kind: "builtin", native: "run_terminal_command" },
      claude: { kind: "builtin", native: "Bash" },
      pi: { kind: "builtin", native: "bash" },
      muse: { kind: "category", key: "shell" },
    });
    expectEntry("grep", {
      grok: { kind: "builtin", native: "grep" },
      claude: { kind: "builtin", native: "Grep" },
      pi: { kind: "builtin", native: "grep" },
    });
    expectEntry("glob", {
      grok: { kind: "builtin", native: "glob" },
      claude: { kind: "builtin", native: "Glob" },
      pi: { kind: "builtin", native: "find" },
    });
    expectEntry("list", {
      grok: { kind: "builtin", native: "list_dir" },
      pi: { kind: "builtin", native: "ls" },
    });
    expectEntry("web-fetch", {
      grok: { kind: "builtin", native: "web_fetch" },
      claude: { kind: "builtin", native: "WebFetch" },
      muse: { kind: "category", key: "web" },
    });
    expectEntry("web-search", {
      grok: { kind: "builtin", native: "web_search" },
      claude: { kind: "builtin", native: "WebSearch" },
      muse: { kind: "category", key: "web" },
    });
    expectEntry("subagent", {
      grok: { kind: "builtin", native: "spawn_subagent" },
      claude: { kind: "builtin", native: "Task" },
    });
    expectEntry("skill", { claude: { kind: "builtin", native: "Skill" } });

    expect(Object.keys(table).length).toBe(11);
  });
});

describe("mergeToolMaps", () => {
  it("user adds pi.web-search, project adds pi.subagent, both survive", () => {
    const merged = mergeToolMaps({
      user: { pi: { "web-search": "web_search" } },
      project: { pi: { subagent: "background_task" } },
    });
    expect(merged.pi?.["web-search"]?.native).toBe("web_search");
    expect(merged.pi?.subagent?.native).toBe("background_task");
    expect(merged.pi?.["web-search"]?.tier).toBe("user-config");
    expect(merged.pi?.subagent?.tier).toBe("project-config");
  });

  it("project overrides user on same key with tier project-config", () => {
    const merged = mergeToolMaps({
      user: { pi: { "web-search": "web_search" } },
      project: { pi: { "web-search": "other_search" } },
    });
    expect(merged.pi?.["web-search"]?.native).toBe("other_search");
    expect(merged.pi?.["web-search"]?.tier).toBe("project-config");
  });
});
