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
that did. A message that the streamed text does not start is printed whole
on its own line, so no text is lost; a message already contained in what
streamed (two or three distinct messages streamed before their
completions, in each order the tests and the round-5 review tried, or a
retry streamed after a dropped draft) is not printed again, and streamed
text no message claimed is dropped from the buffer at the turn's end.
Matching is by content, because tokens carry no message identity, so
messages whose texts contain one another can still print twice; issue
#596 records those cases. `test/cli/render-stream.test.ts`
covers this. `test/execution/open-session-codex.test.ts` drives a session
over a fake app-server: the deltas become tokens with their exact text, in
order, then the message once, then usage.

## Live check

codex-cli 0.177.3, model gpt-6.2-sol, closed session (`--closed`) with a
dedicated `CODEX_HOME` and its own `HCN_STATE_DIR` per session,
2026-12-15. The prompts were synthetic counting requests.

`hcn` ran `codex` through `codex-shim.py`, a pass-through that copies
Codex's stdout unchanged and logs, for `codex app-server` only, the integer
fields of each native `thread/tokenUsage/updated` (`total` and `last`),
the number of `item/agentMessage/delta` notifications, the time from each
turn's first delta to its last as the shim read them from Codex, and the
order of completions. The shim forwards each line before it reads the
next, so a slow reader downstream can stretch that time, and lines that
wait in the pipe are read together, which shrinks it: it does not measure
how fast Codex wrote. It logs no
text. Its records are `live-session-N.native.ndjson`.

The probe, `live-turns.py`, drives the turns and keeps only these things:

- event kinds in order, with runs of tokens collapsed;
- timings relative to each send;
- text lengths;
- whether the streamed tokens equal the final message (a boolean);
- the integer usage counts, with the shim's native records for the same turn;
- the entry counts of the closed home and work directories after hcn exits.

It exits 1 when hcn does not exit 0, the deadline passes (the process's exit
included), or fewer turns finish than were sent. It replaces the state root
and the Codex home in hcn's provenance lines with `<state>` and
`<codex home>` before it writes anything. No reply text was stored. Session 1 had three turns
and session 2 one fresh turn; the shapes are in `live-session-1.json` and
`live-session-2.json`.

| Turn | Native deltas | hcn tokens | Delta spread, read from Codex / hcn | First / last token | Message | Streamed equals message | hcn total (in / out) | Native `total` (in / out) | Native `last` (in / out) |
|---|---|---|---|---|---|---|---|---|---|
| 1.1 | 79 | 79 | 1485 / 1485 ms | 3319 / 4804 ms | 4842 ms, once | yes | 131 (48 / 83) | 131 (48 / 83) | 131 (48 / 83) |
| 1.2 | 39 | 39 | 675 / 675 ms | 1906 / 2581 ms | 2638 ms, once | yes | 324 (198 / 126) | 324 (198 / 126) | 193 (150 / 43) |
| 1.3 | 1 | 1 | 0 / 0 ms | 1833 ms | 1886 ms, once | yes | 535 (404 / 131) | 535 (404 / 131) | 211 (206 / 5) |
| 2.1 (fresh session) | 19 | 19 | 293 / 292 ms | 3086 / 3378 ms | 3424 ms, once | yes | 71 (48 / 23) | 71 (48 / 23) | 71 (48 / 23) |

What this shows:

- Every native delta reached the caller as one token, and the tokens of each
  turn join to exactly the text of its one message.
- In these four turns the time from a turn's first token to its last, as
  the probe received them, equals the time between the first and last
  delta as the shim read them, within 1 ms. That agreement does not show
  whether tokens arrived in bursts inside those spans.
  An earlier run of the same prompts, without delta timing, received turn
  1.2's 39 tokens within 16 ms; that run cannot say where the burst formed.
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
