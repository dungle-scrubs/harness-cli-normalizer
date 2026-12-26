# Codex 0.174.0 follow-ups for #520

## Bare resume still changes saved effort

On 2026-12-04, Codex CLI 0.174.0 used its existing login on the Pro for two
successful native turns. No credential files or unrelated sessions were read.

The fresh turn explicitly selected `gpt-6.2-astra` and effort `high`. Its
`turn_context` recorded approval policy `on-request` and reviewer `user`.
The bare resume retained the model, policy, and reviewer but recorded effort
`xhigh`. Both turns announced the same session ID. The resumed reply recalled
`HERON-S1`, and both streams ended with `turn.completed` and process exit 0.

| Recorded setting | Fresh turn | Bare resume |
|---|---|---|
| Model | `gpt-6.2-astra` | `gpt-6.2-astra` |
| Effort | `high` | `xhigh` |
| Approval policy | `on-request` | `on-request` |
| Reviewer | `user` | `user` |

These observations support keeping hcn's existing model-settings restoration.
They do not establish provider restoration or all permission profiles. The
approval observation agrees with [upstream #63515](https://github.com/openai/codex/pull/63515):
exec inherits saved policy and reviewer unless explicitly overridden, warns
when a human reviewer is required, and rejects interactive approval requests.
Both probe processes printed the human-reviewer warning. No approval request
was triggered or answered in this probe.

The native commands, run in one disposable Git workspace, were:

```sh
codex exec --json --skip-git-repo-check --model gpt-6.2-astra \
  -c model_reasoning_effort=high \
  'Remember the codeword HERON-S1. Reply with exactly: OK-S1'
codex exec resume 01a23fc3-f0c0-7b00-8de0-4aa6d4ee1d67 \
  --json --skip-git-repo-check \
  'Reply with the codeword from the prior message only. Do not use tools.'
```

`fresh.ndjson` and `resume.ndjson` are the complete native stdout captures,
unchanged. `settings-before.json` and `settings-after.json` project selected
fields from this probe's own `turn_context` records. They are derived metadata,
not raw rollout captures. `read-own-session.mjs` obtains this exact session's
path through `thread/read`, checks the ID suffix, and reads only that file.
It neither lists nor searches native stores. The projection excludes all
conversation and operator instruction text.

```sh
node .evidence/codex-followups/read-own-session.mjs
```

That command re-reads the existing probe session and requires its native file
to remain on the capture machine. It starts no model turn. The JSON captures
preserve the observation if the native session is later removed.

## Bare resume keeps saved effort on 0.180.0

On 2026-12-26 (UTC), Codex CLI 0.180.0 on the Mini repeated the same two
turns in a disposable workspace, with marker `HERON-S1801`. The machine's
configured defaults were model `gpt-6.3-astra` and effort `medium`.

| Recorded setting | Fresh turn | Bare resume |
|---|---|---|
| Model | `gpt-6.2-astra` | `gpt-6.2-astra` |
| Effort | `high` | `high` |
| Approval policy | `on-request` | `on-request` |
| Reviewer | `auto_review` | `auto_review` |

The bare resume kept the saved model and effort instead of the configured
defaults, as the 0.178.0 release note says ("`codex exec resume` and
`codex exec fork` retain the saved model, provider, and reasoning effort unless
overridden"). The reviewer is `auto_review` because 0.180.0 defaults eligible
`workspace-write` sessions to automatic approval review. The resumed reply
recalled the marker, and both streams ended with `turn.completed` and exit 0.
`hcn inspect codex --native-settings` read the same session as model
`gpt-6.2-astra`, effort `high`.

Installs older than 0.178.0 can still change effort on a bare resume (the
0.174.0 row above), so hcn's model-settings restoration stays the way to get
the saved settings on every supported install. Provider restoration and
permission profiles were not checked.

`0.180.0/fresh.ndjson` and `0.180.0/resume.ndjson` are the complete native
stdout captures, unchanged. `0.180.0/settings.json` projects the same fields
from this probe's own `turn_context` records, with the sandbox policy reduced
to its type.

## API spend limit classification

The maintainer accepted a loopback stand-in as proof on 2026-12-04. Installed
Codex 0.174.0 was probed with a fresh temporary home and dummy key against
synthetic HTTP 429 responses for API key, project, and organization spend caps.
No request reached a real provider and no billing settings changed.

Before the fix, each scope produced a task failure. Afterward, both run and
session modes report failure class `usage-limit` and `done` cause `limit`, while preserving the native terminal error. Exec emits
only message text; app-server preserves the three `codexErrorInfo` codes.
See [the probe, captures, and results](spend-limit/README.md).

## 0.173.0 candidates

These dispositions come from the linked official upstream change descriptions
and hcn's current descriptor and option rendering. They are source review,
not live validation of hook blocking, OAuth, or shared MCP lifecycle behavior.
`codex features list` on the installed 0.174.0 reports both `hooks` and
`mcp_connection_sharing` as `stable true`.

- [Hook `onFailure: block`, #62831](https://github.com/openai/codex/pull/62831):
  Codex owns per-handler failure policy. Synchronous pre-tool failure can block
  execution; post-tool failure can withhold an already-produced result. Hcn
  has no normalized Codex hook-policy option. Leave configuration and enforcement
  with Codex; do not add a second hook supervisor.
- [Config-server OAuth discovery, #62824](https://github.com/openai/codex/pull/62824):
  Discovery is native when `config_server.oauth` is omitted; explicit settings
  take precedence. Hcn does not own managed-config OAuth. No adapter change is
  justified. A live OAuth test would require a dedicated config server and
  authorized authentication setup, so it was not attempted with personal settings.
- [Shared MCP connections, #62552](https://github.com/openai/codex/pull/62552):
  Native stable default, confirmed enabled by the feature listing. Codex owns
  discovery, legacy initialization, retries, and connection lifecycle. Adding
  cross-process MCP ownership to hcn would fail the repository's scope test.
  No hcn change is justified by this default.

## Additional 0.174.0 candidates, not implemented

These are follow-up possibilities only, as requested by the lead:

- [`--cloud` and `--env`, #65063](https://github.com/openai/codex/pull/65063):
  interactive Cloud launch and resume, with a saved environment selector.
  A normalized remote-execution option requires an Owner decision.
- [Reasoning summary defaults, #62904](https://github.com/openai/codex/pull/62904),
  and [picker, #62905](https://github.com/openai/codex/pull/62905): TUI summary
  preference, separate from hcn's reasoning-effort dimension. No new option built.
- [Gateway `/models` discovery, #63807](https://github.com/openai/codex/pull/63807):
  native discovery for eligible HTTPS custom gateways, with catalog fallback.
  No gateway authentication, discovery, or model inventory was added to hcn.
