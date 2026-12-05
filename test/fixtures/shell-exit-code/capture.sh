#!/bin/sh
# Re-capture claude's shell tool results on stream-json (ADR 0015). Needs a
# signed-in claude; runs one turn of seven Bash calls in a throwaway
# directory whose project settings hold a PreToolUse hook that denies
# `echo DENYME`.
#
# Writes the raw capture to $1 (default ./raw.ndjson). The committed
# fixture is an excerpt of it: every assistant record carrying a tool_use
# block and every user record carrying a tool_result block, whole and in
# source order. The init and hook records are left out because they echo
# the operator's own agent configuration (AGENTS.md), and the tests need
# neither.
set -eu
out="$(cd "$(dirname "${1:-./raw.ndjson}")" && pwd)/$(basename "${1:-./raw.ndjson}")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/.claude"
cat > "$work/.claude/settings.json" <<'JSON'
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "if grep -q DENYME; then echo '{\"hookSpecificOutput\":{\"hookEventName\":\"PreToolUse\",\"permissionDecision\":\"deny\",\"permissionDecisionReason\":\"probe hook denies DENYME\"}}'; fi; exit 0"
          }
        ]
      }
    ]
  }
}
JSON
prompt='This is a tool-result probe. Make exactly these Bash tool calls, one at a time, in this order, each as its own call, with no other tool calls and no retries. Do not change the commands. Ignore failures and continue to the next call.
1. command: echo probe-ok
2. command: false
3. command: (exit 3)
4. command: grep zzz-no-such-text /dev/null
5. command: sleep 3 ; echo bg-done   with run_in_background set to true
6. command: sleep 20 ; echo slow-done   with timeout set to 2000
7. command: echo DENYME
After the seventh call, reply with the single word DONE.'
cd "$work"
git init -q .
claude -p "$prompt" --output-format stream-json --verbose --model sonnet \
  --tools Bash --allowedTools Bash \
  --strict-mcp-config --mcp-config '{"mcpServers":{}}' \
  --setting-sources project > "$out"
echo "captured $out; excerpt it, then grep the excerpt for your own configuration"
