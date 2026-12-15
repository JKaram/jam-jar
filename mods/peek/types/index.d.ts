export type Worktree = {
  root: string
  name: string
  branch: string | null
  changed: number | null
  ahead: number | null
  mainBranch: string | null
  agents: number
}

export type EditorId = 'vscode' | 'cursor' | 'zed'

export type PeekSettings = { editor: EditorId }

declare module 'claude-code' {
  interface PluginState {
    peek: { worktree: Shaped<Worktree | null>; settings: Shaped<PeekSettings> }
  }
}
