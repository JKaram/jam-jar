import type { EditorId, PeekSettings } from '../types'

export type Editor = {
  /** What the button says: "Open in <name>". */
  name: string
  /** The editor's shell command and its "open in a new window" flag. */
  cli: readonly string[]
  /** The macOS app, for `open -a` when the command isn't on PATH. */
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
  // Own keys only: `in` would also accept "constructor", "toString" and the like.
  return typeof value === 'string' && Object.hasOwn(EDITORS, value)
}

/** What the store held, made safe: anything unrecognised falls back to the defaults. */
export function asSettings(saved: unknown): PeekSettings {
  const editor = (saved as { editor?: unknown } | null | undefined)?.editor
  return { editor: isEditorId(editor) ? editor : DEFAULT_SETTINGS.editor }
}

export type PeekCommand =
  | { kind: 'show' }
  | { kind: 'editor'; editor: EditorId }
  | { kind: 'error'; message: string }

const USAGE = `Usage: /peek editor ${EDITOR_IDS.join('|')}`

/** Reads `/peek`'s arguments: nothing, or `editor <id>` (also `editor VS Code`-style names). */
export function parseCommand(args: string): PeekCommand {
  const words = args.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return { kind: 'show' }
  if (words[0] !== 'editor') return { kind: 'error', message: USAGE }

  const wanted = words.slice(1).join('').replace(/[^a-z]/g, '')
  const editor = EDITOR_IDS.find(id => id === wanted || EDITORS[id].name.toLowerCase().replace(/\s/g, '') === wanted)
  return editor ? { kind: 'editor', editor } : { kind: 'error', message: USAGE }
}
