"""Drive one `hcn session ... --json` through several synthetic turns and keep
only the shape of what came back: event kinds in order (runs of tokens
collapsed), timings relative to each send, text lengths, whether the streamed
tokens equal the final message (a boolean, computed here), and the integer
usage counts. No reply text is printed or stored.

argv: the hcn command line.
Env:
- LIVE_CWD: the session's working directory.
- LIVE_PROMPTS: a JSON list of prompts, one per turn.
- LIVE_DEADLINE_S: seconds the whole session may take (default 300).
- HCN_STATE_DIR: hcn's state root; the closed home and work entry counts
  under it are recorded after the session exits.
- CODEX_HOME: the dedicated Codex home. It and HCN_STATE_DIR are replaced by
  placeholders in the recorded provenance lines.
- SHIM_LOG (optional): the codex shim's log. Its native tokenUsage records
  are attached to the turn they belong to.

Exit status 1 when hcn does not exit 0, the deadline passes (exit included),
or fewer turns completed than prompts were sent."""
import json, os, queue, subprocess as sp, sys, threading, time

argv = sys.argv[1:]
prompts = json.loads(os.environ["LIVE_PROMPTS"])
deadline = time.monotonic() + float(os.environ.get("LIVE_DEADLINE_S", "300"))
p = sp.Popen(argv, stdin=sp.PIPE, stdout=sp.PIPE, stderr=sp.PIPE, text=True, cwd=os.environ["LIVE_CWD"])

lines = queue.Queue()
err = []


def pump():
    for l in p.stdout:
        lines.put(l)
    lines.put(None)


threading.Thread(target=pump, daemon=True).start()
drain_err = threading.Thread(target=lambda: err.extend(p.stderr), daemon=True)
drain_err.start()


def send(i):
    p.stdin.write(json.dumps({"op": "send", "id": f"in-{i + 1}", "text": prompts[i]}) + "\n")
    p.stdin.flush()
    return time.monotonic()


def new_turn():
    return {"sequence": [], "tokenChars": 0, "firstTokenMs": None, "lastTokenMs": None,
            "messages": [], "usage": [], "failures": [], "done": None, "_streamed": ""}


turns, session, timed_out = [], None, False
current = new_turn()
sent_at = send(0)
while True:
    left = deadline - time.monotonic()
    if left <= 0:
        timed_out = True
        break
    try:
        line = lines.get(timeout=left)
    except queue.Empty:
        timed_out = True
        break
    if line is None:
        break
    try:
        e = json.loads(line)
    except ValueError:
        continue
    k = e.get("kind")
    ms = round((time.monotonic() - sent_at) * 1000)
    if k == "session":
        session = {x: e.get(x) for x in ("origin", "questions")}
        continue
    seq = current["sequence"]
    if k == "token":
        text = e.get("text", "")
        current["tokenChars"] += len(text)
        current["_streamed"] += text
        if current["firstTokenMs"] is None:
            current["firstTokenMs"] = ms
        current["lastTokenMs"] = ms
        if seq and seq[-1][0] == "token":
            seq[-1][1] += 1
        else:
            seq.append(["token", 1])
        continue
    seq.append([k, ms])
    if k == "message":
        current["messages"].append({"chars": len(e.get("text", "")), "ms": ms,
                                    "equalsStreamed": e.get("text", "") == current["_streamed"]})
        current["_streamed"] = ""
    if k == "usage":
        current["usage"].append({x: v for x, v in e.items() if isinstance(v, (int, bool)) or x == "scope"})
    if k == "failure":
        current["failures"].append({x: e.get(x) for x in ("class", "issue", "code")})
    if k == "done":
        current["done"] = e.get("cause")
        current.pop("_streamed")
        current["tokens"] = sum(n for kind, n in current["sequence"] if kind == "token")
        turns.append(current)
        if len(turns) < len(prompts):
            current = new_turn()
            sent_at = send(len(turns))
        else:
            p.stdin.write(json.dumps({"op": "close"}) + "\n")
            p.stdin.flush()

# The deadline covers the process's exit too: a child that closed stdout but
# lingers past it is killed and the run fails.
if not timed_out:
    try:
        p.wait(timeout=max(0.0, deadline - time.monotonic()))
    except sp.TimeoutExpired:
        timed_out = True
if timed_out:
    p.kill()
rc = p.wait()
drain_err.join(timeout=5)

# The shim's native records, split into turns at each turn.completed.
native = None
if os.environ.get("SHIM_LOG") and os.path.exists(os.environ["SHIM_LOG"]):
    native = [[]]
    with open(os.environ["SHIM_LOG"]) as f:
        for raw in f:
            r = json.loads(raw)
            native[-1].append(r)
            if r.get("native") == "turn.completed":
                native.append([])
    native = [t for t in native if t]
    for turn, records in zip(turns, native):
        turn["native"] = records


def entries(*parts):
    path = os.path.join(os.environ["HCN_STATE_DIR"], *parts)
    return len(os.listdir(path)) if os.path.isdir(path) else None


closed = {"homeEntries": entries("closed-session", "codex", "home"),
          "workEntries": entries("closed-session", "codex", "work")}
ok = rc == 0 and not timed_out and len(turns) == len(prompts)
codex = sp.run(["codex", "--version"], capture_output=True, text=True).stdout.strip()
model = argv[argv.index("--model") + 1] if "--model" in argv else None
# Machine paths in hcn's provenance lines are replaced here, before anything
# is written: the state root and the Codex home become placeholders.


def redact(line):
    line = line.rstrip("\n")
    for value, name in ((os.environ.get("HCN_STATE_DIR"), "<state>"), (os.environ.get("CODEX_HOME"), "<codex home>")):
        if value:
            line = line.replace(os.path.realpath(value), name).replace(value, name)
    return line


print(json.dumps({"codex": codex, "model": model, "exit": rc, "timedOut": timed_out, "turnsRequested": len(prompts), "session": session,
                  "closedAfterExit": closed, "turns": turns,
                  "stderr": [redact(l) for l in err if l.startswith(("provenance:", "divergence"))]},
                 indent=1))
sys.exit(0 if ok else 1)
