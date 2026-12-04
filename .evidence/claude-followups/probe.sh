#!/bin/bash
# #519 probe v3: (a) MCP-served skills under --disable-slash-commands and
# (b) the MCP-resource tools with an empty vs resource-serving server set, on
# the same installed claude with otherwise identical flags. Every output is a
# task-owned path; no harness folder is listed or read.
# Sides: empty (no server), on (probe server), off (+ --disable-slash-commands),
# invoke / invoke-off (prompt asks for the skill).
# usage: probe.sh <results-dir>   (outside the repository: captures carry operator configuration)
set -u
DIR=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$1"
RES=$(cd "$1" && pwd)
WS=$(mktemp -d /tmp/hcn-followup-skills3.XXXXXX)
printf '{"mcpServers":{"probe-skills":{"type":"stdio","command":"node","args":["%s"]}}}\n' \
  "$DIR/server.mjs" >"$WS/probe.json"
printf '{"mcpServers":{}}\n' >"$WS/empty.json"
ASK="Invoke the skill named probe-skills:probe-mcp-skill (or probe-mcp-skill) with the Skill tool and follow it. If no such skill exists, reply with the single word missing."

run_side() {
  local side="$1" mcp="$2" prompt="$3"
  shift 3
  local out="$RES/$side"
  mkdir -p "$out"
  (cd "$WS" && env -u CLAUDECODE -u CLAUDE_CODE_ENTRYPOINT PROBE_DIR="$out" timeout 150 \
    claude -p "$prompt" --model claude-sonnet-5-5 \
    --output-format stream-json --verbose --setting-sources project \
    --no-session-persistence --debug-file "$out/debug.txt" \
    --strict-mcp-config --mcp-config "$WS/$mcp" "$@" \
    </dev/null >"$out/stream.ndjson" 2>"$out/stderr.txt")
  echo "$side claude exit=$?"
}

run_side empty empty.json "reply with the single word ok"
run_side on probe.json "reply with the single word ok"
run_side off probe.json "reply with the single word ok" --disable-slash-commands
run_side invoke probe.json "$ASK" --allowedTools Skill
run_side invoke-off probe.json "$ASK" --allowedTools Skill --disable-slash-commands

node - "$RES" <<'EOF'
const { readFileSync, existsSync } = require("node:fs");
const res = process.argv[2];
const text = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");
const name = (x) => (typeof x === "string" ? x : x.name);
for (const side of ["empty", "on", "off", "invoke", "invoke-off"]) {
  const records = text(`${res}/${side}/stream.ndjson`)
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
  const init = records.find((r) => r.type === "system" && r.subtype === "init");
  const result = records.find((r) => r.type === "result");
  const tools = (init?.tools ?? []).map(name);
  const skills = (init?.skills ?? []).map(name);
  console.log(`## ${side}`);
  console.log(`version ${init?.claude_code_version} mcp ${JSON.stringify(init?.mcp_servers?.map((s) => [s.name, s.status]))}`);
  console.log(`tools ${tools.length}: Skill=${tools.includes("Skill")} WebFetch=${tools.includes("WebFetch")} resource tools=[${tools.filter((t) => /Resource/.test(t)).join(", ")}]`);
  console.log(`skills ${skills.length}, probe ones: [${skills.filter((s) => /probe/.test(s)).join(", ")}]`);
  console.log(`result: ${String(result?.result ?? "").slice(0, 120)}`);
  const methods = [...new Set(text(`${res}/${side}/server-received.log`).split("\n").filter(Boolean))];
  console.log(`server saw: ${methods.join(" | ") || "(nothing)"}`);
  const lines = text(`${res}/${side}/debug.txt`)
    .split("\n")
    .filter((l) => /probe-skills|skills\/list|MCP skill|skills of|disableDirectMcpSkills/i.test(l))
    .map((l) => l.slice(0, 260));
  console.log(lines.slice(0, 25).join("\n") || "(no matching debug lines)");
}
EOF
rm -rf "$WS"
