export const TOP_LEVEL_HELP = `hcn - One stable interface to seven coding-agent CLIs

Usage: hcn <command> [options] [prompt]

Commands:
  run <harness> [prompt]    One-shot headless turn (streamTurn)
  session <harness>         Live session (claude, codex, pi, cursor, antigravity)
  interactive <harness>     Strict native terminal resume with a separate control pipe
  inspect <harness>         Descriptor / argv / capability inspection (no spawn)
  transcript read <harness> Passive native transcript export (JSONL)
  transcript ls             List saved native sessions, newest first (JSONL)
  ls                        List harnesses with verifiedAgainst versions
  check                     Drift check (published version vs verifiedAgainst)

Options:
  -h, --help                Show help
  -V, --version             Show version

Exit codes: 0 ok, 1 failure (harness or transport), 2 usage error or
refusal, 4 hcn internal crash (bug; a --json stream gets the failure/done
pair with cause crash). The durable command ledger records every
invocation start and end under the hcn state directory.

Run 'hcn <command> --help' for command-specific help.
`;

export const INTERACTIVE_HELP = `hcn interactive - Resume a native terminal with process lifecycle evidence

Usage: hcn interactive <harness> --interface <interface> --launch-id <uuid>
       --resume <session-id> --cwd <absolute-folder> --control-fd <fd> [--env KEY=VALUE] [--startup-prompt <text>]

Returns version 1 NDJSON on the caller's pipe (fd >= 3). Native stdin, stdout,
and stderr remain on the inherited terminal. Optional --startup-prompt starts one
native turn: nonempty UTF-8, at most 8192 bytes, no NUL. It is passed once as data;
control never contains the prompt or proves receipt/adherence. Omit it for idle resume.
No model, fork, fresh session, or native argument passthrough is accepted.
Empty --env values remove keys. Duplicate or invalid startup text refuses before spawn.

Control: ready means preflight passed; started identifies the created process;
closed reports its exit status and owned cleanup. Started does not prove native
history loaded. A refused record with spawn-not-attempted proves no child was
created. Missing or truncated control is uncertain; do not retry it as a refusal.

Current lane: codex-cli on macOS/Linux using a native executable and an exact
saved UUID/folder.
Launcher wrappers, claude-cli, pi-cli, muse-cli and codex-desktop are unavailable
until their separate strict native launch paths are verified.

Exit: native terminal exit code on closed; 2 for pre-start refusal; 1 for
uncertain launch or a signal exit; 4 for an hcn internal crash.
Exit code alone is not no-child evidence.
`;

const DENIAL_COUNT_HELP = `                            Optional done.denialCount: positive count of denial
                            observations, not unique calls; omitted when zero.
                            The count does not change the native exit status or cause
                            and is not a work-success verdict.`;

export const RUN_HELP = `hcn run - One-shot headless turn

Usage: hcn run <harness> [prompt] [options]

Arguments:
  <harness>                 claude | codex | pi | muse | cursor | antigravity | opencode
  [prompt]                  Prompt text (positional). Must not start with '-'.
                            Use --prompt or --prompt-file for leading '-' or multi-line.

Options:
  --prompt <text>           Prompt text (alternative to positional)
  --prompt-file <path|->    Read prompt from file, or stdin when '-'
  --model <id>              Model id (validated per harness)
  --effort <value>          Effort level (validated per harness/model)
  --sandbox <value>         Sandbox mode (codex; antigravity workspace-write)
  --context-window <tokens> Context window. codex 1-272000
                            (launch default 272000);
                            claude 100000-1000000 rendered as native
                            --autocompact, an auto-compact window.
                            hcn adds no request-token or cost enforcement.
                            No launch default for claude:
                            keeps its native default unless a flag or config
                            sets it. Native env CLAUDE_CODE_AUTO_COMPACT_WINDOW
                            overrides the flag. Native percentage and
                            compaction-disable controls are separate;
                            their interaction here is untested. config: contextWindow
  --provider <value>        Provider (pi only)
  --agent <name>            Named agent the harness defines natively - hcn
                            selects among them, never defines. claude and
                            antigravity; pi when its subagent
                            extension is installed (verified at run, see
                            ADR 0010); others refuse. An unknown name is
                            the harness's own error (native)
  --tools <a,b>             Tool grant allowlist - canonical names (read, write,
                            edit, shell, grep, glob, list, web-fetch,
                            web-search, subagent, skill);
                            'native:<name>' passes a harness-native or
                            extension tool through (claude, pi; a bare
                            name matching a configured toolset expands
                            to it)
  --exclude-tools <a,b>     Complement over known tools - canonical names
                            (same vocabulary, native:<name> passthrough);
                            mutually exclusive with --tools (claude, pi)
  --autonomy                Enable autonomy flag (claude/codex/muse/cursor/antigravity/
                            opencode)
  --no-autonomy             Disable autonomy
  --write                   Enable write (muse)
  --no-write                Disable write
  --shell                   Enable shell (muse)
  --no-shell                Disable shell
  --memory                  Use the harness's native memory setting; remove
                            hcn's memory-off override. Does not force memory
                            on when native settings disable it
  --no-memory               Disable persistent memory (claude: env var;
                            codex: --disable memories; pi: no-op, no built-in
                            memory;
                            muse/cursor/antigravity/opencode: refuse - no off switch,
                            reported as divergence by the default profile)
  --questions <ask|assume|none>
                            Which preamble to inject: ask = escalation
                            protocol (DEFAULT, question event +
                            done cause "awaiting-input", exit 0), assume =
                            never ask, state assumption, none = inject
                            nothing
  --system-prompt <text>    Replace the built-in system prompt (claude, pi:
                            flag; codex: -c instructions="<text-or-path>", a
                            TOML string;
                            muse/cursor/antigravity/opencode refuse. claude pairs the
                            dynamic-section
                            exclusion automatically. Opt-in; no default)
  --append-system-prompt <text>
                            Append to the built-in prompt (claude, pi only)
  --extension <path>        Load this extension file for the turn (pi only;
                            absolute path to a regular file; repeatable;
                            loads even with --no-extensions)
  --access <read|write>     Access preset - read = read-only tool subset
                            (canonical: read, grep, glob, list, web-fetch,
                            web-search; claude via a closed --tools set
                            (Read, Grep, Glob, WebFetch, WebSearch) plus
                            --permission-mode dontAsk and an explicit
                            --disallowedTools mcp__* deny, pi via
                            --tools, codex via --sandbox read-only, muse via
                            --disable-write --disable-shell, cursor via its
                            SDK read toolset, antigravity via a --settings
                            deny list for writes, shell, MCP and browser
                            navigation, refused while agy's settings.json
                            holds permission rules or beside a native
                            --settings after --);
                            write = claude --permission-mode acceptEdits
                            plus strict native sandbox (auto-approves
                            sandboxed Bash; no unsandboxed retry;
                            requests fail-closed startup). codex uses
                            --sandbox workspace-write; cursor runs the SDK
                            toolset unconfined (sandbox off - commands,
                            not confinement); pi and muse add no
                            restrictions. opencode refuses --access.
                            The sandbox covers Bash, not file or web tools.
                            Native tool denials, Bash checks and network
                            limits still apply. Unless managed policy
                            overrides strict mode, Claude ignores project
                            domain allowlists; trusted user or managed
                            domain policy may be needed for installs or tests.
                            Claude keeps the explicit write sandbox with
                            --autonomy.
                            Cursor keeps an explicit read toolset with
                            --autonomy.
                            Mutually exclusive with --tools/--exclude-tools
                            and with --sandbox on codex; no default
  --max-steps <n>           Max steps (muse, 1-10000)
  --timeout <seconds>       Wall-clock budget for the run (all harnesses,
                            hcn-enforced; 0 disables; no default)
  --isolation <tool-free>   Fresh tool-free turn (claude); no resume, tools,
                            skills, access, autonomy, discovery, or native passthrough.
                            Uses bare mode; native authentication must support it.
  --no-tools                Disable tools discovery facet
  --no-instruction-files    Disable instructionFiles discovery facet
  --no-extensions           Disable extensions discovery facet
  --setting-sources <list>  Claude: comma list of user, project, local;
                            cursor: project, user. Non-empty, no repeats;
                            selects which settings scopes the child loads
                            (claude renders its --setting-sources flag,
                            cursor rides the SDK open line). On cursor,
                            project alone registers no user-level hooks.
                            User skills still load. A rule file in
                            ~/.cursor/rules loaded under neither scope;
                            account-level User Rules are untested. A bare
                            run keeps each harness's default. Other harnesses refuse it;
                            --no-extensions (claude; pins the same flag
                            to project) refuses together with it.
                            No config key
  --skills <a,b>            Skill allowlist (names resolved against $HCN_SKILLS_ROOT
                            or ~/.agents/skills; pi loads, claude and codex narrow)
  --no-skills               Disable skills discovery facet
  --cwd <path>              Working directory for spawn
  --env KEY=VAL             Environment (repeatable; KEY= deletes)
  --resume <id>             Resume session id. Continues the
                            conversation where it left off. The answer
                            path for question escalation: resume with the
                            chosen answer as the prompt; id continuity per
                            harness (claude stable, pi/muse caller-assigned,
                            codex/cursor/antigravity minted via identity event)
                            Note: hcn refuses an unknown id before spawn
                            (exit 2) for pi and muse. Cursor requires an
                            SDK agent-<uuid>; the SDK reports missing ids
                            natively. Bare CLI-chat UUIDs refuse before spawn.
                            Antigravity accepts the id
                            and may announce a fresh conversation.
  --session-id <id>         Alias for --resume (mutually exclusive with --resume)
  --resume-last             Resume the most recent session in the spawn cwd
                            (claude, codex, pi, antigravity; muse,
                            opencode, and cursor's SDK backend refuse).
                            Mutually exclusive with --resume/--session-id.
  --native-settings-fingerprint <hash>
                            Codex or Pi resume only, with explicit --cwd. Re-read saved
                            model, effort and recorded provider before native spawn.
                            Get the hash from inspect --native-settings. Refuses
                            changed/unavailable sources, competing model/effort/provider
                            options and native passthrough. Grants no permissions.
  --native-approvals        One verified Codex response through app-server. Requires
                            --json, --resume, --cwd and the saved fingerprint.
                            Retains supported read-only/user-review settings.
                            Refuses explicit --memory and --no-memory overrides.
                            Stdin carries NDJSON approval decisions, never the prompt.
                            Answer only offered request/choice IDs; no automatic grants.
                            Unsupported native interactions end with owned cleanup.
  --                        Passthrough: native harness args verbatim
                            (failures surface as labeled native errors)
  --json                    NDJSON HarnessEvent to stdout
${DENIAL_COUNT_HELP}
  -h, --help                Show help
  -V, --version             Show version

Defaults with no flags:
  Every launch resolves args > project config (.hcn/config.json at the
  git root) > user config (~/.config/hcn/config.json) > built-in profile
  > harness default. The profile pins: effort medium (it steps aside
  when the model's own ladder lacks it, as on an antigravity -high
  slug), sandbox
  workspace-write (codex and antigravity; other harnesses report divergence),
  context window 272000 (codex; claude keeps its native
  auto-compaction default - the profile window does not transfer there;
  other harnesses report divergence), discovery on,
  autonomy off, write/shell on. timeout, max-steps and
  access have no default on most harnesses; a bare cursor run sets no
  hcn restriction and inherits the SDK's native defaults (its standard
  toolset runs without approval; its sandbox ships disabled in the
  pinned build) - pass --access read for the read-only toolset, which
  stays read even with --autonomy. Explicit access write runs cursor's
  SDK toolset unconfined
  (sandbox off), --sandbox workspace-write on codex, and --permission-mode
  acceptEdits plus strict sandbox settings on claude; no extra flags on
  pi or muse; antigravity write adds nothing. The profile's sandbox
  setting is separate from access. toolMap is config-only (no flag) - canonical -> native
  mapping per harness. A bare pi run renders no --tools list. A list
  replaces built-in and extension declarations; registered MCP tools can
  remain reachable through a granted proxy such as codemode or tool_search.
  Name extension tools through toolMap or native:<name>. Question mode defaults to ask (config keys
  "questions"; prompt preamble, never a harness flag).
  Provenance prints to stderr on every run; see
  'hcn inspect <harness>' for the resolved argv of a bare run.
`;

export const SESSION_HELP = `hcn session - Interactive session (claude, pi, antigravity, codex, cursor)

Usage: hcn session <harness> [options]

Arguments:
  <harness>               claude | codex | pi | cursor | antigravity

Options:
  --json                    Machine surface: NDJSON events on stdout, NDJSON
                            commands on stdin ({"op":"send","id":..,"text":..},
                            "answer", "interrupt", "settings", "approval",
                            "stop-background", "close"). Send and answer
                            accept optional "delivery":"queue"|"steer"; send
                            also accepts "verbatim":true, which writes the
                            text with no question preamble - how a host
                            types a slash command on Claude (/model haiku,
                            /compact; a typed /model follows Claude's own
                            precedence, so prefer the settings op for a
                            certain model). On pi, interactive built-ins
                            never run through a session send - change pi's
                            model and effort with the settings op.
                            {"op":"settings","id":..,"model":..,"effort":..}
                            (claude, pi; at least one field) changes the
                            session's model and/or effort from the next
                            model request, validated as the spawn flags;
                            one settings event per op (applied with the
                            confirmed model, or rejected with a reason).
                            The session event advertises controls.deliveryModes,
                            controls.interrupt.supported,
                            controls.approvals.supported and
                            controls.stopBackground.supported. Claude interrupt
                            support starts false and follows what the process
                            advertises; stop-background is true on Claude
                            without one; read the latest identity event's
                            capabilities.sessionControls. Unsupported modes
                            reject unsupported-delivery without writing input.
                            Every send/answer gets one disposition, in command
                            order (started | rejected). Pi and Codex wait for
                            their native command response. A send that opens a
                            turn carries its id; merged input opens no extra
                            turn, and native background output has no caller id.
                            {"op":"interrupt","id":..} carries no text. A written
                            request emits interruption state requested, then
                            interrupted | not-active | rejected. Send replacement
                            text after the terminal receipt. Cancellation is best
                            effort; the conversation and native queues remain.
                            Background jobs (claude task records,
                            inline Agent calls included) surface as
                            background events (id, job shell|agent, state
                            running|completed|failed|stopped, backgrounded
                            when the native line carried it); a subagent's
                            own tool, tool-result and message events carry
                            parentCallId. {"op":"stop-background","id":..,
                            "job":..} stops one job by that id (claude only):
                            background-stop state requested, then sent | rejected
                            (native-rejected | closed | write-failed |
                            unsupported elsewhere).
                            The receipt says the request was accepted, not that
                            the job ended - its end arrives as a background
                            event, inside the turn that runs it or as a bare
                            line between turns.
                            The stream opens with a session event and ends
                            with a closed event. Exit 0 clean, 1 otherwise,
                            2 refusal, 4 hcn internal crash (failure/closed pair,
                            cause crash).
${DENIAL_COUNT_HELP}
  --stall <seconds>         Per-turn inactivity budget; the turn ends and the
                            session closes reporting a stall. 0 disables
                            (default: no limit). While a native approval
                            request waits (--native-approvals), the clock
                            pauses: a human is deciding
  --native-approvals        Claude and Pi, with --json: forward each native
                            permission request (Claude tool calls,
                            AskUserQuestion, plan approvals) and each pi
                            extension select or input dialog to the host as
                            approval-request events; answer with stdin
                            {"v":1,"op":"approval","id",..,"requestId",
                            ..,"choiceId",..,"notes":{"<question>":"note"}}.
                            notes ride the answer choice, name a question
                            that allows them and are answered in the same
                            decision. One approval-disposition per
                            decision; cancelled, turn-ended and process-ended
                            requests emit approval-cleared and lose their
                            answer right. Claude resolves deny rules, hooks
                            and managed policy before asking; hcn adds no
                            rule. A pi dialog stays open across the turn
                            that raised it and is answered with
                            extension_ui_response (input takes free text);
                            a marked [hcn-question] editor dialog asks
                            hcn's own question set; other confirm and
                            editor dialogs are not forwarded. Without
                            the flag nothing changes;
                            without --json or on another harness it
                            refuses (exit 2)
  --provider <value>        Provider (pi only)
  --agent <name>            Named agent for the session spawn (claude,
                            antigravity; pi with its subagent
                            extension verified at open; others refuse)
  --model <id>              Model for the session
  --tools <a,b>             Canonical tool allowlist at session spawn (claude,
                            pi); mutually exclusive with --exclude-tools
  --exclude-tools <a,b>     Deny tools using the run renderer (claude, pi)
  --no-tools                Disable tools (pi); claude refuses as on run
  --autonomy / --no-autonomy
                            Use run autonomy semantics at spawn (claude, pi).
                            pi refuses --autonomy; --no-autonomy adds no flag
  --access <read|write>     Run access preset at session spawn (claude, pi);
                            mutually exclusive with tool lists. Native limits
                            apply; these are not an OS/network sandbox
                            guarantee. Repeat controls on --resume: hcn does
                            not save them. Other harnesses refuse before spawn
  --skills <a,b>            Skill allowlist for the session, resolved against
                            $HCN_SKILLS_ROOT (or ~/.agents/skills) exactly like
                            hcn run --skills. pi loads only the picks (--skill
                            per pick, discovery off); claude narrows via
                            --settings skillOverrides; codex via -c
                            skills.config. The allowlist is a spawn property:
                            it holds for the whole session, every turn, resume
                            included. antigravity cannot enforce it
                            and refuses with exit 2 rather than open with the
                            full set. Unknown names refuse with exit 2.
  --effort <value>          Effort level for the session spawn (validated
                            per harness/model; no default - the harness's
                            own effort applies without the flag)
  --context-window <tokens> Context window for the session spawn (claude
                            100000-1000000 as native --autocompact, an
                            auto-compact window; codex 1-272000;
                            no default - the harness's
                            own setting applies without the flag)
  --resume <id>             Resume session id. Continues the
                            conversation where it left off. --session-id
                            is an alias (mutually exclusive with --resume).
                            If no id is given, a fresh session is started
                            with a new id. hcn refuses an unknown id before
                            spawn (exit 2) for harnesses that would otherwise
                            create a fresh session silently (pi)
  --session-id <id>         Alias for --resume (mutually exclusive with --resume)
  --questions <ask|assume|none>
                            Which preamble to inject: ask = worker may
                            ask (DEFAULT, pickable menu), assume = never
                            ask, none = inject nothing
  --setting-sources <list>  Claude: comma list of user, project, local;
                            cursor: project, user. Non-empty, no repeats;
                            selects which settings scopes the session
                            child loads, replacing each harness's default
                            (claude: project; cursor: project,user). A
                            host standing in for an interactive user
                            usually wants the user's scopes included. On
                            cursor, project alone registers no user-level hooks.
                            User skills still load. A rule file in
                            ~/.cursor/rules loaded under neither scope;
                            account-level User Rules are untested.
                            Other harnesses refuse it (exit 2)
  --memory                  Use native memory settings for the session spawn;
                            remove hcn's memory-off override
  --no-memory               Disable persistent memory (DEFAULT; claude
                            spawns with CLAUDE_CODE_DISABLE_AUTO_MEMORY=1,
                            codex spawns app-server --disable memories,
                            pi has no built-in memory). Cursor and
                            antigravity have no memory switch: either
                            memory flag, or a config memory value,
                            refuses (exit 2)
  --system-prompt <text>    Replace the system prompt for the whole session
                            (claude, pi and codex). Claude also excludes
                            dynamic sections. Empty prompts refuse exit 2
  --closed                  Closed text-only session (codex): no tools, MCP
                            servers, skills, hooks, plugins, instruction
                            files, memory or web search; approvals never;
                            read-only sandbox. Needs CODEX_HOME set to a
                            dedicated directory (not ~/.codex) holding no
                            AGENTS.md, AGENTS.override.md, config.toml or
                            hooks.json and signed in with an account that has
                            no workspace-managed configuration, on a host with
                            no /etc/codex config, requirements or
                            managed_config.toml and no forced com.openai.codex
                            managed preferences. Runs codex with HOME and the
                            cwd at empty directories under hcn's state directory
                            and a closed copy of \`codex debug models
                            --bundled\`. Always a fresh thread: refuses
                            --resume, --resume-last and a --session-id naming
                            a thread in CODEX_HOME/sessions, as well as --cwd,
                            --memory, permission, skills and approvals
                            options and a native tail (exit 2)
  --append-system-prompt <text>
                            Append text to the session prompt (claude and pi)
  --no-instruction-files    Disable instruction file discovery (pi)
  --no-extensions           Disable extension discovery (pi: -ne). Claude
                            pins --setting-sources project and refuses an
                            explicit --setting-sources alongside this flag
  --no-skills               Disable skill discovery (claude:
                            --disable-slash-commands, pi: -ns)
  --timeout <seconds>       Wall-clock budget for the whole session
                            (all session harnesses, hcn-enforced; 0 disables;
                            no default; config key "timeout"). When it
                            passes the session ends the way a stall ends it:
                            the open turn fails, the child is escalated
                            (SIGTERM, then SIGKILL), the session closes
                            cause "stall" with a timeout failure, and hcn
                            exits 1. Never paused: an approval a host is
                            deciding does not extend the budget
  --                        Passthrough: native harness args verbatim,
                            appended to the session argv. Claude accepts
                            arbitrary native arguments. Pi accepts only
                            -nt -ne -ns -nc -np --no-themes --no-mcp
                            --no-approve. Put prompt flags before --.
                            Other session harnesses refuse exit 2
  --cwd <path>              Working directory
  --help                    Show help
  --version                 Show version
`;

export const INSPECT_HELP = `hcn inspect - Descriptor / argv inspection

Usage: hcn inspect <harness> [options]

Arguments:
  <harness>                 claude | codex | pi | muse | cursor | antigravity | opencode

Options:
  --transcript              Report passive transcript methods and evidence;
                            exclusive with other inspection modes; no history opened
  --argv                    Preview argv that would be spawned
  --native-settings         Read saved model, effort and provider without starting a
                            process (Codex or Pi). Requires exact --resume and --cwd.
                            --session-id is the shared alias for --resume.
                            Returns one JSON object, with or without --json: available
                            plus a source fingerprint (exit 0), or unavailable plus a
                            reason (exit 2). Excludes other modes and turn options.
                            Codex uses latest native settings updates; Pi follows the
                            saved leaf's parent chain for model and thinking level.
                            permissions describes recorded local-command limits or
                            why they are unavailable; it does not promise restoration.
                            Reads at most 64 MiB, 1 MiB per line, 16384 directory entries.
                            No conversation text, permission grant or ownership claim.
  --native-settings-fingerprint <hash>
                            Require matching saved settings for --argv / --runtime
                            headless-turn previews. Same restrictions as hcn run.
  --runtime                 Preview argv and probe the selected executable version;
                            All harnesses use invocation support in supported modes.
                            Version metadata never rejects a supported invocation.
                            A resolved executable is required
                            (does not run a model or prove the saved session exists)
  --context                 Inspect complete staged context through a disposable native
                            process (Claude headless-turn only). Validates the native
                            operation independently of version metadata.
                            --json returns accounting plus executable/model provenance.
                            Native estimate includes recalled history and the composed
                            prompt. No assistant task is queried. Resume is forked with
                            persistence disabled; the original session is unchanged.
                            Unknown adapter/accounting returns unavailable, never a
                            guessed budget. Callers own reserves and dispatch decisions.
                            Excludes --argv, --runtime, --capabilities and passthrough.
                            Maximum serialized prompt: 8 MiB. Probe deadline defaults to
                            30 seconds; positive --timeout/config timeout overrides it.
                            Zero retains 30 seconds. Cleanup is bounded separately.
                            Startup hooks may run. Interruption exits 1 after cleanup.
                            Invalid requests exit 2 with the standard JSON failure/done
                            pair when --json is set. An hcn internal crash exits 4
                            with the same pair (cause crash).
  --capabilities            Print the capability record (vision, images,
                            streaming, session, source) as one JSON line
  --models                  Print installed pi provider/model pairs from
                            the registry stores as one JSON line with --json
                            (pi only; mutually exclusive with other modes)
  --mode <mode>             --argv and --runtime accept headless-turn (default)
                            or headless-session. --capabilities also accepts
                            interactive. Session previews need no prompt.
                            For sessions, --runtime requires --resume and
                            refuses native passthrough.
                            Every session --argv accepts --timeout; hcn
                            validates it but never forwards it.
                            Claude and Pi session --argv accept --system-prompt,
                            --append-system-prompt, --no-skills, --no-extensions
                            and the session switches after --.
                            Pi also accepts --no-instruction-files.
                            Codex session --argv accepts --system-prompt and
                            --closed (argv preview only; the env line shows
                            the closed HOME and CODEX_HOME).
  --prompt <text>           Prompt for argv preview
  --prompt-file <path|->    Read prompt from file
  --model <id>              Model
  --effort <value>          Effort
  --sandbox <value>         Sandbox
  --context-window <tokens> Context window (codex 1-272000;
                            claude 100000-1000000 as native
                            --autocompact, an auto-compact window
                            with no launch default)
  --provider <value>        Provider
  --tools <a,b>             Tools - canonical names (read, write, edit,
                            shell, grep, glob, list, web-fetch,
                            web-search, subagent, skill);
                            'native:<name>' passes through
  --autonomy / --no-autonomy
  --write / --no-write
  --shell / --no-shell
  --memory / --no-memory
                            (claude renders an env var, codex --disable
                            memories; inspect --argv shows it in the spawn
                            env, not the argv)
  --max-steps <n>
  --isolation <tool-free> (fresh claude turn only)
  --no-tools, --no-instruction-files, --no-extensions, --no-skills
  --setting-sources <list>  (claude and cursor; session previews and
                            headless-turn)
  --questions <ask|assume|none>
                            Accepted, session previews too; renders nothing
                            in argv (the mode rides the run prompt and the
                            session supervisor, not a harness flag)
  --cwd <path>
  --env KEY=VAL
  --resume-last
  --resume <uuid>
  -h, --help                Show help

Refusals exit 2 with the reason on stderr. With --json, a refusal also
writes one failure event with an issue code, then done. --transcript keeps
its own transcript-inspection-error object, and --native-settings answers
every request for a supported harness with its own result object,
unavailable for an invalid one.
A config file hcn cannot load is issue config-invalid, naming the key in
configKey and the file (user or project) in configScope, never the key's
value.
`;

export const LS_HELP = `hcn ls - List harnesses

Usage: hcn ls

Prints each harness name with its verifiedAgainst version and versionSource.
`;

export const CHECK_HELP = `hcn check - Drift check

Usage: hcn check [--json]

Compares each harness's verifiedAgainst against the latest published version.
Exits 0 when no drift, 1 when drift found, 1 on network failure with partial results.

Options:
  --json                    Machine-readable output
  -h, --help                Show help
`;

export const TRANSCRIPT_HELP = `hcn transcript - Passive native transcript export

Usage: hcn transcript read <harness> (--id <native-id> | --file <path>) [options]
       hcn transcript ls [--cwd <dir> | --all-workspaces] [--headless]
                         [--harness <names>] [--limit <rows>]
                         [--since-time <utc-instant>]

Harnesses: claude | codex | pi | muse | cursor | antigravity
(opencode has no transcript surface; a read reports divergence)
Inspect support first: hcn inspect <harness> --transcript

read options:
  --cwd <directory>         Resolution workspace (default invocation directory)
  --since <bookmark>        Validate caller-held progress before continuing
  --limit <entry-count>     Positive whole-entry batch limit
  --accept-limits <names>   Explicit coverage opt-ins, comma-separated:
                            history,branches,original-records,embedded-content

ls options:
  --cwd <directory>         Only sessions whose workspace is exactly this
                            directory (default invocation directory)
  --all-workspaces          Every workspace; not combinable with --cwd
  --headless                Also return headless runs (default: omit them)
  --harness <names>         Comma-separated harnesses (default: all of them)
  --limit <rows>            Positive row limit; truncates the rows printed,
                            not the walk
  --since-time <instant>    Only sources written at or after this UTC instant,
                            as YYYY-MM-DDTHH:MM:SS[.mmm]Z. An older source is
                            never opened, so it costs one stat and no parse

Common options:
  -h, --help                Show help
  -V, --version             Show version

Stdout is JSONL: source, complete native records, terminal result.
Only a complete result and exit 0 establish success. Failure exits 1;
invalid arguments or unsupported operations exit 2. Output failures exit 1.
No model, resume, instructions, extensions, store writes, or external
attachment reads. Retained history includes saved branches and pre-compaction
entries. No HCN index, retention, search, or persistent bookmark state.

Enabled methods: Pi v3 file/ID with batches and bookmarks; Codex uncompressed
legacy and paginated rollouts with ID/file lookup, batches and bookmarks.
Each Codex source reports the cli_version its own header names as its writer
build; the reader gates on the rollout's structure, not on that version.
Codex inherited ranges are verified across sources; compressed files are unsupported.
Claude main JSONL and Muse schema-1 session logs support ID/file reads,
batches and bookmarks through a passive filesystem clone on supported
macOS/Linux filesystems. Native formats and clone prerequisites apply.
Compatible customized Pi must preserve the declared v3 storage semantics.
Cursor chat stores (chats/*/<id>/store.db) and Antigravity untruncated step
logs (brain/<id>/.system_generated/logs/transcript_full.jsonl) support ID/file
reads, batches and bookmarks through the same clone. A Cursor chat whose
store.db-wal holds writes (a running turn) refuses until the turn ends.

ls walks each native store on every call and computes the rows from it; there
is no index, no cache and no persistent state. Stdout is JSONL: one
session-list-source header, one session row per saved session newest first,
one session-list-result. A row carries harness, id, file, cwd, lastWriteAt,
mode and readable. Its id and file are what transcript read --id and --file
accept. mode is interactive, headless, or unknown where the store carries no
marker; treat unknown as interactive unless you know better. Claude reads
entrypoint and Codex reads session_meta source/originator; Pi, Muse, Cursor
and Antigravity carry no observed marker. Child conversations are not rows:
Claude sidechains, Codex spawned agent threads, Muse subagent/ sessions and
Antigravity nested conversations. A harness with no listing method, and one
whose store could not be read, are reported per harness in the result with
the reason; the exit code stays 0 and the status reads partial.

When HCN_OBSERVER names an executable file, the run streams lifecycle records
(hcn-observer/1 NDJSON) to that command: one started line, each run event, and
the terminal outcome. The harness child receives HCN_INVOCATION_ID. The
observer is fire-and-forget and can never fail or slow the run; see
docs/observer.md.
`;
