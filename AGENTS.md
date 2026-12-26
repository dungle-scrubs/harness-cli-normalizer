# Agent Instructions - harness-cli-normalizer

Shared, harness-independent guidance for any agent working in this repo.

Enforced rules and their proofs: [docs/agents/rules.md](docs/agents/rules.md).

## What this is

A CLI product (`hcn`) that normalizes the differences between AI coding-agent
CLIs (Claude Code, Codex, pi, Muse, Cursor CLI, Antigravity CLI, and OpenCode
CLI) into one
stable surface. Each harness is described as pure data; interpretation and execution
layers consume those descriptors. The `hcn` binary is the product; internal
library layers are not an install surface. The one package export besides the
binary is the NDJSON protocol's TypeScript types at `./protocol` (ADR 0014),
and nothing else. The package is published to npm as
`@dungle-scrubs/harness-cli-normalizer` (`publishConfig.access: public`) and is
source-public.

## Roadmap

`ROADMAP.md` lists planned work, such as new harnesses. Read it before
starting a feature, and update it when planned work ships or changes.

## Architecture - three layers, one-way dependencies

```
knowledge        -> interpretation        -> execution
(pure data)         (pure functions)        (process lifecycle, impure)
```

- `src/knowledge/` - immutable harness **descriptors** as pure data. One file
  per harness (`claude-code.ts`, `codex.ts`, `pi.ts`, `muse.ts`, `cursor.ts`,
  `antigravity.ts`, `opencode.ts`)
  plus shared types in `descriptor.ts`. Descriptors are `deepFreeze`'d. Vocabularies that
  consumers branch on (`LimitCode`, `AuthFailureKind`, `HarnessMode`) are
  closed unions on purpose - a descriptor cannot invent a code a consumer has
  no arm for.
- `src/interpretation/` - pure functions that read descriptors and inputs and
  return values (argv shapes, store paths, resume parsing, identity, limits).
- `src/execution/` - owns process lifecycle (`openSession`, `streamTurn`) and
  emits `HarnessEvent` values. This is the only impure layer.

The dependency is one-way. The normalizer never imports chat/protocol types
from any consumer (e.g. lucid). A non-lucid consumer can use the runner
standalone.

## Scope - the test a new feature must pass

hcn does two jobs: it **normalizes** seven harness interfaces, and it
**supervises** one process while that process runs. `CONTEXT.md` says which
existing code does which; ADR 0007 states the boundary.

Before adding functionality, apply this test. A feature belongs when it either:

1. **Normalizes** something the harnesses each do differently, expressing them in
   one vocabulary and deciding nothing; or
2. **Supervises one process** hcn itself spawned, for as long as it runs.

A feature that tracks, correlates, or stores anything **across process
boundaries** does not belong. That is the caller's job, because only the caller
knows what a unit of work is.

Two habits that follow:

- **Check whether the harness already does it.** hcn built its own send queue on
  top of two harnesses that both queue natively - claude mid-turn, pi via
  `steer`/`follow_up`. Duplicating a capability is not normalizing it. Forward
  the native mechanism, or write through and let the harness behave.
- **A feature that fails the test is not necessarily wrong** - it may belong in
  the caller. Say where it belongs rather than only that it does not belong here.

### Supervision is frozen

The supervising parts are the list in `CONTEXT.md` ("What hcn supervises"), and
that list is closed. Adding a part, or widening one so it owns a new decision,
happens only when the maintainer asks for it in the request. Passing the scope
test above is not enough: a supervising feature has to pass the test *and* be
asked for.

These are not additions and need no ask: rendering an existing preset onto a
harness being added, fixing a supervising part that behaves wrong, removing
supervision or handing a policy back to a harness that gained the native
mechanism, and reporting a new observation.

Found a candidate anyway? Record it in `ROADMAP.md` under "Declined -
supervision" with the date and the reason, then stop. Recorded as ADR 0008,
which also carries the four surfaces the maintainer marked for later review.

## Invariants - enforced by tests, not promised in comments

These gates exist because the layer boundaries are load-bearing. Do not weaken
them; if a change needs to, change the gate test deliberately.

- **Purity gate** (`test/interpretation/purity.test.ts`): no file under
  `src/interpretation` or `src/knowledge` may import `node:` builtins,
  `require`, `process.env`, `Date.now`, `Math.random`, or `Bun.spawn/spawn`.
  Both layers stay 100% pure.
- **Chat seam gate** (`test/no-chat-imports.test.ts`): no file under `src/`
  may import lucid, frames, chat-protocol, or reducer. The dependency stays
  one-way.
- **Dual-runtime** (`src/execution/`): the execution layer runs identically on
  Node and Bun. It never imports `child_process` and never calls
  `process.kill` outside the `node-deps` adapter. All process I/O and
  signalling flows through the injected `{ spawn, clock, signal }` primitives.

## Toolchain

- **Language/runtime**: TypeScript, Node >= 24, also runs on Bun.
- **Package manager**: pnpm (declared via `packageManager` + `pnpm-lock.yaml`).
  Bun is used only to run scripts/tests; `bunfig.toml` disables Bun's
  auto-install so it cannot build a parallel dependency tree.
- **Lint/format**: Biome (single quotes off - double quotes; semicolons
  always; 2-space; width 100).
- **Tests**: dual lane - `vitest run` (`test/**`) and `bun test`. Both must
  pass. The bun lane is scoped to `test/` via `bunfig.toml`.
- **Hooks**: lefthook. Pre-commit runs the placement gate, Biome `--write` and
  `tsc --noEmit`; pre-push runs TruffleHog on the repo.

## Commands

```bash
pnpm install                # install deps (frozen lockfile in CI)
pnpm setup:hooks            # primary checkout root only: register it and install the shared hooks
pnpm check                  # full verification gate
pnpm lint                   # biome check .
pnpm typecheck              # tsc --noEmit
pnpm test                   # vitest run
pnpm test:bun               # bun test
bun run demo <harness> "<prompt>"   # drive a harness, watch the event stream
bun scripts/check-versions.ts       # compare descriptors to published versions
```

## Conventions

- Whenever hcn is updated, audit the hcn skill in `skills/hcn/` (`SKILL.md`,
  its references and its scripts) against the updated CLI, so flags,
  defaults, harness support, examples, and event contracts reflect the
  update. Before calling the work complete, run `pnpm build` and then
  `pnpm check:skill`, which runs `skills/hcn/scripts/check-claims.sh`
  against `dist/cli.js` and `test/skill/check-claims.test.sh`; report any
  remaining mismatch or blocker. `pnpm check:skill` sets
  `CHECK_CLAIMS_REQUIRE_SNAPSHOT=1`, so it needs `TMPDIR` on a clone-capable
  filesystem (APFS on macOS, XFS with reflink or btrfs on Linux); CI mounts
  one. This repository is the skill's only source: edit it here, never in a
  copy downstream.
- When a harness ships, update the harness rosters in `AGENTS.md`, `CONTEXT.md`,
  `README.md`, and `CONTRIBUTING.md` in the same change.
- A hand-written reader for an external binary format ships with byte-level
  malformed-input tests beside its happy-path checks: truncated and oversized
  declared lengths, out-of-bounds offsets, cyclic chains, and cross-boundary
  reads. Cross-checking against a reference implementation proves only that
  well-formed input agrees. Close that parser's independent review before
  updating help text, docs, README, or the hcn skill on top of it.
- Survey a native store through this repository's own resolution, never a
  hardcoded default path. `src/cli/store-root.ts` (`transcriptStoreRoot`,
  `transcriptListingRoot`) applies each harness's environment overrides
  (`PI_CODING_AGENT_DIR`, `CODEX_HOME`, `CLAUDE_CONFIG_DIR`, `XDG_*`,
  `CURSOR_CONFIG_DIR`), and `docs/transcripts.md` documents the same
  precedence. A probe that skips the resolver can find an empty default
  directory while the populated store sits elsewhere. This covers throwaway
  measurement probes and scratch scripts, not only shipped code. A probe whose
  numbers reach a ticket, a document, or a commit message is evidence, and it
  resolves roots and candidates the same way.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org/)
  (`feat:`, `fix:`, `perf:`, `refactor:`, `docs:`, `chore:`, `ci:`, `test:`).
  release-please reads these to cut releases and write `CHANGELOG.md`.
- When a harness descriptor's facts are re-verified against a new CLI version,
  bump `verifiedAgainst` and `versionSource` together, update `escalation.observedOn` from the probe output, and re-capture fixtures.
  `verifiedAgainst` is the anchor for the harness-update pipeline; do not bump
  it without re-running the capability tripwires locally (`bun run smoke:seven` and `bun run smoke:questions`) and transcribing their `observedOn` values into the descriptors.
- Test fixtures under `test/fixtures/` are captured real harness output kept as
  evidence. They legitimately contain absolute paths and session metadata -
  do not scrub or "clean" them. A fixture directory's `README.md` is a human
  note about the capture, not captured output: a factual error in it may be
  corrected in place, saying what it got wrong, when and in which issue.
- **One class of content is redacted from a capture, and only this one: the
  operator's own agent configuration.** Several harnesses echo their discovered
  context back into the stream, so a capture taken on a configured machine can
  contain the operator's global instruction file, their skill library, their
  local docs paths and their tool descriptions verbatim. That is machine
  configuration, not harness behaviour, and this repository is source-public.
  Pi carries it in `message.sections` (`project_context`, `docs`, `skills`) and
  in `toolsAdded[].description`; claude carries hook stdout the same way. Every
  other field stays byte for byte as the harness emitted it, the tests that
  consume the fixture must still pass unchanged, and the replacement names the
  field and keeps the original length, as in
  `<redacted: operator agent configuration (skills), 24748 chars>`.
  A credential scanner does not catch this: the content holds no secrets, so
  TruffleHog passes it. Grep a new capture for your own configuration by hand
  before committing it, and before publishing any probe capture anywhere.

## HCN rule for missed red-first proof

Run the failing oracle before changing production by default. If the fix
already exists, recover the proof automatically without asking the owner for
a timing exception. Accept retrospective proof only when all four conditions hold.

1. The tests demonstrably fail for the intended defect against the unchanged
   original production revision.
2. The same tests pass against the fix.
3. No assertions or coverage requirements have been weakened.
4. An independent reviewer confirms the evidence for all three checks.

Follow the [replay checklist](docs/agents/rules.md#retrospective-oracle-proof).
This HCN rule overrides timing-only rejections in the upstream oracle instructions
and review skills. Keep the original chronology in the record. Missing proof
blocks acceptance. All other law approvals, checks and review requirements stand.

## Laws cover every case they entail

A law the maintainer approved covers every in-scope case it entails,
including combinations the original examples missed. Cite the law, show why
the case follows it, and respect the limits it states. Keep the probe, the
failing-first oracle, the review and the checks. Extending the tests to
such a case, and fixing the mismatches it finds, need no further approval.
A new promise, a changed scope, or a behavior nobody has decided still
needs the maintainer's approval.

<!-- BEGIN @tanstack/oracles (template 4) -->

## Oracle tests

This repository tests its design with `@tanstack/oracles`. An oracle
captures the code's design as laws and enforces them against an independent
model. Work oracle first, production second.

**Who owns what.** The laws belong to the people who maintain this
repository: what the code promises, the authority for each promise, and its
limits. Propose a law, but do not adopt or change one without their
approval. Keep fixes within the requested scope and follow the
repository's architecture, review, and verification rules above.

**How the work goes.**

- **Probe first.** Before you propose anything, call the real code with
  small scripts and show what they print. Every law and every finding comes
  with a probe that can be rerun.
- **Propose the laws, then build only the approved ones.** Each law is a
  "For every …" sentence with where its promise is written: the docs, a
  test, or a maintainer's decision. A question nobody has decided is fine:
  state it as a limit.
- **Red first, like TDD, but the oracle goes red.** A bug becomes a law and
  a history that fail on the unchanged code. Then fix production at once,
  and show the run going green.
- **Never weaken or quarantine an oracle:** no skip, no `test.fails`, no
  loosened expectation, no switch that turns a check off.
- **Build the strongest model the laws need.** Compare every observable
  result they speak about. The model states the rule a user relies on,
  never the code's algorithm, even when the docs describe that algorithm.
  Give each law a calibration: a wrong answer the check must reject.
- **Run the oracles only through the gap check, never Vitest alone.** It
  prints each test file's result first, then each gap as it is judged, and
  ends with one `oracle-gaps: done` line. A run
  can take minutes: start it in the background with output to a log at a
  path of its own (never a fixed path under `/tmp`), and read the new lines
  every few seconds, acting on a failure first. Stop a
  run only by the process ID you recorded, never by name.
- **Green is not done.** A gap is a change to the owned code that no law
  notices. There are no equivalent mutants: never call one equivalent.
  Widen the histories or the check until the oracle sees it, and keep going
  until a bug or a design question turns up.
- **Report classes of bugs:** the rule broken, and the measured share of
  generated inputs that break it. Never call one minor.

**Skills.**

- To explore an area of the code (or the whole repository), find where an
  oracle would help, or propose a new one, read
  `node_modules/@tanstack/oracles/skills/oracles-explore/SKILL.md` in full
  and follow it.
- Before you create or change an oracle, or change production code that an
  oracle owns, read `node_modules/@tanstack/oracles/skills/oracles-design/SKILL.md`
  in full and follow it.
- Before you review oracle work, read
  `node_modules/@tanstack/oracles/skills/oracles-review/SKILL.md` in full.
- Before you act on review findings, read
  `node_modules/@tanstack/oracles/skills/oracles-evaluate-review/SKILL.md` in
  full.
- Run `pnpm lint` on changes. The Oracles ESLint presets are unavailable
  here because typescript-eslint 8 excludes TypeScript 7. Keep Biome enabled.
- Typecheck each oracle file after you edit it (Vitest strips types without
  checking them).
- Oracle files: `test/oracles/*.oracle.ts`. Gap check: `pnpm test:oracles`.

<!-- END @tanstack/oracles -->
