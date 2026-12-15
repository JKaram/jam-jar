# peek

A Claude Code mod for working in git worktrees. When your session is inside a worktree, a row above the prompt shows what's going on in there, with a button that opens it in VS Code:

```
⎇ my-feature (worktree-my-feature) · ● 3 changed · ↑2 · 1 agent here  [Open in VS Code]
```

- **`● 3 changed`**: files with uncommitted changes (`clean` when there are none)
- **`↑2`**: commits on this branch that the main branch doesn't have yet (hidden at 0)
- **`● 1 agent here`**: this session's agents still at work inside the worktree, with a dot that pulses while they work (hidden at 0; still when your terminal asks for reduced motion)

In your main checkout the row stays hidden. It updates after Claude edits a file or starts an agent, when each turn ends, and every 5 seconds, so edits and commits you make in VS Code show up too.

Agents only count when they belong to this session. Agents started with their own worktree work there, not here, and aren't counted.

## Install

```
/plugin install peek --marketplace JKaram/jam-jar
```

## Opening VS Code

**Open in VS Code** runs `code --new-window <worktree>`. If the `code` command isn't on your PATH, it falls back to `open -a "Visual Studio Code"` on macOS.
