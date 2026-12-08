# 🫙 jam-jar

Jamie's jar of Claude Code goodies: **skills**, **mods** and **plugins**.

## Add the jar

At the Claude Code prompt:

```
/plugin marketplace add JKaram/jam-jar
```

Then browse with `/plugin`, or install one directly:

```
/plugin install jam-welcome@jam-jar
```

From a shell: `claude plugin install jam-welcome --marketplace JKaram/jam-jar`

In the desktop app: click **+** next to the prompt box → **Plugins** → **Add marketplace** with `JKaram/jam-jar` → **Add plugin**.

## What's in the jar

| Name | Kind | What it does |
| --- | --- | --- |
| `jam-commit-messages` | skill | Writes clear, conventional git commit messages. |
| `jam-welcome` | mod | Greets you with a toast when a session starts. |
| `jam-session` | mod | Catches long, rambling prompts (great with `/voice`) and rewrites them as a goal line plus only the sections that apply (Context · Requirements · Done when), for you to review. Toggle with `/jamsession`. |

## Layout

```
skills/   plugins that teach Claude something (SKILL.md files)
mods/     plugins that change Claude Code's interface or behaviour (hooks modules)
plugins/  everything else: commands, agents, MCP servers, or bundles
```

To add something, put it in a folder under the right shelf with its own
`.claude-plugin/plugin.json`, then list it in `.claude-plugin/marketplace.json`.
