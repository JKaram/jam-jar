import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { PeekSettings, Worktree } from '../types'
import { DEFAULT_SETTINGS, EDITORS, EDITOR_IDS, asSettings, parseCommand } from './editors'

const COMMAND = 'peek'
const STORE_KEY = 'settings'
// The branch symbol: one column wide, drawn gray with the rest of the row, in any font.
export const ICON = '⎇'

// What the row shows. Bump the shape tag when Worktree's fields change.
const current = atom({ plugin: 'peek', key: 'worktree' } as const, null, { shape: 'worktree-3' })
// The person's choices, kept across sessions in $.store and mirrored here for drawing.
const settings = atom({ plugin: 'peek', key: 'settings' } as const, DEFAULT_SETTINGS, { shape: 'settings-1' })

// Tools that can change files, or start an agent that might.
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

function isInside(dir: string, root: string): boolean {
  const base = root.endsWith('/') ? root : `${root}/`
  if (dir !== root && !dir.startsWith(base)) return false
  // An agent in a worktree of its own nested under this one isn't working here.
  return !dir.startsWith(`${base}.claude/worktrees/`)
}

/** What to compare against: the remote's copy of the main branch (worktrees start from it), else the local one. */
async function mainRef(
  $: EngineInterface,
  root: string,
  mainBranch: string,
  remote: string | null,
): Promise<string | null> {
  const refs = remote ? [`${remote}/${mainBranch}`, mainBranch] : [mainBranch]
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
  remote: string | null,
): Promise<number | null> {
  const base = mainBranch ? await mainRef($, root, mainBranch, remote) : null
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
  // A linked worktree has its main checkout somewhere else.
  if (!copy || !copy.mainRoot || copy.mainRoot === copy.root) return null

  const [status, ahead, agents] = await Promise.all([
    $.vcs.status({ path: copy.root }).catch(() => null),
    commitsAhead($, copy.root, copy.defaultBranch, copy.remote),
    agentsInside($, copy.root),
  ])

  return {
    root: copy.root,
    name: copy.root.split('/').filter(Boolean).pop() ?? copy.root,
    branch: copy.branch,
    changed: status?.changes ? status.changes.length : null,
    ahead,
    mainBranch: copy.defaultBranch,
    agents,
  }
}

// One refresh at a time: a request that comes in meanwhile runs once after it,
// so a slower, older look can never land after a newer one.
let isRefreshing = false
let isAskedAgain = false

/** Rereads the worktree and stores what changed. Never throws. */
async function refresh($: EngineInterface): Promise<void> {
  if (isRefreshing) {
    isAskedAgain = true
    return
  }
  isRefreshing = true
  try {
    do {
      isAskedAgain = false
      const seen = await look($)
      // Only write when something moved, so the prompt doesn't redraw every tick.
      if (!same(await read($, current), seen)) await update($, current, () => seen)
    } while (isAskedAgain)
  } catch {
    // Leave the row as it was; the next refresh tries again.
  } finally {
    isRefreshing = false
  }
}

let stopTimer: (() => void) | null = null

async function openInEditor($: EngineInterface, root: string): Promise<void> {
  const editor = EDITORS[(await read($, settings)).editor]

  const viaCli = await $.process.run([...editor.cli, root]).catch(() => null)
  if (viaCli?.exitCode === 0) return

  // The editor's command isn't on PATH: fall back to macOS's open.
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

/** One fact about the worktree, as the row shows it and as hovering spells it out. */
export type Detail = { short: string; full: string }

/** The parts after the name, e.g. { short: "3 files", full: "3 changed files" }, { short: "2 ahead", ... }. */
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

/** { short: "2 agents", full: "2 agents here" }, or null when none are at work. */
export function agentsText(worktree: Worktree): Detail | null {
  if (!worktree.agents) return null
  const short = count(worktree.agents, 'agent', 'agents')
  return { short, full: `${short} here` }
}

/** The whole sentence hovering reveals, e.g. "3 changed files · 2 commits ahead of main · 1 agent here". */
export function sentence(worktree: Worktree): string {
  const agents = agentsText(worktree)
  return [...details(worktree), ...(agents ? [agents] : [])].map(d => d.full).join(' · ')
}

// The hover group the short details light up, revealing the sentence.
const HOVER_SCOPE = 'peek-details'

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
    await refresh($)
    // Catches what happens outside Claude's tool calls: edits in VS Code, commits, agents finishing.
    // One timer only, even when session.start runs again (a reload, /clear, a resume).
    stopTimer?.()
    const timer = $.clock.every(REFRESH_MS, () => void refresh($))
    stopTimer = () => timer.cancel()
    return started
  })

  // Never get in the way of a tool call: its result goes back at once and the
  // row catches up in the background. The .catch hands back the settled result
  // (it doesn't run the tool again) should anything here throw.
  on('tool.call', async ($, e, next) => {
    const result = await next(e)
    if (WATCHED_TOOLS.has(e.tool)) void refresh($)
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
    void refresh($)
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

    // The pulse runs in the terminal itself; surfaces without Client (VS Code,
    // mobile) get the same words, still.
    const agentsPart = !agents ? null : 'Client' in elements ? (
      <elements.Client key="agents" module="./pulse.tsx" props={{ text: agents.short }} />
    ) : (
      <Text color="claude">● {agents.short}</Text>
    )
    const hasDetails = parts.length > 0 || agentsPart !== null

    return (
      <Box flexDirection="row">
        {/* Sized to what it holds, so the sentence can sit just past its right edge. */}
        <Box flexDirection="row">
          <Text dimColor>
            {ICON} {worktree.name}
            {worktree.branch ? ` (${worktree.branch})` : ''}
          </Text>
          {hasDetails ? (
            // Hovering the short details lights the group and reveals the sentence.
            <Box flexDirection="row" hover={{ scope: HOVER_SCOPE }}>
              <Text dimColor hover={{ scope: HOVER_SCOPE, dimColor: false }}>
                {parts.length ? ` · ${parts.map(p => p.short).join(' · ')}` : ''}
              </Text>
              {agentsPart ? <Text dimColor> · </Text> : null}
              {agentsPart}
            </Box>
          ) : null}
          <Text> </Text>
          {/* Gray at rest, full strength under the pointer: a secondary control. */}
          <Button
            key="open"
            label={`Open in ${editor.name}`}
            variant="secondary"
            dimColor
            onPress={() => openInEditor($, worktree.root)}
          />
          {hasDetails ? (
            // Out of the flow, just past the button: showing it moves nothing.
            <Box
              position="absolute"
              right={-(full.length + 3)}
              width={full.length + 3}
              display="none"
              hover={{ scope: HOVER_SCOPE, display: 'flex' }}
            >
              <Text dimColor italic>
                {'   '}
                {full}
              </Text>
            </Box>
          ) : null}
        </Box>
      </Box>
    )
  })
}
