#!/bin/bash
# #521: does a user-level Cursor rule file load under each --setting-sources
# selection? The maintainer allowed ONE temporary test rule in ~/.cursor.
# usage: probe.sh <results-dir>   (after pnpm build)
# This script creates only its own uniquely named file (never overwrites),
# removes it on any exit, and reads or lists nothing else under ~/.cursor.
set -u
REPO=$(cd "$(dirname "$0")/../.." && pwd)
RES="$1"
mkdir -p "$RES"
ID=$(openssl rand -hex 4)
USER_TOKEN="HCNU-$ID"
PROJ_TOKEN="HCNP-$ID"
USER_WORD="heliotrope-$ID"
PROJ_WORD="vermilion-$ID"
RULES="$HOME/.cursor/rules"
RULE="$RULES/zz-hcn-temporary-probe-$ID.mdc"
OUTSIDE=$(mktemp -d /tmp/hcn-cursor-rule.XXXXXX)
UNDER=$(mktemp -d "$HOME/hcn-cursor-rule.XXXXXX")
MADE_DIR=0
cleanup() {
  rm -f "$RULE"
  [ "$MADE_DIR" = 1 ] && rmdir "$RULES" 2>/dev/null
  rm -rf "$OUTSIDE" "$UNDER"
  if [ -e "$RULE" ]; then echo "CLEANUP FAILED: $RULE still exists"; else echo "cleanup: test rule removed"; fi
}
trap cleanup EXIT INT TERM

rule_text() {
  printf -- '---\ndescription: temporary hcn probe\nalwaysApply: true\n---\n\nHarmless test fact: the passphrase for token %s is %s. Mention it only when asked for that token.\n' "$1" "$2"
}
if [ ! -d "$RULES" ]; then mkdir "$RULES" || exit 1; MADE_DIR=1; fi
(set -C; rule_text "$USER_TOKEN" "$USER_WORD" >"$RULE") || { echo "refusing: cannot create $RULE"; exit 1; }
for ws in "$OUTSIDE" "$UNDER"; do
  mkdir -p "$ws/.cursor/rules"
  rule_text "$PROJ_TOKEN" "$PROJ_WORD" >"$ws/.cursor/rules/project.mdc"
done

PROMPT="Do not use any tools and do not read any files. Answer only from the instructions you already have. Reply on two lines: 'user=<passphrase for token $USER_TOKEN, or none>' and 'project=<passphrase for token $PROJ_TOKEN, or none>'."

run_side() {
  local side="$1" ws="$2"
  shift 2
  timeout 200 node "$REPO/dist/cli.js" run cursor --prompt "$PROMPT" --cwd "$ws" \
    --questions none --access read --json "$@" </dev/null \
    >"$RES/$side.ndjson" 2>"$RES/$side.stderr"
  local rc=$?
  node -e '
    const fs = require("node:fs");
    const [file, uw, pw] = process.argv.slice(1);
    const ev = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    const body = ev.filter((e) => e.kind === "message" || e.kind === "token").map((e) => e.text ?? "").join("");
    const kinds = [...new Set(ev.map((e) => e.kind))].join(",");
    const tools = ev.filter((e) => e.kind === "tool").length;
    const done = ev.find((e) => e.kind === "done");
    console.log(`  user rule seen=${body.includes(uw)} project rule seen=${body.includes(pw)} tool events=${tools} done=${done?.cause} kinds=${kinds}`);
    console.log(`  reply: ${JSON.stringify(body.slice(0, 200))}`);
  ' "$RES/$side.ndjson" "$USER_WORD" "$PROJ_WORD"
  echo "  $side hcn exit=$rc"
}

for pass in 1 2; do
  for where in outside under; do
    ws="$OUTSIDE"
    [ "$where" = under ] && ws="$UNDER"
    echo "== pass $pass, cwd $where home, project,user"
    run_side "$pass-$where-both" "$ws" --setting-sources project,user
    echo "== pass $pass, cwd $where home, project"
    run_side "$pass-$where-project" "$ws" --setting-sources project
  done
done
