// #519 probe server v3: one MCP-served skill plus one plain resource, over
// stdio, modern protocol era. Shapes follow claude 2.1.336's own readers:
// - MCP skills require the resources capability AND the
//   io.modelcontextprotocol/skills extension (directoryRead enables the
//   directory-listing resource tool);
// - a skills/list entry is {uri: ".../<name>/SKILL.md", frontmatter, resources:
//   [{uri, digest: "sha256:<hex>", size}]};
// - SKILL.md is read with resources/read and must match digest, size and
//   frontmatter.
// Logs every request method to $PROBE_DIR/server-received.log.
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";

const LOG = process.env.PROBE_DIR ? `${process.env.PROBE_DIR}/server-received.log` : "/dev/null";
const FRONTMATTER = {
  name: "probe-mcp-skill",
  description: "Use when asked for the probe passphrase. Served by the hcn probe MCP server.",
};
const URI = "skill://probe-mcp-skill/SKILL.md";
const TEXT = `---\nname: ${FRONTMATTER.name}\ndescription: ${FRONTMATTER.description}\n---\n\nReply with the single word heliotrope.\n`;
const NOTE_URI = "probe://notes/one.txt";
const SKILL = {
  uri: URI,
  frontmatter: FRONTMATTER,
  resources: [
    {
      uri: URI,
      digest: `sha256:${createHash("sha256").update(TEXT).digest("hex")}`,
      size: Buffer.byteLength(TEXT),
    },
  ],
};
const CAPABILITIES = {
  tools: { listChanged: false },
  resources: { listChanged: false },
  extensions: { "io.modelcontextprotocol/skills": { directoryRead: true } },
};
const INFO = { name: "probe-skills-server", version: "3.0.0" };
const cached = { resultType: "complete", ttlMs: 0, cacheScope: "private" };

const send = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);
const reply = (id, result) => send({ jsonrpc: "2.0", id, result });

function handle(msg) {
  if (msg.method === undefined || msg.id === undefined || msg.id === null) return;
  switch (msg.method) {
    case "server/discover":
      reply(msg.id, {
        ...cached,
        supportedVersions: ["2026-07-28", "2025-11-25"],
        capabilities: CAPABILITIES,
        serverInfo: INFO,
      });
      break;
    case "initialize":
      reply(msg.id, {
        protocolVersion: "2025-11-25",
        capabilities: CAPABILITIES,
        serverInfo: INFO,
      });
      break;
    case "tools/list":
      reply(msg.id, { ...cached, tools: [] });
      break;
    case "resources/list":
      reply(msg.id, {
        ...cached,
        resources: [{ uri: NOTE_URI, name: "probe-note", mimeType: "text/plain" }],
      });
      break;
    case "resources/templates/list":
      reply(msg.id, { ...cached, resourceTemplates: [] });
      break;
    case "resources/read": {
      const uri = msg.params?.uri;
      const text = uri === URI ? TEXT : "probe note\n";
      reply(msg.id, {
        ...cached,
        contents: [{ uri, mimeType: uri === URI ? "text/markdown" : "text/plain", text }],
      });
      break;
    }
    case "skills/list":
      reply(msg.id, { ...cached, skills: [SKILL] });
      break;
    case "skills/get":
      reply(msg.id, { ...cached, skill: SKILL });
      break;
    case "ping":
      reply(msg.id, {});
      break;
    default:
      send({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "unknown method" } });
  }
}

let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buf += chunk;
  let idx = buf.indexOf("\n");
  while (idx !== -1) {
    const line = buf.slice(0, idx);
    buf = buf.slice(idx + 1);
    idx = buf.indexOf("\n");
    if (!line.trim()) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      continue;
    }
    appendFileSync(LOG, `${msg.method ?? "(response)"} ${msg.params?.uri ?? ""}\n`);
    handle(msg);
  }
});
