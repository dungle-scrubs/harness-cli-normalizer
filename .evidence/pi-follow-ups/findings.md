# Pi follow-ups, issue #524

Probed Pi 1.8.0 on 2026-12-04. Chat inference used the hosted
`openai-codex/gpt-6-luna` model with thinking off. No local inference ran.
The committed NDJSON excerpts contain whole native records in capture order;
no fields were edited. The OSC file contains the two whole native OSC 7577
reports from the successful terminal probe. Its MACs use the probe's invented
`hcn-pi-524-probe` protocol token, not an operator token.

## Config directory

Pi's [CLI documentation](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/cli.md)
and [argument reader](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/cli/agent-dir-arg.ts)
confirm that `--agent-dir <dir>` overrides `PI_CODING_AGENT_DIR`.
The last occurrence wins, relative paths resolve from the spawn cwd, and
arguments after the native `--` separator are messages.

Before the fix, `pnpm exec vitest run test/cli/pi-agent-dir.test.ts` failed:
the built CLI refused an existing session while checking the inherited
`wrong-profile/sessions/<cwd-slug>` instead of the requested `custom profile`.
After the fix, that test checks the native spawn and the resume-last diagnostic.
`test/cli/resume-last-guard.test.ts` checks directory precedence and the separator.

This fixes the run guard and resume-last diagnostics for native passthrough,
for example `hcn run pi --resume <id> --prompt continue -- --agent-dir <dir>`.
Transcript commands still select the profile through `PI_CODING_AGENT_DIR`.
The native `sessionDir` setting and `--session-dir` passthrough remain outside
this lookup change.

## Dialog labels: blocked upstream

A task-owned extension registered a `session_start` handler that called:

```js
await ctx.ui.select("Permission probe", ["Allow", "Block"], {blockedKind:"permission", timeout:1000});
await ctx.ui.input("Login probe", "value", {blockedKind:"login", timeout:1000});
await ctx.ui.select("Question probe", ["A", "B"], {blockedKind:"question", timeout:1000});
```

It ran with an empty task-owned `--agent-dir`, `--mode rpc --no-session`,
`--provider openai-codex --model gpt-6-luna`, all resource discovery disabled,
`--no-mcp`, and the explicit extension path. No inference was needed.
All three requests in `dialogs.ndjson` omit `blockedKind`.
Pi's [RPC implementation](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/modes/rpc/rpc-mode.ts)
also constructs select and input requests without that field.

hcn already preserves the complete native record in `approval-request.input`.
There is no native label to forward on 1.8.0. Guessing one from titles would
invent policy. No dialog decoder or forwarding roster changed.

## Program resume: keep native behavior

A hosted print-mode turn returned `HCN_PI_524_HOSTED_PROBE`, recorded in
`hosted-message.ndjson`, and saved a task-owned session. A PTY then ran Pi
with that session, an empty task-owned `--agent-dir`, the same `--session-dir`,
`--no-approve --no-extensions --no-skills --no-context-files
--no-prompt-templates --no-themes --no-mcp --no-tools`, and the invented
`OSC7577_TOKEN=hcn-pi-524-probe`. No model request ran in the PTY.

Pi emitted an OSC 7577 command containing the session ID, agent directory,
session directory and restriction flags. Ctrl+D made Pi clear it and exit 0.
`program-resume.osc` preserves both reports. Decode each comma-separated
`argv=` value with base64 to read the command.

The first terminal attempt used macOS `script` with pipe stdin and failed
`tcgetattr/ioctl: Operation not supported on socket`. A PTY attempt then waited
at project trust and was terminated without a resume report. The successful
probe used `--no-approve`, so Pi ignored project resources without a trust prompt.

Decision: decline an hcn resume registrar. Pi already registers its command,
and terminal restart policy belongs to the terminal/caller across processes.
The [native protocol documentation](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/terminal-setup.md#program-resume)
assigns trust and relaunch to the terminal. No supervising behavior was added.

## Codemode images: authenticated generation blocked

The first hosted probe disabled all extensions, so codemode was unavailable.
The corrected run explicitly loaded `-e builtin:codemode` alongside
`--no-extensions --tools codemode`. It used the hosted chat model above,
`--mode json -p`, task-owned session storage, all other resource discovery
disabled, and `--no-mcp`.

The model ran this script through native codemode:

```js
const available = (await models.getAvailableOfType("image"))
  .filter(m => m.provider === "radius" || m.provider === "openrouter");
text(available.map(m => ({provider:m.provider,id:m.id})));
if (available.length === 0) return "NO_ELIGIBLE_HOSTED_IMAGE_MODEL";
const result = await models.generateImages(available[0], {
  input:[{type:"text",text:"A plain blue square on a white background."}]
});
text({stopReason:result.stopReason,errorMessage:result.errorMessage});
for (const block of result.output ?? []) {
  if (block.type === "image") image(block);
  else text(block.text);
}
```

`image-tool-result.ndjson` records an empty eligible catalog and
`NO_ELIGIBLE_HOSTED_IMAGE_MODEL`. No generation request ran.
A separate inventory-only codemode call listed every available image model,
without the provider filter. `image-catalog.ndjson` records `[]` as well.
Authenticated image generation remains unverified because no image model was
available to the native runtime. The probes did not inspect credentials or
add accounts.

Recommendation: keep image generation inside Pi's native codemode tool.
An hcn image-generation API would duplicate a native tool capability; hcn's
existing tool-result payload forwarding is the relevant contract. Revisit an
image normalization change only with a captured native result and a concrete
consumer requirement. The ticket remains open for this qualification and the
upstream RPC label blocker.
