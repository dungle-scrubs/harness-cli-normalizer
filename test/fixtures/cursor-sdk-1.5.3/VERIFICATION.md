# cursor-sdk-1.5.3 verification

Status: Qualified SDK anchor. Captured 2026-12-02 against the repository's
`@cursor/sdk` 1.5.3 dependency pin (package.json; installed with no
release-age exception), executing the native agent at
~/.local/share/cursor-agent/versions/2026.11.11-043ef28 through hcn's owned
worker (`hcn inspect cursor --runtime` selection at capture time; the same
native agent build as the 1.4.2 capture). The 1.4.2 and 1.0.38 fixture
directories are retained as prior SDK anchors; the native CLI grammar facts
in the descriptor remain anchored to agent 2026.10.01-e373342.

- `seven.snapshot.json`: all seven scenarios pass on the worker backend
  (single-turn, streaming fidelity, tool use, one-process session
  continuity, resume continuity, kill-and-resume, error propagation). A
  first run on 2026-12-02 failed resume-continuity only through model
  behavior (grok refused to store the codeword; the turn itself completed
  cleanly); its matrix and raw wire are retained in the evidence tree, and
  this snapshot is the passing rerun.
- `questions.snapshot.json`, `questions/01.ndjson`: the genuine
  staging/production decision produces a normalized question and ends
  awaiting input, observed on grok-4.7-high.
- `seven/`: the worker wire for each scenario, byte-identical except the
  operator-configuration redaction in the stderr files (registered hook
  event names, ruleCount and skillCount values, each replaced with an
  original-length marker).
- `models.json` / `models.full.snapshot.json`: `Cursor.models.list()`
  metadata capture (no agent, no turn). The account catalog holds the same
  50 models as 1.4.2 - no additions, no drops. The auth status is
  normalized to the bare login state; account identity fields were never
  captured in the fixture.
- `compaction-ladder.ndjson`, `compaction-later-recall.ndjson`,
  `compaction.provenance.json`: the native-compaction contract on the SDK
  path. A fifteen-turn synthetic file-read ladder drove input tokens to a
  ~1.01M peak once and ~730k three times; each peak dropped the context back
  to ~330k (automatic replacement installation), and a separate resumed
  worker process answered exactly LANTERN-1153. The ladder excerpt keeps
  every opened/receipt/turn-end record, all fifteen usage records and the
  final assistant message byte-identical in source order; bulk text deltas,
  tool-call records carrying the synthetic file contents, and the earlier
  SAVED messages are omitted. The raw 3.6 MB capture stays in the evidence
  tree.
- `shell-stream-project.ndjson`, `shell-stream-default.ndjson`,
  `followups.provenance.json` (issue #521, captured 2026-12-04): live shell
  output and the setting-source selection, as one contrast pair on the same
  shell-command turn. The wire carries the new `shell-tool-call-delta`
  records (four chunks: one stderr, three stdout) between the call's running
  and completed tool_call records; the project capture ran with
  `--setting-sources project` and its stderr holds no [hooks] registrations,
  while the default capture holds seven (the operator's global hook
  registrations, redacted). This verifies hook registration only. User skills
  still load. User-level rule exclusion is unverified because the rule-service
  log lines are identical in both captures. Operator configuration is the only
  redaction, as above.

## What this anchor does not establish

- The SDK run stream carries no compaction or summary record
  (compactionReporting stays null); the compaction evidence is the usage
  shape plus cross-process marker recall, the same method as the CLI-era
  anchor.
- No threshold override exists on the SDK surface; full-capacity behavior,
  replacement contents and lossless recall are not claimed.
- Vision and image surfaces remain unprobed and stay conservatively false.

The live probes use synthetic data only. Old versioned fixtures remain
intact.
