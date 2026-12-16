/**
 * RFC-02 change 1: one owner for the render-to-tokens rule. Every arm of
 * the turn-option renderer calls tokensFor; nothing else maps a render
 * kind to argv tokens.
 */
import { describe, expect, test } from "vitest";
import { tokensFor } from "../../src/knowledge/descriptor.js";

describe("tokensFor", () => {
  test("flag-value renders companion flags, the flag, then the value", () => {
    expect(
      tokensFor(
        { kind: "flag-value", flag: "--system-prompt", extraFlags: ["--exclude-dynamic"] },
        "be terse",
      ),
    ).toEqual(["--exclude-dynamic", "--system-prompt", "be terse"]);
    expect(tokensFor({ kind: "flag-value", flag: "--effort" }, "high")).toEqual([
      "--effort",
      "high",
    ]);
  });

  test("flag-value with no value is a descriptor error, not an empty token", () => {
    expect(() => tokensFor({ kind: "flag-value", flag: "--effort" })).toThrow(/value/);
  });

  test("config-kv quotes for TOML by default and passes a bare literal verbatim on request", () => {
    expect(
      tokensFor({ kind: "config-kv", flag: "-c", key: "model_reasoning_effort" }, "high"),
    ).toEqual(["-c", 'model_reasoning_effort="high"']);
    expect(
      tokensFor({ kind: "config-kv", flag: "-c", key: "model_context_window" }, "4096", "verbatim"),
    ).toEqual(["-c", "model_context_window=4096"]);
  });

  // issue #583: codex reads an override value as TOML first, so text must
  // ride as a TOML basic string or it can turn into another TOML value.
  test("config-kv text is a TOML basic string codex reads back exactly", () => {
    const render = { kind: "config-kv", flag: "-c", key: "instructions" } as const;
    expect(tokensFor(render, "true")).toEqual(["-c", 'instructions="true"']);
    expect(tokensFor(render, '"text"')).toEqual(["-c", 'instructions="\\"text\\""']);
    expect(tokensFor(render, " a\\b ")).toEqual(["-c", 'instructions=" a\\\\b "']);
    expect(tokensFor(render, "line\nnext\ttab")).toEqual([
      "-c",
      'instructions="line\\nnext\\ttab"',
    ]);
    // TOML forbids a raw DEL in a basic string, which JSON leaves alone.
    expect(tokensFor(render, "a\u007fb")).toEqual(["-c", 'instructions="a\\u007fb"']);
  });

  test("flag-list renders its fixed flags and ignores any value", () => {
    expect(tokensFor({ kind: "flag-list", flags: ["--disable-write", "--disable-shell"] })).toEqual(
      ["--disable-write", "--disable-shell"],
    );
    expect(tokensFor({ kind: "flag-list", flags: ["-ns"] }, "ignored")).toEqual(["-ns"]);
  });
});
