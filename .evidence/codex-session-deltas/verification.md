# Codex session text deltas (issue #591)

## What changed

`hcn session codex` now forwards `item/agentMessage/delta` notifications as
`token` events. The completed `agentMessage` item still arrives as one
`message` event with the whole text. The descriptor's `headless-session`
streaming is `token`. `hcn run codex` (exec `--json`) has no deltas and stays
`message`.

The terminal renderer, which prints events without `--json`, now reconciles
each message with what streamed before it. It prints what of the message has
not appeared yet, so a message that did not stream still prints after one
that did. `test/cli/render-stream.test.ts` covers this.

## Live check

codex-cli 0.177.3, model gpt-6.2-sol, closed session (`--closed`) with a
dedicated `CODEX_HOME` and its own `HCN_STATE_DIR` per session,
2026-12-15. The prompts were synthetic counting requests.

`hcn` ran `codex` through `codex-shim.py`, a pass-through that copies
Codex's stdout unchanged and logs, for `codex app-server` only, the integer
fields of each native `thread/tokenUsage/updated` (`total` and `last`),
the number of `item/agentMessage/delta` notifications and the order of
completions. It logs no text. Its records are `live-session-N.native.ndjson`.

The probe, `live-turns.py`, drives the turns and keeps only these things:

- event kinds in order, with runs of tokens collapsed;
- timings relative to each send;
- text lengths;
- whether the streamed tokens equal the final message (a boolean);
- the integer usage counts, with the shim's native records for the same turn;
- the entry counts of the closed home and work directories after hcn exits.

It exits 1 when hcn does not exit 0, the deadline passes, or fewer turns
finish than were sent. No reply text was stored. Session 1 had three turns
and session 2 one fresh turn; the shapes are in `live-session-1.json` and
`live-session-2.json`.

| Turn | Native deltas | hcn tokens | First / last token | Message | Streamed equals message | hcn total (in / out) | Native `total` (in / out) | Native `last` (in / out) |
|---|---|---|---|---|---|---|---|---|
| 1.1 | 79 | 79 | 3996 / 5503 ms | 5570 ms, once | yes | 131 (48 / 83) | 131 (48 / 83) | 131 (48 / 83) |
| 1.2 | 39 | 39 | 2359 / 3037 ms | 3074 ms, once | yes | 324 (198 / 126) | 324 (198 / 126) | 193 (150 / 43) |
| 1.3 | 1 | 1 | 1973 ms | 2082 ms, once | yes | 535 (404 / 131) | 535 (404 / 131) | 211 (206 / 5) |
| 2.1 (fresh session) | 19 | 19 | 3279 / 3564 ms | 3603 ms, once | yes | 71 (48 / 23) | 71 (48 / 23) | 71 (48 / 23) |

What this shows:

- Every native delta reached the caller as one token, and the tokens of each
  turn join to exactly the text of its one message.
- Every turn's events arrived in this order: `token`..., `message`,
  `usage` (scope `session`), `done`. Natively, too, the completed
  agentMessage comes before `thread/tokenUsage/updated`.
- hcn's usage equals Codex's native `tokenUsage.total` on every turn: the
  thread's cumulative count, as `docs/reference.md` already states for
  Codex app-server. The difference between two snapshots of one session
  equals Codex's own `last` (output 83, 43, 5). A fresh session starts again
  from zero.

The closed restrictions are unchanged:

- The provenance lines show the closed catalog and home.
- The closed home and work directories held 0 entries after each session
  (`closedAfterExit` in each JSON).
- The closed-session tests pass unchanged.

## Correction to an earlier note

`test/fixtures/codex-0.159.2/session/README.md` says the delta notification
"never fired against ollama on 0.159.2". The capture beside it holds 20
`item/agentMessage/delta` lines, so that note is wrong. The fixture itself is
evidence and stays as captured. `test/interpretation/content-codex-deltas.test.ts`
replays it and checks that each message's tokens join to its text.
