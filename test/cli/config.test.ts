/**
 * User config parsing: hard-fail discipline. Unknown keys, malformed JSON,
 * version mismatch, wrong types - all refuse with the offender named.
 * Absent file means no config (empty tier), never an error.
 */
import { describe, expect, it } from "vitest";
import { ConfigError, parseUserConfig, userConfigPath } from "../../src/cli/config.js";
import type { ConfigScope } from "../../src/interpretation/refusal.js";

const thrown = (fn: () => unknown): ConfigError => {
  try {
    fn();
  } catch (err) {
    if (err instanceof ConfigError) return err;
    throw err;
  }
  throw new Error("expected a ConfigError");
};

describe("parseUserConfig", () => {
  it("isolation remains invocation-only", () => {
    expect(() => parseUserConfig('{"version":1,"isolation":"tool-free"}')).toThrow(
      /unknown config key: "isolation"/,
    );
  });
  it("valid config with version parses", () => {
    expect(parseUserConfig('{"version":1,"effort":"high"}')).toEqual({ effort: "high" });
  });

  it("malformed JSON refuses naming the parse failure", () => {
    expect(() => parseUserConfig("{not json")).toThrow(ConfigError);
  });

  it("malformed JSON quotes none of the file's text", () => {
    const err = thrown(() => parseUserConfig('{"version":1,"model":sk-secretsecret}'));
    expect(err.message).toBe("config is not valid JSON");
    expect(err.key).toBeNull();
    expect(err.scope).toBe("user");
  });

  it("missing version refuses", () => {
    expect(() => parseUserConfig('{"effort":"high"}')).toThrow(/missing required field: version/);
  });

  it("wrong version refuses naming the expected version, never the written one", () => {
    for (const text of ['{"version":99,"effort":"high"}', '{"version":"sk-secretsecret"}']) {
      const err = thrown(() => parseUserConfig(text));
      expect(err.message).toBe("config version not supported (expected 1)");
      expect(err.key).toBe("version");
    }
  });

  it("every refusal names the offending key and the file's scope, never the value", () => {
    const cases: ReadonlyArray<readonly [string, ConfigScope, string | null]> = [
      ["[1]", "user", null],
      ['"VALUE"', "project", null],
      ['{"version":1,"sandboxx":"VALUE"}', "user", "sandboxx"],
      ['{"version":1,"claudeConfigDir":"VALUE"}', "user", "claudeConfigDir"],
      ['{"version":1,"claudeConfigDir":"/abs/VALUE"}', "project", "claudeConfigDir"],
      ['{"version":1,"toolMap":{"nope":{}}}', "user", "toolMap.nope"],
      ['{"version":1,"toolMap":{"pi":{"web-search":"  "}}}', "project", "toolMap.pi.web-search"],
      ['{"version":1,"timeout":"VALUE"}', "user", "timeout"],
      ['{"version":1,"access":"VALUE"}', "user", "access"],
      ['{"version":1,"questions":"VALUE"}', "user", "questions"],
      ['{"version":1,"autonomy":"VALUE"}', "user", "autonomy"],
      ['{"version":1,"effort":{"v":"VALUE"}}', "user", "effort"],
      ['{"version":1,"toolsets":{"good":["read"],"broken":"VALUE"}}', "user", "toolsets.broken"],
      ['{"version":1,"toolsets":"VALUE"}', "user", "toolsets"],
      ['{"version":1,"access":{"toString":null}}', "user", "access"],
      ['{"version":1,"access":["read"]}', "user", "access"],
    ];
    for (const [text, tier, key] of cases) {
      const err = thrown(() => parseUserConfig(text, tier));
      expect(err.key, text).toBe(key);
      expect(err.scope, text).toBe(tier);
      expect(err.message, text).not.toContain("VALUE");
    }
  });

  it("unknown key refuses with the key named", () => {
    expect(() => parseUserConfig('{"version":1,"sandboxx":"read-only"}')).toThrow(
      /unknown config key: "sandboxx"/,
    );
  });

  it("wrong value type refuses", () => {
    expect(() => parseUserConfig('{"version":1,"effort":true}')).toThrow(
      /"effort" must be a string or number/,
    );
    expect(() => parseUserConfig('{"version":1,"tools":"read"}')).toThrow(
      /"tools" must be an array of strings/,
    );
  });

  it("list and bool keys validate their shapes", () => {
    expect(parseUserConfig('{"version":1,"tools":["read","shell"]}')).toEqual({
      tools: ["read", "shell"],
    });
    expect(parseUserConfig('{"version":1,"autonomy":false}')).toEqual({ autonomy: false });
    expect(() => parseUserConfig('{"version":1,"autonomy":"yes"}')).toThrow(
      /"autonomy" must be a boolean/,
    );
  });

  it("root must be an object", () => {
    expect(() => parseUserConfig("[1,2]")).toThrow(/root must be a JSON object/);
  });
});

describe("userConfigPath", () => {
  it("honors HCN_CONFIG_DIR for the test seam", () => {
    process.env.HCN_CONFIG_DIR = "/tmp/hcn-test-config";
    try {
      expect(userConfigPath()).toBe("/tmp/hcn-test-config/config.json");
    } finally {
      delete process.env.HCN_CONFIG_DIR;
    }
  });

  it("defaults under ~/.config/hcn", () => {
    delete process.env.HCN_CONFIG_DIR;
    expect(userConfigPath()).toMatch(/\.config\/hcn\/config\.json$/);
  });
});

describe("round 2 keys (D11/D12)", () => {
  it("timeout validates as whole seconds >= 0", () => {
    expect(parseUserConfig('{"version":1,"timeout":300}')).toEqual({ timeout: 300 });
    expect(parseUserConfig('{"version":1,"timeout":0}')).toEqual({ timeout: 0 });
    expect(() => parseUserConfig('{"version":1,"timeout":-1}')).toThrow(/whole number/);
    expect(() => parseUserConfig('{"version":1,"timeout":1.5}')).toThrow(/whole number/);
    expect(() => parseUserConfig('{"version":1,"timeout":"300"}')).toThrow(/whole number/);
  });

  it("maxSteps remains a valid config key (D12)", () => {
    expect(parseUserConfig('{"version":1,"maxSteps":200}')).toEqual({ maxSteps: 200 });
  });
});

describe("claudeConfigDir config key (issue #446)", () => {
  it("a non-empty absolute path parses in the user config", () => {
    expect(parseUserConfig('{"version":1,"claudeConfigDir":"/Users/you/.claude"}')).toEqual({
      claudeConfigDir: "/Users/you/.claude",
    });
  });

  it("non-string, empty, NUL, relative and shell-shorthand values refuse", () => {
    expect(() => parseUserConfig('{"version":1,"claudeConfigDir":5}')).toThrow(
      /"claudeConfigDir" must be a non-empty absolute path/,
    );
    expect(() => parseUserConfig('{"version":1,"claudeConfigDir":""}')).toThrow(
      /"claudeConfigDir" must be a non-empty absolute path/,
    );
    expect(() => parseUserConfig('{"version":1,"claudeConfigDir":"/a\\u0000b"}')).toThrow(
      /"claudeConfigDir" must be a non-empty absolute path/,
    );
    expect(() => parseUserConfig('{"version":1,"claudeConfigDir":"relative/path"}')).toThrow(
      /"claudeConfigDir" must be a non-empty absolute path/,
    );
    expect(() => parseUserConfig('{"version":1,"claudeConfigDir":"~/.claude"}')).toThrow(
      /"claudeConfigDir" must be a non-empty absolute path/,
    );
    expect(() => parseUserConfig('{"version":1,"claudeConfigDir":"$HOME/.claude"}')).toThrow(
      /"claudeConfigDir" must be a non-empty absolute path/,
    );
  });

  it("rejects the key in the project config tier", () => {
    expect(() =>
      parseUserConfig('{"version":1,"claudeConfigDir":"/Users/you/.claude"}', "project"),
    ).toThrow(/"claudeConfigDir" is a user-level setting/);
  });
});

describe("toolMap config tier", () => {
  it("valid toolMap parses", () => {
    expect(
      parseUserConfig(
        '{"version":1,"toolMap":{"pi":{"web-search":"web_search","subagent":"background_task"}}}',
      ),
    ).toEqual({
      toolMap: { pi: { "web-search": "web_search", subagent: "background_task" } },
    });
  });

  it("toolMap.codex refuses at load naming the key", () => {
    expect(() =>
      parseUserConfig('{"version":1,"toolMap":{"codex":{"web-search":"web_search"}}}'),
    ).toThrow(/toolMap\.codex/);
  });

  it("toolMap.pi.web-search non-string refuses", () => {
    expect(() => parseUserConfig('{"version":1,"toolMap":{"pi":{"web-search":5}}}')).toThrow(
      /toolMap\.pi\.web-search/,
    );
  });

  it("unknown harness key refuses", () => {
    expect(() =>
      parseUserConfig('{"version":1,"toolMap":{"unknownHarness":{"web-search":"web_search"}}}'),
    ).toThrow(/toolMap\.unknownHarness/);
  });

  it("empty native string refuses", () => {
    expect(() => parseUserConfig('{"version":1,"toolMap":{"pi":{"web-search":""}}}')).toThrow(
      /toolMap\.pi\.web-search/,
    );
  });

  it("invalid selector canonical refuses", () => {
    expect(() => parseUserConfig('{"version":1,"toolMap":{"pi":{" bad":"web_search"}}}')).toThrow(
      /toolMap\.pi/,
    );
  });
});
