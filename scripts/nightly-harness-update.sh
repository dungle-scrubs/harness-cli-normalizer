#!/bin/sh
# The nightly harness update, as fleet's queue (fleetq) runs it on the mini
# from this repository's main checkout: bring the checkout up to date, install
# its dependencies, then upgrade the harnesses and write the re-verification
# requests (scripts/nightly-harness-update.ts).
#
# It runs only on a clean main branch, so a checkout with work in progress is
# left alone and the job fails instead of pulling under it. Each step runs
# only when the one before it succeeded, and the script exits with the status
# of the step that failed.
#
# Run from the repository root: sh scripts/nightly-harness-update.sh

nightly() {
	test "$(git branch --show-current)" = main &&
		git diff --quiet HEAD &&
		git pull --ff-only --quiet &&
		pnpm install --frozen-lockfile --silent &&
		bun scripts/nightly-harness-update.ts --upgrade
}

# The pull can rewrite this file. sh parses the braces whole before it runs
# them, so the exit below never reads the new text.
{
	nightly
	exit "$?"
}
