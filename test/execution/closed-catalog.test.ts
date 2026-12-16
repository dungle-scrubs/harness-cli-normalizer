/**
 * The closed launch's catalog source runs through the injected runner deps:
 * the closed cwd and env reach the spawn, the printed catalog comes back
 * whole, and a child that fails, overruns its size cap, or ignores SIGTERM
 * past its time bound ends in a typed failure under the shared SIGTERM then
 * SIGKILL policy instead of holding the launch.
 */
import { describe, expect, test } from "vitest";
import { captureClosedCatalog } from "../../src/execution/closed-catalog.js";
import { KILL_GRACE_MS } from "../../src/execution/supervisor.js";
import { codexCli } from "../../src/knowledge/codex.js";
import { FakeClock, FakeProcess, fakeSignal, fakeSpawner } from "./fakes.js";

const SOURCE = ["debug", "models", "--bundled"];
const SECRET_LINE = "token=abcdef0123456789";
const OPTS = { cwd: "/state/work", env: { HOME: "/state/home", CODEX_HOME: "/d" } };

const setup = (signalOptions: { autoExit?: boolean } = {}) => {
  const proc = new FakeProcess();
  const spawner = fakeSpawner([proc]);
  const signal = fakeSignal(signalOptions);
  const clock = new FakeClock();
  return {
    proc,
    clock,
    signal,
    calls: spawner.calls,
    deps: { spawn: spawner.spawn, signal: signal.signal, clock },
  };
};

/** Let the capture's drain loops take what the fake emitted so far. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("captureClosedCatalog", () => {
  test("returns what the source printed, spawned in the closed cwd and env", async () => {
    const { proc, calls, deps } = setup();
    proc.emitChunk('{"models":');
    proc.emitChunk('[{"slug":"a"}]}');
    proc.exit(0);
    const captured = await captureClosedCatalog(codexCli, SOURCE, OPTS, deps);
    expect(captured).toEqual({ ok: true, printed: '{"models":[{"slug":"a"}]}' });
    expect(calls[0]?.argv).toEqual(["codex", "debug", "models", "--bundled"]);
    expect(calls[0]?.opts).toMatchObject({ cwd: "/state/work", stdin: "close", env: OPTS.env });
  });

  test("a nonzero exit fails with the exit code and the stderr head", async () => {
    const { proc, deps } = setup();
    proc.emitStderr("no catalog here");
    proc.exit(3);
    const captured = await captureClosedCatalog(codexCli, SOURCE, OPTS, deps);
    expect(captured).toMatchObject({ ok: false, reason: "exit" });
    expect(captured.ok ? "" : captured.detail).toContain("exited 3: no catalog here");
  });

  test("a binary that never starts fails as spawn-failed", async () => {
    const { proc, deps } = setup();
    proc.failToStart("ENOENT");
    const captured = await captureClosedCatalog(codexCli, SOURCE, OPTS, deps);
    expect(captured).toMatchObject({ ok: false, reason: "spawn-failed" });
    expect(captured.ok ? "" : captured.detail).toContain("did not run: ENOENT");
  });

  test("output past the size cap stops the child and fails as too-large", async () => {
    const { proc, signal, deps } = setup();
    const pending = captureClosedCatalog(codexCli, SOURCE, { ...OPTS, maxBytes: 8 }, deps);
    proc.emitChunk("0123456789");
    await settle();
    const captured = await pending;
    expect(captured).toMatchObject({ ok: false, reason: "too-large" });
    expect(signal.sent.map((s) => s.sig)).toEqual(["SIGTERM"]);
  });

  test("output exactly at the size cap is accepted (issue #589)", async () => {
    const { proc, signal, deps } = setup();
    const pending = captureClosedCatalog(codexCli, SOURCE, { ...OPTS, maxBytes: 8 }, deps);
    proc.emitChunk("01234567");
    proc.exit(0);
    const captured = await pending;
    expect(captured).toEqual({ ok: true, printed: "01234567" });
    expect(signal.sent).toEqual([]);
  });

  test("one byte past the size cap stops the child and fails as too-large (issue #589)", async () => {
    const { proc, signal, deps } = setup();
    const pending = captureClosedCatalog(codexCli, SOURCE, { ...OPTS, maxBytes: 8 }, deps);
    proc.emitChunk("012345678");
    await settle();
    const captured = await pending;
    expect(captured).toMatchObject({ ok: false, reason: "too-large" });
    expect(captured.ok ? "" : captured.detail).toContain("printed over 8 bytes");
    expect(signal.sent.map((s) => s.sig)).toEqual(["SIGTERM"]);
  });

  test("a child that ignores SIGTERM past the bound is killed, then fails as timeout", async () => {
    const { clock, signal, deps } = setup({ autoExit: false });
    const pending = captureClosedCatalog(codexCli, SOURCE, { ...OPTS, timeoutMs: 100 }, deps);
    clock.advance(100);
    expect(signal.sent.map((s) => s.sig)).toEqual(["SIGTERM"]);
    clock.advance(KILL_GRACE_MS);
    const captured = await pending;
    expect(signal.sent.map((s) => s.sig)).toEqual(["SIGTERM", "SIGKILL"]);
    expect(captured).toMatchObject({ ok: false, reason: "timeout" });
  });

  test("output that reaches the pipe after the exit is still captured", async () => {
    const { proc, deps } = setup();
    const pending = captureClosedCatalog(codexCli, SOURCE, OPTS, deps);
    proc.emitChunk('{"models":');
    proc.exitWithoutClosing(0);
    await settle();
    proc.emitChunk("[]}");
    proc.stdout.close();
    proc.stderr.close();
    expect(await pending).toEqual({ ok: true, printed: '{"models":[]}' });
  });

  test("a failed stdout read stops the child and fails the capture, redacted", async () => {
    const { proc, signal, deps } = setup();
    const pending = captureClosedCatalog(codexCli, SOURCE, OPTS, deps);
    proc.emitChunk('{"models":');
    await settle();
    proc.failStdout(new Error(`EIO ${SECRET_LINE}`));
    const captured = await pending;
    expect(signal.sent.map((s) => s.sig)).toEqual(["SIGTERM"]);
    expect(captured).toMatchObject({ ok: false, reason: "read-failed" });
    const detail = captured.ok ? "" : captured.detail;
    expect(detail).toContain("EIO");
    expect(detail).toContain("[redacted]");
    expect(detail).not.toContain("abcdef0123456789");
  });

  test("pipes a grandchild holds open past the grace fail the capture", async () => {
    const { proc, clock, deps } = setup();
    const pending = captureClosedCatalog(codexCli, SOURCE, OPTS, deps);
    proc.emitChunk('{"models":[]}');
    proc.exitWithoutClosing(0);
    await settle();
    clock.advance(KILL_GRACE_MS);
    const captured = await pending;
    expect(captured).toMatchObject({ ok: false, reason: "read-failed" });
    expect(proc.outputDisposalCount).toBe(1);
  });

  test("a secret-shaped stderr line is redacted in the exit detail", async () => {
    const { proc, deps } = setup();
    proc.emitStderr(`bad ${SECRET_LINE}`);
    proc.exit(1);
    const captured = await captureClosedCatalog(codexCli, SOURCE, OPTS, deps);
    const detail = captured.ok ? "" : captured.detail;
    expect(detail).toContain("[redacted]");
    expect(detail).not.toContain("abcdef0123456789");
  });

  test("a secret-shaped token split across stderr chunks is redacted whole (issue #586)", async () => {
    const { proc, deps } = setup();
    // About 190 characters, then a token straddling the point where the
    // old 200-character collection stopped: its retained first half is
    // too short for SECRETISH to match, so the fragment rode the detail.
    const token = "sk-fixtureredactiontoken";
    proc.stderr.push("x".repeat(190));
    proc.stderr.push(token.slice(0, 10));
    proc.stderr.push(token.slice(10));
    proc.exit(1);
    const captured = await captureClosedCatalog(codexCli, SOURCE, OPTS, deps);
    const detail = captured.ok ? "" : captured.detail;
    expect(detail).toContain("exited 1");
    expect(detail).toContain("[redacted]");
    expect(detail).not.toContain(token);
    expect(detail).not.toContain(token.slice(0, 10));
    expect(detail).not.toContain(token.slice(10));
  });

  test("the same token in one stderr chunk is redacted whole", async () => {
    const { proc, deps } = setup();
    const token = "sk-fixtureredactiontoken";
    proc.stderr.push("x".repeat(190));
    proc.stderr.push(token);
    proc.exit(1);
    const captured = await captureClosedCatalog(codexCli, SOURCE, OPTS, deps);
    const detail = captured.ok ? "" : captured.detail;
    expect(detail).toContain("[redacted]");
    expect(detail).not.toContain(token);
  });

  test("a prompt exit leaves no timer armed", async () => {
    const { proc, clock, deps } = setup();
    proc.exit(0);
    await captureClosedCatalog(codexCli, SOURCE, OPTS, deps);
    expect(clock.pendingTimerCount).toBe(0);
  });
});
