# Codex session text deltas (issue #591)

## What changed

`hcn session codex` now forwards `item/agentMessage/delta` notifications as
`token` events. The completed `agentMessage` item still arrives as one
`message` event with the whole text. The descriptor's `headless-session`
streaming is `token`. `hcn run codex` (exec `--json`) has no deltas and stays
`message`.

## Live check

codex-cli 0.177.3, model gpt-6.2-sol, closed session (`--closed`) with a
dedicated `CODEX_HOME` and its own `HCN_STATE_DIR`, 2026-12-15. The prompts
were synthetic counting requests. The probe, `live-turns.py`, keeps only
these things:

- event kinds in order, with runs of tokens collapsed;
- timings relative to each send;
- text lengths;
- whether the streamed tokens equal the final message (a boolean);
- the integer usage counts.

No reply text was stored.

Session 1 had three turns and session 2 one fresh turn. The raw shapes are
in `live-session-1.json` and `live-session-2.json`.

| Turn | Tokens | First / last token | Message | Streamed text equals message | Cumulative output | Turn output |
|---|---|---|---|---|---|---|
| 1.1 | 79 | 4333 / 5803 ms | 6171 ms, once | yes | 83 | 83 |
| 1.2 | 39 | 2356 / 3028 ms | 3073 ms, once | yes | 126 | 43 |
| 1.3 | 1 | 2244 ms | 2294 ms, once | yes | 131 | 5 |
| 2.1 (fresh session) | 19 | 3406 / 3677 ms | 3716 ms, once | yes | 23 | 23 |

Every turn's events arrived in this order: `token`..., `message`, `usage`
(scope `session`), `done`.

Usage is the thread's cumulative `tokenUsage.total`, as `docs/reference.md`
already states for Codex app-server. A caller that wants a turn's figure
takes the difference from the previous snapshot of the same session. A fresh
session starts again from zero.

The closed restrictions are unchanged:

- The provenance lines show the closed catalog and home.
- The closed home and work directories held 0 entries after each session.
- The closed-session tests pass unchanged.

## Correction to an earlier note

`test/fixtures/codex-0.159.2/session/README.md` says the delta notification
"never fired against ollama on 0.159.2". The capture beside it holds 20
`item/agentMessage/delta` lines, so that note is wrong. The fixture itself is
evidence and stays as captured. `test/interpretation/content-codex-deltas.test.ts`
replays it and checks that each message's tokens join to its text.
