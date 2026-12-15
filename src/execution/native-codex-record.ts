import { closeSync, opendirSync, readSync } from "node:fs";
import { join } from "node:path";
import type { ClosedThreadRecord } from "../interpretation/closed-session.js";
import { asRecord } from "../interpretation/shape.js";
import { storePath } from "../interpretation/store.js";
import { codexCli } from "../knowledge/codex.js";
import { openRegularFile } from "./regular-file.js";

export function codexRecordsRoot(runtime: {
  readonly codexHome: string | undefined;
  readonly cwd: string;
  readonly home: string;
  readonly sessionId: string;
}): string {
  return runtime.codexHome ? join(runtime.codexHome, "sessions") : storePath(codexCli, runtime);
}

/** Bounded exact-ID lookup shared by passive reads and native terminal preflight. */
export function codexRecordPath(root: string, sessionId: string): string | undefined {
  const matches: string[] = [];
  let remaining = 16_384;
  const visit = (directory: string, depth: number): void => {
    const entries = opendirSync(directory);
    try {
      for (let entry = entries.readSync(); entry !== null; entry = entries.readSync()) {
        if (--remaining < 0) throw new Error("Session scan bound exceeded");
        const path = join(directory, entry.name);
        if (depth < 3 && entry.isDirectory() && /^\d{2,4}$/.test(entry.name))
          visit(path, depth + 1);
        if (
          depth === 3 &&
          entry.name.startsWith("rollout-") &&
          entry.name.endsWith(`-${sessionId}.jsonl`)
        ) {
          matches.push(path);
          if (matches.length === 2) throw new Error("Ambiguous native session");
        }
      }
    } finally {
      entries.closeSync();
    }
  };
  visit(root, 0);
  return matches.length === 1 ? matches[0] : undefined;
}

/** The working directory a stored Codex thread started in: the first record of
 * its rollout, read through a regular file and bounded to 1 MiB, when that
 * record is the `session_meta` for exactly this id. Undefined when the thread
 * is not found or its start cannot be read; throws on a scan that overruns its
 * bound or an unreadable store. Shared by the native terminal preflight and the
 * closed resume. */
export function codexThreadCwd(root: string, sessionId: string): string | undefined {
  const path = codexRecordPath(root, sessionId);
  if (!path) return undefined;
  const file = openRegularFile(path);
  if (!file) return undefined;
  try {
    const bytes = Buffer.alloc(1024 * 1024);
    const count = readSync(file.fd, bytes, 0, bytes.length, 0);
    const end = bytes.subarray(0, count).indexOf(10);
    if (end < 0) return undefined;
    const record = asRecord(
      JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(bytes.subarray(0, end))),
    );
    const meta = asRecord(record?.payload);
    return record?.type === "session_meta" && meta?.id === sessionId && typeof meta.cwd === "string"
      ? meta.cwd
      : undefined;
  } finally {
    closeSync(file.fd);
  }
}

/** A stored Codex rollout, read whole through a regular file: every
 * outcome of a closed thread's record except an I/O failure, which throws. */
export type CodexRollout = Exclude<ClosedThreadRecord, { readonly kind: "unreadable" }>;

/** Reads the rollout for exactly this id under `root`, up to `maxBytes`.
 * Throws on a scan that overruns its bound, a link in place of the rollout
 * (opened without following links) or an unreadable file. */
export function readCodexRollout(root: string, sessionId: string, maxBytes: number): CodexRollout {
  const path = codexRecordPath(root, sessionId);
  if (!path) return { kind: "missing" };
  const file = openRegularFile(path);
  if (!file) return { kind: "missing" };
  try {
    if (file.stat.size > BigInt(maxBytes)) return { kind: "too-large", maxBytes };
    const bytes = Buffer.alloc(Number(file.stat.size));
    let count = 0;
    while (count < bytes.length) {
      const read = readSync(file.fd, bytes, count, bytes.length - count, count);
      // A file that shrank while being read would pass as its prefix.
      if (read === 0) throw new Error("rollout ended before its recorded size");
      count += read;
    }
    return { kind: "read", text: new TextDecoder("utf8", { fatal: true }).decode(bytes) };
  } finally {
    closeSync(file.fd);
  }
}
