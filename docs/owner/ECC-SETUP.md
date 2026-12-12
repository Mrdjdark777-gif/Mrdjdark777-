# ECC for True Thrills: analysis and setup

Checked on 9 October 2026. Upstream project: https://github.com/affaan-m/ECC
Snapshot studied: 5cc14d7c3155c7dcd4059c94b89df4b6303b7cd6, plugin version 2.2.3.
True Thrills base at the time: 8e7ae0af5479815799a8c80a2ca55c6184b132b4, design/six-screens.

## What the link is

ECC, formerly Everything Claude Code, is an open set of instructions and tools
for coding assistants. Agents define specialised roles, skills describe
workflows, commands invoke them, hooks run code on events, and MCP connects
external tools. These are not new models and not separate always-on workers.

The set is large and covers many languages this app does not need. Its strength
is repeatable checking: planning, review, security, reproducing a bug,
verifying a result. It does not turn an unchecked answer into proof, does not
guarantee the absence of bugs and does not replace testing on a real phone.

The open part is MIT-licensed. A separate ECC Pro is a commercial offer; the
setup proposed here does not need it. Claude's limits and billing still apply:
every extra agent uses resources of the current plan or API. So do not launch
them all at once.

## What was prepared for this app

The repository has six of its own adapted roles, inspired by ECC's
organisation, and one project skill. This is a selective integration of the ECC
approach, not an installation of the whole upstream plugin.

| Role | Purpose |
| --- | --- |
| tt-ecc-planner | Change plans and definitions of done |
| tt-ecc-reviewer | Bugs and regressions in the real diff |
| tt-ecc-security | Authorisation, uploads, paths, access boundaries |
| tt-ecc-build | Minimal fixes to the build and TypeScript |
| tt-ecc-tests | Existing checks and reproducible scenarios |
| tt-ecc-data | SQLite, archives, backups, counters |

The definitions live in `.claude/agents/`. The workflow is
`.claude/skills/tt-ecc-workflow/SKILL.md`. The existing `CLAUDE.md` was not
replaced: the assistants follow its rules, the current folder structure and
Node 22 instead of generic recipes.

This is especially useful for the reader, switching to full screen, saving the
audio position, reconnecting to a live stream, keeping archives and the
accuracy of counters. No legal agent was added: a certificate of legality
cannot be obtained from a prompt.

## Working with the PC switched off

It has to be Claude Code in the cloud: https://claude.ai/code or a cloud Code
session in the Claude app. A cloud task runs on Anthropic's infrastructure, and
Windows can be switched off after it starts. That is different from Remote
Control, which drives a local process and depends on the PC being on.

Project agents and skills live in Git, so they are available to sessions that
load the right branch of the repository. They do not become global for all
repositories and ordinary Claude chats.

1. Already done: on 9 October 2026 the branch with these files was merged into
   `design/six-screens` by fast-forward (contents checked: 8 text files, no
   hooks, settings or MCP).
2. In Claude Code choose the repository `Mrdjdark777-gif/Mrdjdark777-` and the
   branch `design/six-screens`.
3. Start a new cloud session so the configuration is loaded from the start.
4. Send:

> Read CLAUDE.md and docs/owner/ECC-SETUP.md. Check that tt-ecc-workflow and the six tt-ecc agents are present. Name the roles you found. For work on True Thrills use this workflow and call only the specialists you need. Do not present the presence of files as a successful runtime check.

Then an ordinary task:

> Use tt-ecc-workflow. Check that the text of the current page is kept when the reader switches to full screen. Fix confirmed bugs, keep the other changes and report the real results of the checks.

If skill commands are available in a given interface, `/tt-ecc-workflow` can be
invoked. If not, naming the skill in the text is enough. For a targeted review,
ask for tt-ecc-reviewer.

A session is not a round-the-clock server: it has limits and a lifetime.
Instructions being available with the PC off does not mean the assistants work
constantly without a task. For another repository these files must be copied
separately.

## Why the whole plugin was not installed in the cloud

The official documentation says `/plugin` is not available in cloud sessions
and plugins from `.claude/settings.json` are not loaded there. Promising to
move the Windows plugin to the cloud would therefore be wrong.

Skills can also be enabled at the claude.ai account level for several
projects. That setting is in the account's skills/Customize section. This
package contains repository-local skills; account settings were not changed. An
account skill is not the same as installing all ECC agents, hooks and MCP.

## If the full ECC is needed on Windows later

This is a separate, optional installation in local Claude Code. In its
interactive interface:

```text
/plugin marketplace add https://github.com/affaan-m/ECC
/plugin install ecc@ecc
```

Check the current upstream documentation and the chosen version first: a
marketplace install may fetch a newer release. Do not combine it with a full
manual copy of ECC in the same environment: commands and hooks may be
duplicated. Check `/plugin list`. What is installed only on the PC is not
automatically available to a cloud session. An alternative upstream wizard:
`npx ecc-universal@2.2.3 setup`. That runs a third-party installer; it was not
run here.

Hooks run real code. MCP can access the browser and other resources. Our set
adds no hooks, does not weaken permissions, connects no MCP, needs no API keys
and buys no extra services. A full security audit of the whole ECC was not
done; the README, plugin metadata, the chosen agents/skill and part of the
hooks configuration were read.

## Checks and limits of the result

Checked: frontmatter syntax, unique names, the set of files, and the absence of
executable hooks/settings/MCP in the prepared set. Running these roles in the
owner's account was not done: there is no access to manage the Claude account.
Product code and the app's dependencies did not change. The app build was not
run for a change to Markdown instructions. On the first cloud run, confirm that
the roles are discovered and that at least one specialist can be invoked.

## Official sources

- ECC: https://github.com/affaan-m/ECC
- Claude Code in the cloud: https://code.claude.com/docs/en/claude-code-on-the-web
- Project subagents: https://code.claude.com/docs/en/sub-agents
- Skills and cloud loading: https://code.claude.com/docs/en/skills
- Local plugins: https://code.claude.com/docs/en/plugins
