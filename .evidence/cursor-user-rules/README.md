# Cursor SDK 1.5.3: does a user-level rule file load? (#521)

Probe run 2026-12-04 through the built `hcn run cursor` on `@cursor/sdk`
1.5.3, with the maintainer's permission to add one temporary file:

```bash
pnpm build && bash .evidence/cursor-user-rules/probe.sh <results-dir>
```

The script creates one uniquely named `alwaysApply: true` rule in
`~/.cursor/rules`, and a second one in each temporary workspace's
`.cursor/rules` as the positive control. Each rule holds a different random
passphrase. Each run asks for both with `--access read --questions none`, in a
workspace outside the home directory and in one under it. It removes its files
on exit. Two passes, eight runs, no tool events in any run.

| `--setting-sources` | workspace | user rule file seen | workspace rule seen |
| --- | --- | --- | --- |
| `project,user` | outside home | no (0 of 2) | yes (2 of 2) |
| `project` | outside home | no (0 of 2) | yes (2 of 2) |
| `project,user` | under home | no (0 of 2) | yes (2 of 2) |
| `project` | under home | no (0 of 2) | yes (2 of 2) |

So on this lane a rule file in `~/.cursor/rules` loaded under neither
selection. This says nothing about the account-level User Rules set in
Cursor's own settings, which were not tested.
