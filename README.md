# 🫙 jam-jar

Jamie's jar of Claude Code goodies: **skills**, **mods** and **plugins**.

## Add the jar

At the Claude Code prompt:

```
/plugin marketplace add JKaram/jam-jar
```

Then browse with `/plugin`, or install one directly:

```
/plugin install jam-session@jam-jar
```

From a shell: `claude plugin install jam-session --marketplace JKaram/jam-jar`

In the desktop app: click **+** next to the prompt box → **Plugins** → **Add marketplace** with `JKaram/jam-jar` → **Add plugin**.

## What's in the jar

| Name | Kind | What it does |
| --- | --- | --- |
| `jam-session` | mod | Catches long, rambling prompts (great with `/voice`) and rewrites them as a goal line plus only the sections that apply (Context · Requirements · Done when), for you to review. Toggle with `/jamsession`. |
| `peek` | mod | When you're in a git worktree, shows which one above the prompt: its branch, files changed, commits ahead of main and agents at work there, with a button that opens it in VS Code, Cursor or Zed (pick with `/peek editor`). |

## Layout

```
skills/   plugins that teach Claude something (SKILL.md files)
mods/     plugins that change Claude Code's interface or behaviour (hooks modules)
plugins/  everything else: commands, agents, MCP servers, or bundles
```

To add something, put it in a folder under the right shelf with its own
`.claude-plugin/plugin.json`, then list it in `.claude-plugin/marketplace.json`.
