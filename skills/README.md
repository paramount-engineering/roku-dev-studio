# Agent Skills for Roku Dev Studio

[Agent Skills](https://agentskills.io) that teach an AI coding agent how to use the
Roku Dev Studio MCP server well: which tool answers which question, in what order, and the
traps. They are written for any Roku app, BrightScript or TypeScript (RSG 2.0), and say nothing
about a particular channel. The MCP server describes *what* each tool does; a skill supplies the
*when* and the *recipe* a Roku developer would follow.

| Skill | Use it for |
|---|---|
| [`roku-dev-studio-device-loop`](roku-dev-studio-device-loop/SKILL.md) | Probe, pick a device, install, launch, press keys, screenshot, read the console. The entry point; routes to the others. |
| [`roku-dev-studio-debugging`](roku-dev-studio-debugging/SKILL.md) | Console diagnostics, crash decoding, the BrightScript debugger (8081) and the TypeScript debugger (9999). |
| [`roku-dev-studio-ui-inspection`](roku-dev-studio-ui-inspection/SKILL.md) | Rendered UI tree vs screenshot vs RALE node fields, focus, navigation, App Connector functions, registry. |
| [`roku-dev-studio-network-inspector`](roku-dev-studio-network-inspector/SKILL.md) | Captured HTTP/HTTPS/DNS/TLS traffic: orient, filter, open, search, and why HTTPS bodies are hidden. |
| [`roku-dev-studio-action-scripts`](roku-dev-studio-action-scripts/SKILL.md) | When a task is script-shaped, the authoring rules, validate → Builder, and the gated agent run. |
| [`roku-dev-studio-performance`](roku-dev-studio-performance/SKILL.md) | CPU, memory, FPS, node and object counts per thread, JS heap and CPU series, heap snapshots, Perfetto. |

## Install

The MCP server is configured per user (Settings → MCP Server in Roku Dev Studio), so install the
skills user-level too. The [`skills`](https://skills.sh) CLI links them into every agent it
detects (Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot, Windsurf, …):

```sh
npx skills add paramount-engineering/roku-dev-studio -g          # choose skills and agents
npx skills add paramount-engineering/roku-dev-studio -g --all    # every skill, every detected agent
```

Without the CLI, copy a skill folder into your agent's skills directory — for example
`~/.claude/skills/`, `~/.codex/skills/`, or a project's `.agents/skills/`. Each folder is
self-contained; a `SKILL.md` with frontmatter is all a host needs.

The skills only describe the tools. Roku Dev Studio must be open and its MCP server enabled for
the host before any of them can act.

## From the MCP server, with no install

The same six files are built into the `roku-dev-studio` MCP server. Its instructions carry a
one-line index of the skills, `get_skill({ name })` returns one as markdown, and each is also a
resource at `roku-dev-studio://skills/<name>.md`. So an agent that has the server gets the
recipes without any install, always matching the running app's version. `get_skill({})` returns
the index with each skill's revision; the second line of every skill tells an agent what to do
when the server lists a higher revision than the copy it loaded. What the install adds is
the trigger: a host loads an installed skill by itself when the task matches its description,
before the agent has called anything.

## Alongside the Roku SDK's skills

The Roku SDK for TypeScript apps ships its own `roku-sdk-*` skills (`rk update-ai-context`),
which cover writing an app: components, focus, data loading, the `rk` command line and its MCP
server. These skills cover the other half — observing and driving any app on a real device
through Roku Dev Studio — and hand off to the SDK's skills for anything inside the project.

## Keeping them honest

`npm run verify:skills` (repo root) checks every skill's frontmatter and that every tool name a
skill mentions exists in the server's catalog, so a renamed tool fails the build instead of
teaching agents a name that no longer exists. It also keeps the revisions honest: `revisions.json`
records each skill's revision and a hash of its body, so an unnoticed edit fails. A deliberate edit is
re-locked with `npm run verify:skills -- --update`; the "Revision N" line is bumped only when a release is
published, so installed copies stay current until then.
