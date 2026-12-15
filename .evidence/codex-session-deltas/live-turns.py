"""Drive one `hcn session ... --json` through several synthetic turns and keep
only the shape of what came back: event kinds in order (runs of tokens
collapsed), timings relative to each send, text lengths, whether the streamed
tokens equal the final message (a boolean, computed here), and the integer
usage counts. No reply text is printed or stored.

argv: the hcn command line. Env: LIVE_CWD, LIVE_PROMPTS (JSON list)."""
import collections, json, os, subprocess as sp, sys, time

argv = sys.argv[1:]
prompts = json.loads(os.environ["LIVE_PROMPTS"])
p = sp.Popen(argv, stdin=sp.PIPE, stdout=sp.PIPE, stderr=sp.PIPE, text=True, cwd=os.environ["LIVE_CWD"])


def send(i):
    p.stdin.write(json.dumps({"op": "send", "id": f"in-{i + 1}", "text": prompts[i]}) + "\n")
    p.stdin.flush()
    return time.monotonic()


turns = []
session = None
current = None
sent_at = send(0)
deadline = time.monotonic() + 300


def new_turn():
    return {"sequence": [], "tokens": 0, "tokenChars": 0, "firstTokenMs": None, "lastTokenMs": None,
            "messages": [], "usage": [], "failures": [], "done": None, "_streamed": ""}


current = new_turn()
for line in p.stdout:
    if time.monotonic() > deadline:
        break
    try:
        e = json.loads(line)
    except Exception:
        continue
    k = e.get("kind")
    ms = round((time.monotonic() - sent_at) * 1000)
    if k == "session":
        session = {x: e.get(x) for x in ("origin", "questions")}
        continue
    seq = current["sequence"]
    if k == "token":
        current["tokens"] += 1
        current["tokenChars"] += len(e.get("text", ""))
        current["_streamed"] += e.get("text", "")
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
        turns.append(current)
        if len(turns) < len(prompts):
            current = new_turn()
            sent_at = send(len(turns))
        else:
            p.stdin.write(json.dumps({"op": "close"}) + "\n")
            p.stdin.flush()
rc = p.wait(timeout=60)
err = p.stderr.read().splitlines()
print(json.dumps({"exit": rc, "session": session, "turns": turns,
                  "stderr": [l for l in err if l.startswith(("provenance:", "divergence"))]}, indent=1))
