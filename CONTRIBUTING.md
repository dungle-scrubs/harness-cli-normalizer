# Contributing

Thanks for your interest in `harness-cli-normalizer`. This CLI product (`hcn`) normalizes
the differences between AI coding-agent CLIs (Claude Code, Codex, pi, Muse, Cursor CLI,
Antigravity CLI, OpenCode CLI, and Grok Build) into pure data descriptors plus interpretation and
execution layers. The `hcn` binary is the product; internal library layers are not an install
surface.

## Setup

Requires Node >= 24, [Bun](https://bun.sh/), and
[pnpm](https://pnpm.io/) (the version is pinned via `packageManager`).

```bash
git clone https://github.com/dungle-scrubs/harness-cli-normalizer.git
cd harness-cli-normalizer
pnpm install
pnpm setup:hooks
```

Installing never touches Git hooks. `pnpm setup:hooks`, run once from the
primary checkout root (never a linked worktree), registers that checkout as
the primary (`core.worktree`) and installs the shared hooks into the common Git
directory with their own copy of Lefthook. `pnpm check` starts with
`pnpm check:setup`, which fails until this is done. Any existing configured hook
that this setup did not write, including one an older `lefthook install`
generated, stops it; inspect them, then rerun with `pnpm setup:hooks --replace`
to back them up and replace them. Hooks under other names are left alone.

The primary checkout is always the current directory, but the setup script may
come from another checkout of the same repository, which then supplies the
hook runtime, `lefthook.yml` and Lefthook:
`node <checkout>/scripts/install-hooks.ts`. A script from a different
repository is refused.

## Day-to-day commands

```bash
pnpm check       # the full gate: lint + typecheck + build, then vitest + bun test + skill check
pnpm lint        # biome check .
pnpm typecheck   # tsc --noEmit
pnpm test        # vitest run
pnpm test:bun    # bun test
pnpm test:mutation # optional focused mutation audit of pure normalization code
```

`pnpm check` is what CI runs. Run it locally before pushing; both test lanes
(vitest and bun) must pass. The build runs first because dist/ is git-ignored
and the CLI stub tests fail when it is missing or stale. `pnpm test` on its
own needs a fresh `pnpm build` first for the same reason.

`pnpm test:mutation` runs four isolated Stryker passes over failure classification,
argv construction, content decoding (including the shared Cursor tool-outcome parser),
and persistent-session input. It is a manual,
non-blocking audit and is not part of `pnpm check` or CI. Run one module with a
`test:mutation:<module>` script when reviewing a local change. Each lane writes its
actionable report to `reports/mutation/<module>.json` and enforces its own reviewed
regression floor. The command runner cannot identify changed test files, so do not
enable Stryker incremental mode for these lanes.
Run mutation lanes sequentially. Treat a `Timeout` mutant as undetected until the
smallest matching `--mutate` scope reproduces non-termination in isolation. Recheck
every Stryker disable directive when `@stryker-mutator/core` crosses a major version.

## Architecture and invariants

The codebase has three layers with a one-way dependency:

```
knowledge (pure data) -> interpretation (pure functions) -> execution (impure)
```

Two invariants are **enforced by tests**, not by convention. Read them before
changing the layer boundaries:

- `test/interpretation/purity.test.ts` - `src/interpretation` and
  `src/knowledge` must be 100% pure: no `node:` imports, no `process.env`,
  no `Date.now`/`Math.random`/`Bun.spawn`.
- `test/no-chat-imports.test.ts` - nothing under `src/` may import consumer
  chat/protocol types. The dependency stays one-way.

The execution layer runs identically on Node and Bun and reaches the process
only through injected `{ spawn, clock, signal }` primitives - it never imports
`child_process` directly.

## Test fixtures

Files under `test/fixtures/` are captured real harness output, kept as
evidence. They contain absolute paths and session metadata on purpose. Do not
scrub them.

## Commits and releases

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add muse session-limit matcher
fix: correct codex resume token parsing
docs: clarify descriptor versionSource
```

release-please reads these prefixes to version releases and write
`CHANGELOG.md`. While pre-1.0, `feat:` bumps the patch version.

## Pull requests

- Branch from `main` and open a PR against `main`. Direct pushes are blocked.
- CI must pass (lint, typecheck, both test lanes).
- Keep the layer purity and chat-seam invariants intact.
- Reference any issue in the PR description (`Closes #123`).
