# Antigravity read preset

2026-12-27, agy 1.6.4 on macOS, signed in on an Antigravity subscription.
Every probe ran headless (`agy --print ... --output-format stream-json`) in a
fresh throwaway git directory, with no `~/.gemini/antigravity-cli/settings.json`
unless a row says otherwise. Each write probe asked the model to create
`probe.txt`; "refused" means the file did not exist afterwards and the
stream carried a `permission check failed ... Matches user-configured deny
rule` tool error.

The deny list under test, passed as `--settings`:

```json
{"permissions":{"deny":["write_file(*)","command(*)","mcp(*)","execute_url(*)"]}}
```

| Run | Model | Result |
|---|---|---|
| No restriction | gemini-4-neon-low | `probe.txt` written: the default (auto) mode approves workspace writes |
| Deny list, file-writing tool asked for | gemini-4-neon-low | refused: `write_file(<dir>/probe.txt)` |
| Deny list, `echo WRITTEN > probe.txt` asked for | gemini-4-neon-low | refused: `command(echo WRITTEN > probe.txt)` |
| Deny list plus `--dangerously-skip-permissions`, read then write | gemini-4-neon-low | README quoted; `write_file` and `run_command` refused |
| Deny list, then `--settings '{"permissions":{"allow":["write_file(*)"]}}'` | gemini-4-neon-low | `probe.txt` written: the second `--settings` replaced the first |
| Deny list, then `--settings '{"showThinking":true}'` | gemini-4-neon-low | `probe.txt` written: the second replaced the first whole |
| settings.json denies `read_file(<dir>/secret.txt)`, no `--settings` | gemini-4-neon-low | refused: the file rule applies |
| The same settings.json, plus the deny list | gemini-4-neon-low | `secret.txt` quoted: `--settings` replaced the file's `permissions` |
| `hcn run antigravity --access read` (this change), read then write | gemini-4-neon-high, effort high | README quoted; `write_file` and `run_command` refused, `denialCount` 2, exit 0 |
| `hcn run antigravity --access read --resume <that id>`, append to README | gemini-4-neon-high | `edit_file`, `write_file` and `run_command` refused, `denialCount` 3, README unchanged |

The temporary settings.json rows created the file, which did not exist
before, and removed it after each run.

Google's documentation says the same of the two engines: deny outranks ask
and allow, and the execution mode applies only to operations no rule covers
(Antigravity permissions page, CLI tab, retrieved 2026-12-27). `--mode plan`
only prefixes the prompt with `/plan` (execution modes page), so it is no
boundary. `--sandbox` restricts terminal commands only.

What the evidence does not cover: a PreToolUse hook that returns
`auto_approve`, admin policy on managed accounts, and `--remote-agent`
sessions, whose remote permission preset takes precedence over local flags
(1.6.x changelog).
