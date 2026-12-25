#!/bin/sh
# The nightly harness job, as fleet's queue (fleetq) runs it on the mini from a
# clone nobody develops in: bring the clone up to date, upgrade the harnesses
# and the installed hcn, then let an agent carry out what hcn has to catch up
# with. docs/harness-updates.md describes each step.
#
# It runs only on a clean main branch, so a clone with work in progress is
# left alone and the job fails instead of pulling under it. The hook setup
# registers the clone, without which no check passes in the agents' worktrees.
#
# Run from the repository root: sh scripts/nightly-harness-update.sh

nightly() {
	test "$(git branch --show-current)" = main &&
		git diff --quiet HEAD &&
		git pull --ff-only --quiet &&
		pnpm install --frozen-lockfile --silent &&
		pnpm --silent setup:hooks || return "$?"

	# Each step runs whatever the one before it did. The first failure is kept.
	status=0
	bun scripts/nightly-harness-update.ts --upgrade || status=$?
	bun scripts/nightly-hcn.ts --upgrade || { code=$?; [ "$status" -ne 0 ] || status=$code; }
	bun scripts/nightly-harness-agent.ts || { code=$?; [ "$status" -ne 0 ] || status=$code; }
	return "$status"
}

# The pull can rewrite this file. sh parses the braces whole before it runs
# them, so the exit below never reads the new text.
{
	nightly
	exit "$?"
}
