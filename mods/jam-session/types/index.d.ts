export type JamPhase = 'idle' | 'working' | 'done' | 'review'

export type JamModel = 'haiku' | 'sonnet'

export type JamSettings = { enabled: boolean; auto: boolean; words: number; model: JamModel }

export type JamSummary = { before: number; after: number; clashes: number }

declare module 'claude-code' {
  interface PluginState {
    'jam-session': {
      settings: JamSettings
      phase: JamPhase
      step: number
      frame: number
      summary: JamSummary | null
      original: string | null
      bypassNext: boolean
      draftWords: number
    }
  }
}
