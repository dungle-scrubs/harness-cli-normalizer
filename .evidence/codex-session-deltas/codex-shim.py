#!/usr/bin/env python3
"""Pass-through codex shim for the #591 usage check. Runs the real codex with
the same argv, stdin and stderr, copies its stdout through unchanged, and for
`codex app-server` appends to $SHIM_LOG one JSON line per native
notification of interest, holding numbers and counts only (no text):
- thread/tokenUsage/updated: the integer fields of tokenUsage.total and .last
- item/agentMessage/delta: a running count per turn
- item/completed (agentMessage) and turn/completed: their order, and the
  time from the turn's first delta to its last as the shim read them from
  Codex, before forwarding."""
import json, os, signal, subprocess, sys, time

REAL = os.environ["SHIM_REAL_CODEX"]
log_path = os.environ.get("SHIM_LOG")
args = sys.argv[1:]
p = subprocess.Popen([REAL, *args], stdout=subprocess.PIPE)
# A signal to the shim reaches the real codex too, so neither outlives hcn.
for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
    signal.signal(sig, lambda n, _f: (p.send_signal(n), sys.exit(128 + n)))
log = open(log_path, "a") if log_path and args[:1] == ["app-server"] else None
deltas = 0
first_delta = last_delta = None


def ints(d):
    return {k: v for k, v in (d or {}).items() if isinstance(v, int) and not isinstance(v, bool)}


for raw in iter(p.stdout.readline, b""):
    # The time the line came from Codex, taken before it is forwarded, so
    # forwarding never counts toward Codex's own timing.
    read_at = time.monotonic()
    try:
        sys.stdout.buffer.write(raw)
        sys.stdout.buffer.flush()
    except BrokenPipeError:
        # The reader is gone: stop the real codex rather than leave it running.
        p.terminate()
        try:
            p.wait(timeout=5)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()
        sys.exit(1)
    if log is None:
        continue
    try:
        m = json.loads(raw)
    except Exception:
        continue
    method = m.get("method") if isinstance(m, dict) else None
    params = m.get("params") or {} if isinstance(m, dict) else {}
    if method == "item/agentMessage/delta":
        deltas += 1
        last_delta = read_at
        if first_delta is None:
            first_delta = last_delta
    elif method == "thread/tokenUsage/updated":
        tu = params.get("tokenUsage") or {}
        log.write(json.dumps({"native": "tokenUsage", "deltasSoFar": deltas, "total": ints(tu.get("total")), "last": ints(tu.get("last"))}) + "\n")
    elif method == "item/completed" and (params.get("item") or {}).get("type") == "agentMessage":
        log.write(json.dumps({"native": "agentMessage.completed", "deltasSoFar": deltas}) + "\n")
    elif method == "turn/completed":
        spread = None if first_delta is None else round((last_delta - first_delta) * 1000)
        log.write(json.dumps({"native": "turn.completed", "deltas": deltas, "deltaSpreadMs": spread}) + "\n")
        deltas = 0
        first_delta = last_delta = None
    if log is not None:
        log.flush()
sys.exit(p.wait())
