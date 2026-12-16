import type { EditorId, PeekSettings } from '../types'

export type Editor = {
  name: string
  cli: readonly string[]
  app: string
}

export const EDITORS: Record<EditorId, Editor> = {
  vscode: { name: 'VS Code', cli: ['code', '--new-window'], app: 'Visual Studio Code' },
  cursor: { name: 'Cursor', cli: ['cursor', '--new-window'], app: 'Cursor' },
  zed: { name: 'Zed', cli: ['zed', '--new'], app: 'Zed' },
}

export const EDITOR_IDS = Object.keys(EDITORS) as EditorId[]

export const DEFAULT_SETTINGS: PeekSettings = { editor: 'vscode' }

function isEditorId(value: unknown): value is EditorId {
  return typeof value === 'string' && Object.hasOwn(EDITORS, value)
}

export function asSettings(saved: unknown): PeekSettings {
  const editor = (saved as { editor?: unknown } | null | undefined)?.editor
  return { editor: isEditorId(editor) ? editor : DEFAULT_SETTINGS.editor }
}

export type PeekCommand =
  | { kind: 'show' }
  | { kind: 'editor'; editor: EditorId }
  | { kind: 'error'; message: string }

const USAGE = `Usage: /peek editor ${EDITOR_IDS.join('|')}`

export function parseCommand(args: string): PeekCommand {
  const words = args.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return { kind: 'show' }
  if (words[0] !== 'editor') return { kind: 'error', message: USAGE }

  const wanted = words.slice(1).join('').replace(/[^a-z]/g, '')
  const editor = EDITOR_IDS.find(id => id === wanted || EDITORS[id].name.toLowerCase().replace(/\s/g, '') === wanted)
  return editor ? { kind: 'editor', editor } : { kind: 'error', message: USAGE }
}
