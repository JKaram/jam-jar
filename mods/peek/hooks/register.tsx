import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { PeekSettings, Worktree } from '../types'
import { DEFAULT_SETTINGS, EDITORS, EDITOR_IDS, asSettings, parseCommand } from './editors'

const COMMAND = 'peek'
const STORE_KEY = 'settings'
export const ICON = '⎇'

const current = atom({ plugin: 'peek', key: 'worktree' } as const, null, { shape: 'worktree-3' })
const settings = atom({ plugin: 'peek', key: 'settings' } as const, DEFAULT_SETTINGS, { shape: 'settings-1' })

const WATCHED_TOOLS = new Set(['Edit', 'Write', 'NotebookEdit', 'Bash', 'Agent'])
const REFRESH_MS = 5000
const AT_WORK = new Set(['pending', 'running', 'waiting'])

function same(a: Worktree | null, b: Worktree | null): boolean {
  if (a === null || b === null) return a === b
  return (
    a.root === b.root &&
    a.branch === b.branch &&
    a.changed === b.changed &&
    a.ahead === b.ahead &&
    a.mainBranch === b.mainBranch &&
    a.agents === b.agents
  )
}

function normalize(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+$/, '')
}

export function baseName(path: string): string {
  return normalize(path).split('/').filter(Boolean).pop() ?? path
}

export function isInside(dir: string, root: string): boolean {
  const d = normalize(dir)
  const r = normalize(root)
  if (d !== r && !d.startsWith(`${r}/`)) return false
  return !d.startsWith(`${r}/.claude/worktrees/`)
}

async function mainRef($: EngineInterface, root: string, mainBranch: string): Promise<string | null> {
  const refs = [`${mainBranch}@{upstream}`, `refs/remotes/origin/${mainBranch}`, mainBranch]
  for (const ref of refs) {
    const found = await $.process
      .run(['git', 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: root })
      .catch(() => null)
    if (found?.exitCode === 0) return ref
  }
  return null
}

async function commitsAhead(
  $: EngineInterface,
  root: string,
  mainBranch: string | null,
): Promise<number | null> {
  const base = mainBranch ? await mainRef($, root, mainBranch) : null
  if (!base) return null

  const counted = await $.process
    .run(['git', 'rev-list', '--count', `${base}..HEAD`], { cwd: root })
    .catch(() => null)
  if (counted?.exitCode !== 0) return null

  const ahead = Number.parseInt(counted.stdout.trim(), 10)
  return Number.isNaN(ahead) ? null : ahead
}

async function agentsInside($: EngineInterface, root: string): Promise<number> {
  const agents = await $.agent.list().catch(() => [])
  return agents.filter(agent => AT_WORK.has(agent.status) && isInside(agent.cwd, root)).length
}

async function look($: EngineInterface): Promise<Worktree | null> {
  const cwd = await $.session.cwd()
  const copy = await $.vcs.detect({ path: cwd }).catch(() => null)
  if (!copy || !copy.mainRoot || copy.mainRoot === copy.root) return null

  const [status, ahead, agents] = await Promise.all([
    $.vcs.status({ path: copy.root }).catch(() => null),
    commitsAhead($, copy.root, copy.defaultBranch),
    agentsInside($, copy.root),
  ])

  return {
    root: copy.root,
    name: baseName(copy.root),
    branch: copy.branch,
    changed: status?.changes ? status.changes.length : null,
    ahead,
    mainBranch: copy.defaultBranch,
    agents,
  }
}

type Watch = {
  isRefreshing: boolean
  isAskedAgain: boolean
  stopTimer: () => void
}

const watches = new Map<string, Watch>()

async function watchOf($: EngineInterface): Promise<Watch | undefined> {
  return watches.get(await $.session.id().catch(() => ''))
}

async function refresh($: EngineInterface, watch: Watch): Promise<void> {
  if (watch.isRefreshing) {
    watch.isAskedAgain = true
    return
  }
  watch.isRefreshing = true
  try {
    do {
      watch.isAskedAgain = false
      const seen = await look($)
      if (!same(await read($, current), seen)) await update($, current, () => seen)
    } while (watch.isAskedAgain)
  } catch {
  } finally {
    watch.isRefreshing = false
  }
}

async function openInEditor($: EngineInterface, root: string): Promise<void> {
  const editor = EDITORS[(await read($, settings)).editor]

  const viaCli = await $.process.run([...editor.cli, root]).catch(() => null)
  if (viaCli?.exitCode === 0) return

  const viaOpen = await $.process.run(['open', '-a', editor.app, root]).catch(() => null)
  if (viaOpen?.exitCode === 0) return

  $.ui.toast(`Couldn't open ${editor.name} at ${root}`)
}

async function saveSettings($: EngineInterface, next: PeekSettings): Promise<void> {
  await update($, settings, () => next)
  await $.store.set(STORE_KEY, next)
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

export type Detail = { short: string; full: string }

export function details(worktree: Worktree): Detail[] {
  const parts: Detail[] = []
  if (worktree.changed !== null) {
    parts.push(
      worktree.changed === 0
        ? { short: 'no changes', full: 'no changed files' }
        : {
            short: count(worktree.changed, 'file', 'files'),
            full: count(worktree.changed, 'changed file', 'changed files'),
          },
    )
  }
  if (worktree.ahead) {
    parts.push({
      short: `${worktree.ahead} ahead`,
      full: `${count(worktree.ahead, 'commit', 'commits')} ahead of ${worktree.mainBranch ?? 'main'}`,
    })
  }
  return parts
}

export function agentsText(worktree: Worktree): Detail | null {
  if (!worktree.agents) return null
  const short = count(worktree.agents, 'agent', 'agents')
  return { short, full: `${short} here` }
}

export function sentence(worktree: Worktree): string {
  const agents = agentsText(worktree)
  return [...details(worktree), ...(agents ? [agents] : [])].map(d => d.full).join(' · ')
}

const HOVER_SCOPE = 'peek-details'
const HINT_GAP = '   '
const MIN_HINT = 12

export function estimatedWidth(row: {
  title: string
  shortText: string
  agents: string | null
  buttonLabel: string
}): number {
  const agents = row.agents ? ` · ● ${row.agents}`.length : 0
  return row.title.length + row.shortText.length + agents + 1 + row.buttonLabel.length + 4
}

export function fitSentence(full: string, room: number): string | null {
  const whole = `${HINT_GAP}${full}`
  if (whole.length <= room) return whole
  if (room < HINT_GAP.length + MIN_HINT) return null
  return `${whole.slice(0, room - 1).trimEnd()}…`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({
      name: COMMAND,
      description: 'Show or change which editor peek opens worktrees in',
      argumentHint: `[editor ${EDITOR_IDS.join('|')}]`,
    })
    const saved = asSettings(await $.store.get(STORE_KEY).catch(() => null))
    await update($, settings, () => saved)

    const id = await $.session.id().catch(() => '')
    watches.get(id)?.stopTimer()
    const watch: Watch = { isRefreshing: false, isAskedAgain: false, stopTimer: () => undefined }
    watches.set(id, watch)
    await refresh($, watch)
    const timer = $.clock.every(REFRESH_MS, () => void refresh($, watch))
    watch.stopTimer = () => timer.cancel()
    return started
  })

  on('session.end', async ($, e, next) => {
    const id = await $.session.id().catch(() => '')
    watches.get(id)?.stopTimer()
    watches.delete(id)
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const result = await next(e)
    if (!e.agentId && WATCHED_TOOLS.has(e.tool)) {
      const watch = await watchOf($)
      if (watch) void refresh($, watch)
    }
    return result
  }).catch(($, e, next) => next(e))

  on('command.run', { command: COMMAND }, async ($, e) => {
    const cmd = parseCommand(e.args)

    if (cmd.kind === 'error') return { text: cmd.message, isTextDisplayOnly: true }

    if (cmd.kind === 'show') {
      const { editor } = await read($, settings)
      const choices = EDITOR_IDS.map(id => (id === editor ? `${id} (current)` : id)).join(', ')
      return {
        text: `peek opens worktrees in ${EDITORS[editor].name}. Change it with /peek editor <${EDITOR_IDS.join('|')}>. Choices: ${choices}.`,
        isTextDisplayOnly: true,
      }
    }

    await saveSettings($, { editor: cmd.editor })
    const text = `peek now opens worktrees in ${EDITORS[cmd.editor].name}.`
    $.ui.toast(text)
    return { text, isTextDisplayOnly: true }
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (!e.agentId) {
      const watch = await watchOf($).catch(() => undefined)
      if (watch) void refresh($, watch)
    }
    return done
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    const worktree = await read($, current)
    if (!worktree) return next(e)

    const elements = $.ui.resolve(e)
    const { Box, Button, Text } = elements
    const editor = EDITORS[(await read($, settings)).editor]
    const parts = details(worktree)
    const agents = agentsText(worktree)
    const full = sentence(worktree)

    const agentsPart = !agents ? null : 'Client' in elements ? (
      <elements.Client key="agents" module="./pulse.tsx" props={{ text: agents.short }} />
    ) : (
      <Text color="claude">● {agents.short}</Text>
    )
    const hasDetails = parts.length > 0 || agentsPart !== null

    const title = `${ICON} ${worktree.name}${worktree.branch ? ` (${worktree.branch})` : ''}`
    const shortText = parts.length ? ` · ${parts.map(p => p.short).join(' · ')}` : ''
    const label = `Open in ${editor.name}`
    const rowWidth = estimatedWidth({
      title,
      shortText,
      agents: agents?.short ?? null,
      buttonLabel: label,
    })
    const hint = fitSentence(full, e.props.bodyColumns - rowWidth)

    return (
      <Box flexDirection="row">
        <Box flexDirection="row">
          <Text dimColor>{title}</Text>
          {hasDetails ? (
            <Box flexDirection="row" hover={{ scope: HOVER_SCOPE }}>
              <Text dimColor hover={{ scope: HOVER_SCOPE, dimColor: false }}>
                {shortText}
              </Text>
              {agentsPart ? <Text dimColor> · </Text> : null}
              {agentsPart}
            </Box>
          ) : null}
          <Text> </Text>
          <Button
            key="open"
            label={label}
            variant="secondary"
            dimColor
            onPress={() => openInEditor($, worktree.root)}
          />
          {hasDetails && hint ? (
            <Box
              position="absolute"
              right={-hint.length}
              width={hint.length}
              display="none"
              hover={{ scope: HOVER_SCOPE, display: 'flex' }}
            >
              <Text dimColor italic>
                {hint}
              </Text>
            </Box>
          ) : null}
        </Box>
      </Box>
    )
  })
}
