# Grok Build CLI 2.0.15 fixtures

Captured 2026-12-14 from the installed `grok` 2.0.15
(`~/.local/bin/grok`, self-reported `grok 2.0.15 (f5c6f2a85b5a, public
1.0.106) [unified]`) on macOS. The account is signed in by OAuth but at its
weekly usage limit (until about 2026-12-15), so every prompt-bearing capture
ends at the limit wall: the non-inference surfaces (handshake, session open,
settings, resume of unknown ids, the limit and auth walls) are live evidence
and the success paths are NOT captured. Run `node scripts/grok-capture-receipts.ts <originals> --check` to compare the excerpts with the captures.

- `version.txt`: `grok --version` at capture time.
- `help.txt` / `agent-help.txt` / `agent-stdio-help.txt`: the top-level,
  `agent`, and `agent stdio` help. Agent options sit between `agent` and the
  mode word (`grok agent --model x stdio` parses; `grok agent stdio --model
  x` is an unexpected-argument error in a separate probe).
- `limit-wall.ndjson` / `.err` / `.exit`: one-shot
  `grok -p "Reply with the single word: ok" --output-format
  streaming-messages-json --include-partial-messages` in an empty temp cwd.
  Two records: `system/init` (session_id, apiKeySource oauth, model
  grok-4.7, cwd, permissionMode, the 21 built-in tool ids, mcp_servers)
  and the terminal `result` with `subtype error_during_execution`,
  `is_error true`, zeroed usage, and `errors ["Weekly usage limit
  reached. It resets in 1 day.: Buy credits to keep going now, or upgrade
  your plan for more weekly usage."]`. Exit 1; stderr repeats the wall
  prefixed `Error: `.
- `auth-wall.ndjson` / `.err` / `.exit`: the same one-shot invocation with
  an isolated `GROK_HOME` and a fake `XAI_API_KEY` (no credential was read,
  copied or changed). init announces `session_id ""`, `model "unknown"`,
  empty tool/skill/command lists, and the result carries
  `errors ["Not signed in. To authenticate without a browser, run:\n
  grok login --device-code\n\nAlternatively, set the XAI_API_KEY ..."]`.
  Exit 1.
- `resume-unknown.ndjson` / `.err` / `.exit`: one-shot
  `-r 00000000-1111-4222-8333-444444444444`. The result carries
  `errors ["No session found with ID: ... Sessions saved to the session
  registry weren't searched: no live xAI login is stored here; run
  `grok login` to search them."]`. Exit 1 - unknown ids error promptly on
  this install (no 90 s registry wait).
- `acp-session.ndjson` / `.err`: `grok agent stdio` driven over stdio in
  the `{t:"+<ms>", kind:"a:send"|"a:recv", line:<JSON>}` framing (t is
  client-side elapsed time, not harness output). One lifecycle:
  1. `initialize {protocolVersion:1, clientCapabilities:{}}` answers
     `agentCapabilities` (`loadSession`, `sessionCapabilities`
     `list`/`resume`/`close`) and `authMethods`.
  2. `session/new {cwd, mcpServers:[]}` answers `sessionId` (a minted
     UUID), `modes`, `models` (56 ids, `_meta.acceptsUnlistedModelIds
     true`), `configOptions` (model, reasoning_effort
     low/medium/high/xhigh, fast).
  3. `session/set_config_option {configId:"reasoning_effort",
     value:"low"}` - a BARE string value - answers the complete updated
     option list. (The agent-mode guide's `value: {value:"low"}` form is
     rejected `-32602 untagged enum SessionConfigOptionValue`.)
  4. An unknown method answers `-32601 Method not found`.
  5. `session/resume` / `session/load` of an unknown UUID both answer
     `-32603 Path not found.` immediately.
  6. An idle `session/cancel` notification leaves the process alive
     (the process answers the subsequent prompt).
  7. `session/prompt` answers the weekly-limit error `{code:-32003,
     message:"Rate limited", data:{message:"Weekly usage limit
     reached...", failure:"usage_pricing_required"}}`, after
     `_x.ai/session_notification turn_completed` (stop_reason
     `rate_limit`) and `_x.ai/session/prompt_complete`.

## ACP startup checks

On 2026-12-14, `grok agent --no-leader stdio` completed both handshake
requests (2 of 2) and exited 0. With memory off, Grok advertised 0 memory
commands out of 130. With memory on, it advertised 1 out of 133.
Neither check sent a prompt.

No Grok capture shows an ACP `usage_update` or its cost field. The USD
cost mapping follows the ACP schema alone.

## Tool selection

On 2026-12-14 the one-shot init event listed zero built-ins when hcn
excluded all 21 ids with `--disallowed-tools` and `--disable-web-search`.
A blank `--tools` value leaves all 21 available. The native `--tools read_file`
offered three ids (`read_file`, `search_tool` and `use_tool`), so hcn refuses
a read-only list before launch. Both live prompts hit the weekly limit.
ACP stdio has no tool flags or tool selection in its session config options.

## Redactions

The excerpts omit operator configuration and the machine's hostname.

- `limit-wall.ndjson`'s init line: `skills` and `slash_commands` (the
  operator's discovered skill and command lists) are replaced by
  `<redacted: operator agent configuration (skills), N chars>` markers
  naming the field and the original serialized length. The init line's
  `tools` (grok's built-in tool ids) and `mcp_servers` (empty) are harness
  data and stay as captured.
- The ACP excerpt omits command discovery, other sessions' listings and
  hook notifications. The initialize response uses `fixture-host` for
  `_meta.hostname`. All other selected ACP bytes stay unchanged.
- The receipt records each source digest, selection and output digest.
  The fixture test checks those digests without the raw files.

## Not captured

Successful inference, token streaming, tool calls, `session/request_permission`
requests, per-turn usage, compaction and escalation - the account's weekly
limit blocks them. The success-path decoding is written from grok's user
guide and the ACP schema and marked pending in the worker report.
