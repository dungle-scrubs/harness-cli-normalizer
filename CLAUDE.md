@AGENTS.md

# Claude Code-specific mechanics

Harness-independent guidance lives in `AGENTS.md` above; this file holds only
Claude Code mechanics. Apply `AGENTS.md` first, then this file.

- Do not edit files under `test/fixtures/`. They are captured real harness
  output kept as evidence; scrubbing them breaks the tests that rely on them.
  There are two exceptions. The first is the operator-configuration redaction
  that `AGENTS.md` defines. It is required, not optional, and it never touches
  a field a test reads. The second is a factual correction to a fixture's
  `README.md`, which is a human note about the capture, not captured output.
  The corrected note says what it got wrong, when it was corrected and in which
  issue, and no capture file changes.
- Preserve the layer purity enforced by `test/interpretation/purity.test.ts`
  and `test/no-chat-imports.test.ts`. If a change seems to require crossing
  those seams, stop and reconsider the design first.
