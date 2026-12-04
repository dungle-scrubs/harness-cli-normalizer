# Codex API spend limits, issue #520

On 2026-12-04 the maintainer accepted a loopback stand-in as proof. These
captures use installed `codex-cli 0.174.0`, the built hcn CLI, and synthetic
API responses. No real billing cap was reached.

## Reproduce

From the repository root, build hcn and run:

```sh
pnpm build
node .evidence/codex-followups/spend-limit/probe.mjs /tmp/hcn-codex-spend-capture
```

The probe binds an OS-assigned port on `127.0.0.1`. Every process gets a fresh
home, `CODEX_HOME`, configuration, and dummy key. Its explicit child environment
inherits no credentials or provider settings. The working directory is outside
the repository, so operator instruction files do not load. Native app-server
is stopped after its failed turn. Hcn sessions receive EOF after `done`.
No existing harness store or credential file is read.

The stand-in returns HTTP 429, `Content-Type: application/json`, and
`Retry-After: 300`, with this body for each scope:

```json
{"error":{"code":"api_key_spend_limit_exceeded","message":"Request denied"}}
```

The other codes are `project_spend_limit_exceeded` and
`organization_spend_limit_exceeded`. Codex produces the scoped user-facing
message itself. The HTTP mapping is in
[0.174.0 codex-api/error.rs](https://github.com/openai/codex/blob/rust-v0.174.0/codex-rs/codex-api/src/error.rs),
and the native messages are in
[protocol/error.rs](https://github.com/openai/codex/blob/rust-v0.174.0/codex-rs/protocol/src/error.rs).
[Upstream #62329](https://github.com/openai/codex/pull/62329) introduced the scope codes.

## Results

The results below hold for API key, project, and organization scopes.

| Mode | Before | After |
| --- | --- | --- |
| `hcn run codex` | `failure.class=task`, `done.cause=failed`, exit 1, no limit event | `limit.code=usage-limit`, `failure.class=usage-limit`, `done.cause=limit`, exit 1 |
| `hcn session codex` | `failure.class=task`, `done.cause=crash`, `closed.cause=clean`, exit 0 | `limit.code=usage-limit`, `failure.class=usage-limit`, `done.cause=limit`, `closed.cause=limit`, exit 1 |

Every mode preserves the native terminal error. Exec's `error` and `turn.failed`
records carry only `message`, so the Codex descriptor matches the exact native
scope wording before shared matchers. App-server's `error` and failed
`turn/completed` notifications carry `codexErrorInfo` values
`apiKeySpendLimitExceeded`, `projectSpendLimitExceeded`, and
`organizationSpendLimitExceeded`. The content reader uses those codes without
requiring message text. No supervision was added.

`before/` and `after/` contain unchanged stdout and stderr captures for native
exec, native app-server, hcn run, and hcn session. `results.json` records process
exit statuses and projects hcn's limit, failure, done, and closed events.
`requests.json` records only request methods, paths, and synthetic scopes.
Each capture pass received exactly 12 loopback `POST /v1/responses` requests,
one per invocation, despite the retry header.

The two new fixtures in `test/fixtures/harnesses/` select complete native error
records in source order, without editing their contents. They omit successful
setup notifications and are copies from the `before/` captures. Existing
fixtures are unchanged.

## Validation

The initial full gate passed the Vitest lane. Its Bun lane found one fixture
inventory failure because the new captures were added while that lane ran.
Registering them in the replay inventory resolved it. There was no unrelated
baseline failure. The new targeted test first failed 16 of 17 cases; after the
fix, the expanded targeted selection passed 132 cases, including the Claude
spend-limit regression, reset-time preservation, and fixture replays.

The decoder now emits a public `limit` observation alongside the failure for
structured limits. This also applies to existing Claude structured limit
records. The detailed failure arrives first so reset metadata survives failure reduction.
Decoded limits also mark the turn as limited. The final targeted selection passes
the older Codex usage-wall tests unchanged.

The first post-change full gate found three regressions: the initial text path
also classified older Codex usage walls a second time, and a Claude decoder test
expected only the failure event. The text path now uses only the spend matcher.
The Claude expectation explicitly includes the additive limit event. A new
end-to-end reset-time test then exposed that decoded limits must also mark the
turn as limited; that state is now recorded at decoding. One incomplete full
run was stopped before the ordering fix. All attempts remain in this record.

Final `pnpm check` passed: 4,235 tests in each of Vitest and Bun, plus
setup, task-state, lint, typecheck, build, skill claims, and package checks.
The packaged skill was audited; its two limit references were updated, and
its entrypoint and check scripts need no flag, default, or harness changes.
