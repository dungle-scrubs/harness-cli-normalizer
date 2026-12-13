# Verifying a harness update

This procedure applies to Claude Code, Codex, pi, and Muse. `verifiedAgainst`
records evidence; it does not reject a working invocation when a version changes.
Native operation failures remain authoritative. Never switch the selected model,
truncate the request, or replay it automatically to conceal an incompatibility.

## Detect and reproduce

`scripts/nightly-harness-update.ts` runs this detection unattended. With
`--upgrade` it first brings each installed harness to its latest release and
logs one `<harness>: install:` result for each. Codex, Antigravity, and
OpenCode wait for a night when they are not running; Claude and pi keep releases
side by side and do not wait. OpenCode comes from the npm package hcn verifies,
installed under `~/.local`, not from Homebrew, whose formula follows a different
release line. Cursor and Muse are updated elsewhere.
It then writes one request for each harness still past its anchor, carrying
the release notes, to `~/.local/state/hcn-nightly-harness-update/pending/`, and a
session carries out the steps below from it. The folder drops a request once
its harness is no longer past its anchor. With `HCN_UPDATE_HANDOFF=graybox` the
job hands each request to graybox instead. Each request then carries a push
target: graybox builds and verifies a routine one, merges it through a pull
request once CI passes and the check under "Publish unattended" finds nothing,
and asks about anything noteworthy through chat. A harness already handed off at
the same version is skipped, and a newer version waits while graybox still has
the harness's earlier request open. `--dry-run` prints the requests instead,
and `--only <harness>` limits the run to one harness.

The run exits 1 on any failed lookup, upgrade or handoff, on an unreadable
version, on an upgrade that leaves another version than the one wanted, and on
an upgrade deferred for three nights.

Run `bun run check:versions` on the machine with the updated harness installed.
The weekly CI check covers published npm versions; Muse requires the local check.
Confirm the executable selected by `hcn inspect <harness> --runtime`, including
the caller's cwd, model, effort, mode, and resume choice. Preserve those choices
in the reproduction. Use a disposable workspace and synthetic sessions.

An update is a verification trigger, not proof of incompatibility. If a native
operation fails, retain its output and identify the changed interface before
editing a descriptor. An unchanged version is not proof that an operation works.

## Nightly Codex catalog and hcn installation

Fleet runs `bun scripts/nightly-hcn.ts --upgrade` after the harness upgrades
on the Mini, even if a harness failed. Omit `--upgrade` to preview both checks
without changing the installation or writing a request.

- Each night, compare the visible models in `codex debug models` with the
  checkout's Codex descriptor, even when the CLI version stayed the same.
  New IDs appear in the job output and in
  `~/.local/state/hcn-nightly-harness-update/codex-models.md` (under
  `XDG_STATE_HOME` when set). Verify the IDs and their supported efforts
  before adding them. A successful check with no additions clears the
  request. A failed lookup leaves the previous request in place.
- Check the existing npm-global `hcn` on PATH against the package's
  `latest` tag. Install a newer stable version into the same prefix and
  verify it with `hcn --version`. The job leaves linked checkouts and
  mise-managed installs alone.

Either check can fail the job without preventing the other check from running.
Finding a new model counts as a successful check. Installing a release only
enables models already supported by that release.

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
Git ignores it. A build that runs in a work copy writes there too, and the
nightly request grants that one write outside the work copy.

## Publish unattended

Before graybox publishes a change nobody reviewed, it runs
`scripts/check-capture-redaction.ts <base> <head>` from the main checkout. The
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
