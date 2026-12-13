#!/bin/sh
# The nightly harness update, as fleet's queue (fleetq) runs it on the mini
# from this repository's main checkout: bring the checkout up to date, install
# its dependencies, then check the harnesses, Codex catalog and installed hcn.
#
# It runs only on a clean main branch, so a checkout with work in progress is
# left alone and the job fails instead of pulling under it.
#
# Run from the repository root: sh scripts/nightly-harness-update.sh

nightly() {
	test "$(git branch --show-current)" = main &&
		git diff --quiet HEAD &&
		git pull --ff-only --quiet &&
		pnpm install --frozen-lockfile --silent || return "$?"

	# Check the catalog after any Codex upgrade, even if another harness failed.
	bun scripts/nightly-harness-update.ts --upgrade
	harness_status=$?
	bun scripts/nightly-hcn.ts --upgrade
	hcn_status=$?
	if [ "$harness_status" -ne 0 ]; then return "$harness_status"; fi
	return "$hcn_status"
}

# The pull can rewrite this file. sh parses the braces whole before it runs
# them, so the exit below never reads the new text.
{
	nightly
	exit "$?"
}
