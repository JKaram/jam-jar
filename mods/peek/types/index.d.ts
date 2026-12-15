export type Worktree = {
  root: string
  name: string
  branch: string | null
  /** Files with uncommitted changes; null when git couldn't say. */
  changed: number | null
  /** Commits on this branch that the main branch doesn't have; null when git couldn't say. */
  ahead: number | null
  /** This session's agents still at work inside the worktree. */
  agents: number
}

declare module 'claude-code' {
  interface PluginState {
    peek: { worktree: Shaped<Worktree | null> }
  }
}
