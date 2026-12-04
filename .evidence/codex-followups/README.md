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

## API spend limit remains open

No real API spend wall was produced. Exhausting paid allowance is unsafe,
and the existing ChatGPT login does not supply a disposable API project with
a known exhausted cap. A mock response would not satisfy the ticket's live
probe requirement, so no matcher was added.

[Upstream #62329](https://github.com/openai/codex/pull/62329) and the
[0.174.0 error implementation](https://github.com/openai/codex/blob/rust-v0.174.0/codex-rs/protocol/src/error.rs)
report `Your API key/project/organization has reached its spend limit.`
Each scope has its own native error code. Hcn's current matchers do not cover
that wording. Needed evidence: a real Codex invocation against an already
capped disposable API account, the native stdout/stderr and exit status, and
the resulting hcn failure/done events. No billing settings were changed.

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
