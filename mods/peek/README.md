# peek

A Claude Code mod for working in git worktrees. When your session is inside a worktree, a row above the prompt shows what's going on in there, with a button that opens it in your editor (VS Code, Cursor or Zed):

```
⎇ my-feature (worktree-my-feature) · 3 changed files · 2 commits ahead of main · ● 1 agent here  [Open in VS Code]
```

- **`3 changed files`**: files with uncommitted changes (`no changed files` when there are none)
- **`2 commits ahead of main`**: commits on this branch that the main branch doesn't have yet (hidden at 0). It names your repo's main branch, so a repo on `master` says "ahead of master".
- **`● 1 agent here`**: this session's agents still at work inside the worktree, with a dot that pulses while they work (hidden at 0; still when your terminal asks for reduced motion)

In your main checkout the row stays hidden. It updates after Claude edits a file or starts an agent, when each turn ends, and every 5 seconds, so edits and commits you make in your editor show up too.

Agents only count when they belong to this session. Agents started with their own worktree work there, not here, and aren't counted.

## Install

```
/plugin install peek --marketplace JKaram/jam-jar
```

## Choosing your editor

The button opens VS Code until you pick another editor. Your choice is remembered across sessions.

- `/peek`: shows which editor peek uses
- `/peek editor vscode`, `/peek editor cursor`, `/peek editor zed`: switches to that editor

| Editor | Runs | If that command isn't on your PATH (macOS) |
| --- | --- | --- |
| VS Code | `code --new-window <worktree>` | `open -a "Visual Studio Code" <worktree>` |
| Cursor | `cursor --new-window <worktree>` | `open -a Cursor <worktree>` |
| Zed | `zed --new <worktree>` | `open -a Zed <worktree>` |

If both fail, a toast says the editor couldn't be opened.
