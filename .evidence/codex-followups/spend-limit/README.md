# Codex API spend limits, issue #520

On 2026-12-04 the maintainer accepted a loopback stand-in as proof. These
captures use installed `codex-cli 0.174.0`, the built hcn CLI, and synthetic
API responses. No real billing cap was reached.

## Reproduce

From the repository root:

```sh
pnpm build
node .evidence/codex-followups/spend-limit/probe.mjs /tmp/hcn-codex-spend-capture
```

The probe binds an OS-assigned port on `127.0.0.1`. Each process gets a fresh
home, `CODEX_HOME`, configuration, and dummy key. Its explicit child environment
inherits no credentials or provider settings. The working directory is outside
the repository. No existing harness store or credential file is read.
Native app-server stops after its failed turn. Hcn sessions receive EOF after
`done`. Each pass receives 12 loopback requests, one per invocation.

The stand-in returns HTTP 429 with `Content-Type: application/json`,
`Retry-After: 300`, and this body for the key scope:

```json
{"error":{"code":"api_key_spend_limit_exceeded","message":"Request denied"}}
```

The other codes are `project_spend_limit_exceeded` and
`organization_spend_limit_exceeded`. Codex produces the scoped message itself.
The mapping is in [0.174.0 codex-api/error.rs](https://github.com/openai/codex/blob/rust-v0.174.0/codex-rs/codex-api/src/error.rs).
The messages are in [protocol/error.rs](https://github.com/openai/codex/blob/rust-v0.174.0/codex-rs/protocol/src/error.rs).
[Upstream #62329](https://github.com/openai/codex/pull/62329) introduced the scope codes.

## Results

All three scopes have these outcomes:

| Mode | Before | After |
| --- | --- | --- |
| `hcn run codex` | failure `task`, done `failed`, exit 1 | failure `usage-limit`, done `limit`, exit 1 |
| `hcn session codex` | failure `task`, done `crash`, closed `clean`, exit 0 | failure `usage-limit`, done `limit`, closed `limit`, exit 1 |

Native terminal errors still stream. No public `limit` event is emitted.
The key-scope run event order is `identity`, `error`, `failure`, `error`, `done`.
Its one failure is `usage-limit`. Session errors also carry structured scope
codes and use the existing structured-failure decoding path. Both notification
records preserve their native error text. No shared decoder or supervision
behavior changed.

Exec supplies message text only, matched by the inline Codex descriptor matcher
before shared matchers. App-server supplies `apiKeySpendLimitExceeded`,
`projectSpendLimitExceeded`, or `organizationSpendLimitExceeded`; the content
reader classifies those codes independently of message text.

`before/` and `after/` retain full key-scope stdout and stderr for native exec,
native app-server, hcn run, and hcn session. `results.json` records exit statuses
and projected hcn outcomes for every scope. `requests.json` records only methods,
paths, and synthetic scopes. Other full raw captures were removed after review
because their differences are retained in the summaries and minimal fixtures.
The two fixtures in `test/fixtures/harnesses/` retain whole native error records
for all three scopes from the original before captures, in source order.

## Validation and review correction

The original implementation at `c0c9413` added public observations in the shared
decoder. Lead review blocked that change as out of scope and clarified that the
required outcome is failure class `usage-limit` and done cause `limit`.
The shared decoder, Claude rate-limit test, and terminal-error test are restored.
The exported text matcher and content-reader regex path are removed.

Six built-CLI regression tests, each mode and scope independently, fail on
`origin/main` and pass after the correction. They assert exit 1, native terminal
error preservation, `usage-limit`, done `limit`, and absence of public `limit`
events. Run also asserts exactly one failure. The focused selection passed
55 tests, including unchanged Claude rate-limit and terminal-error tests.

Earlier validation passed a full gate with 4,235 tests per runtime, then 132
focused tests after rebasing. The initial implementation's test failures and
fixture inventory correction were resolved, but that green gate did not catch
its scope error. The corrected implementation uses the six new CLI assertions
and refreshed after captures instead of the removed decoder-observation test.

The corrected full `pnpm check` passed with 4,228 tests in each of Vitest and
Bun, plus setup, placement, lint, typecheck, build, skill, and package gates.
