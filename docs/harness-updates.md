# Verifying a harness update

This procedure applies to Claude Code, Codex, pi, and Muse. `verifiedAgainst`
records evidence; it does not reject a working invocation when a version changes.
Native operation failures remain authoritative. Never switch the selected model,
truncate the request, or replay it automatically to conceal an incompatibility.

## Detect and reproduce

Fleet runs `scripts/nightly-harness-update.sh` on the Mini every night, from a
clone nobody develops in. It covers every harness in one job, in three steps.
Each step runs whatever the one before it did, and any failure makes the job
exit 1.

1. `scripts/nightly-harness-update.ts --upgrade` brings each installed harness
   to its latest release and logs one `<harness>: install:` result for each.
   Antigravity and OpenCode wait for a night when they are not running; Claude,
   Codex and pi keep releases side by side and do not wait. OpenCode comes from
   the npm package hcn verifies, installed under `~/.local`, not from Homebrew,
   whose formula follows a different release line. Codex goes through its
   standalone installer. Cursor and Muse are updated elsewhere.

   It then writes one request per harness that hcn has not caught up with to
   `~/.local/state/hcn-nightly-harness-update/pending/`: a release past the
   anchor with its release notes, models the harness offers and hcn refuses, or
   both. The folder drops a request once hcn has caught up. `--dry-run` prints
   the requests instead, and `--only <harness>` limits the run to one harness.
   A failed lookup, listing or upgrade, an unreadable version, an upgrade that
   leaves another version than the one wanted, and an upgrade deferred for three
   nights are failures.
2. `scripts/nightly-hcn.ts --upgrade` installs a newer stable `hcn` from npm
   into the prefix of the npm-global copy on PATH and verifies it with
   `hcn --version`. It leaves linked checkouts and mise-managed installs alone.
   Omit `--upgrade` to preview.
3. `scripts/nightly-harness-agent.ts` starts one agent per request, one at a
   time, in a worktree beside the clone. `scripts/nightly-harness-agent.md` is
   the agent's brief: it carries out the steps below, opens one pull request per
   harness and merges it once every check, the review and CI pass. The script
   confirms each merge with GitHub. Claude does the work, and Codex takes over
   when Claude reaches a usage limit. All agents together get five hours and one
   gets two. Unfinished work stays in its worktree for the next night. A request
   tried twice without a merge waits until it changes, and the job fails until
   then, unless another change already covers it. The job also fails when a merge
   went in without every CI check passing. Each run's brief, result and events are in `runs/` beside `pending/`.

The agent never publishes a release. New harness features are the owner's
decision; the agent collects them in the issue `Harness features to consider`.

### New models

`bun scripts/check-models.ts` asks each harness with a closed model list for the
models it offers, without running a turn: Claude's initialize reply, `codex
debug models`, the model picker of a new Muse ACP session, and the Cursor SDK's
catalog. It reports every id hcn refuses. pi, Antigravity and OpenCode accept
any clean id, so they have nothing to compare. A listed id that hcn leaves out
on purpose goes into `scripts/skipped-models.json` with the reason.

### Reproduce

Run `bun run check:versions` on the machine with the updated harness installed.
The weekly CI check covers published npm versions; Muse requires the local check.
Confirm the executable selected by `hcn inspect <harness> --runtime`, including
the caller's cwd, model, effort, mode, and resume choice. Preserve those choices
in the reproduction. Use a disposable workspace and synthetic sessions.

An update is a verification trigger, not proof of incompatibility. If a native
operation fails, retain its output and identify the changed interface before
editing a descriptor. An unchanged version is not proof that an operation works.

## Re-verify the declared contracts

Run both live suites with `SMOKE_HARNESS`, `SMOKE_MODEL`, `SMOKE_CWD`, and distinct
`SMOKE_CAPTURE_DIR` directories: `bun run smoke:seven` and
`bun run smoke:questions`. Keep `.smoke/seven.json`, `.smoke/questions.json`, and
the native recordings. These cover launch, output, tools, supported persistent
mode, resume recall, interruption, native failure, and escalation.

Also test each context contract the descriptor declares:

| Contract | Required live evidence |
|---|---|
| Native accounting | Full staged prompt and native history on a disposable resume fork; observed model and input limit; no assistant execution; malformed/failed operations remain unavailable. |
| Native compaction | Automatic trigger, successful replacement installation, and recall in a later process. Record the strategy, threshold overrides, and failure outcome. A short successful turn or manual compact acknowledgement is insufficient. |
| No context declaration | Accounting remains unavailable. Investigate new official interfaces before adding a declaration; historical usage and model-window size are not pending-prompt accounting. |

Lowered thresholds can exercise the compaction path. State that limitation;
they do not prove full-capacity behavior or lossless recall. Compaction failure
and oversized incoming content must preserve the native failure. Context
declarations are curated capabilities, not observations of the user's settings.

Antigravity's threshold override is the native env var
`AGY_CLI_AUTO_COMPACT_OVERRIDE` (since 1.5.15): a token count, a `K`/`M`
shorthand, or a percentage of the model's context window. Set it in the
shell running `hcn run antigravity` - the spawn inherits the parent
environment, so no hcn flag is needed and none exists. A probe that sets it
must record the value it used, and a capture that used it does not establish
the native default threshold (the 1.5.21 anchor exercised native defaults).

Completion requires passing applicable probes, an explanation for each skip,
and captured evidence consumed by regression tests. A skipped required probe is
not a verified capability. Failed verification keeps the previous evidence
anchor; it does not impose a blanket version refusal on unrelated operations.

## Keep the original captures

Redaction rewrites a committed fixture, so keep each unredacted recording and
probe report under `.scratch/<harness>-reverify-<version>/` in the main checkout.
Git ignores it. The nightly agent writes there too, the one place outside its
worktree the owner approved.

## Publish unattended

Before the nightly agent publishes a change the owner has not seen, it runs
`scripts/check-capture-redaction.ts <base> <head>`. The
check compares what the change adds, streamed text rejoined, with this machine's
instruction files and skills, and looks for MCP tool names, email addresses and unredacted hook
output. A finding keeps the change on the machine and tells the owner. It knows
only the configuration it reads, so it narrows the risk and does not remove it.

## Update and consume

After verification, update `verifiedAgainst`, `versionSource`, and
`escalation.observedOn` together from the observations. Capture new fixtures;
preserve previous recordings. Change interface descriptions only where evidence
shows changed behavior. Run `pnpm check` and audit the HCN skill and its claim
checks. CI must keep proving that older, newer, and unavailable version metadata
do not reject supported invocations, while unsupported modes/options, missing
executables, malformed accounting, and native failures remain failures.

A compatible installed harness works without waiting for this metadata refresh
to be published. A required HCN correction follows the normal release workflow.
Consumers such as Lucid update their exact HCN package pin, recapture fixtures,
and verify the selected executable and actual operations. Version comparisons,
harness capability tables, and automatic model substitution do not belong in
the consumer. Saved or uncertain user work requires its existing dispatch and
recovery authorization; maintenance probes do not execute it.
