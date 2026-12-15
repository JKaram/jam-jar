import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Worktree } from '../types'

// What the row shows. Bump the shape tag when Worktree's fields change.
const current = atom({ plugin: 'peek', key: 'worktree' } as const, null, { shape: 'worktree-2' })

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
    a.agents === b.agents
  )
}

function isInside(dir: string, root: string): boolean {
  return dir === root || dir.startsWith(root.endsWith('/') ? root : `${root}/`)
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
    agents,
  }
}

async function refresh($: EngineInterface): Promise<void> {
  const seen = await look($)
  // Only write when something moved, so the prompt doesn't redraw every tick.
  if (!same(await read($, current), seen)) await update($, current, () => seen)
}

async function openInVSCode($: EngineInterface, root: string): Promise<void> {
  const viaCli = await $.process.run(['code', '--new-window', root]).catch(() => null)
  if (viaCli?.exitCode === 0) return

  // `code` isn't on PATH: fall back to macOS's open.
  const viaOpen = await $.process.run(['open', '-a', 'Visual Studio Code', root]).catch(() => null)
  if (viaOpen?.exitCode === 0) return

  $.ui.toast(`Couldn't open VS Code at ${root}`)
}

/** The parts after the name, e.g. ["● 3 changed", "↑2", "2 agents here"]. */
export function details(worktree: Worktree): string[] {
  const parts: string[] = []
  if (worktree.changed !== null) {
    parts.push(worktree.changed === 0 ? 'clean' : `● ${worktree.changed} changed`)
  }
  if (worktree.ahead) parts.push(`↑${worktree.ahead}`)
  if (worktree.agents) parts.push(worktree.agents === 1 ? '1 agent here' : `${worktree.agents} agents here`)
  return parts
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await refresh($)
    // Catches what happens outside Claude's tool calls: edits in VS Code, commits, agents finishing.
    $.clock.every(REFRESH_MS, () => void refresh($))
    return started
  })

  // Never get in the way of a tool call: if the refresh fails, the call's result stands.
  on('tool.call', async ($, e, next) => {
    const result = await next(e)
    if (WATCHED_TOOLS.has(e.tool)) await refresh($).catch(() => undefined)
    return result
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    await refresh($)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    const worktree = await read($, current)
    if (!worktree) return next(e)

    const { Box, Button, Text } = $.ui.resolve(e)
    const parts = details(worktree)

    return (
      <Box>
        <Text dimColor>
          ⎇ {worktree.name}
          {worktree.branch ? ` (${worktree.branch})` : ''}
        </Text>
        <Text color={worktree.changed ? 'yellow' : undefined} dimColor={!worktree.changed}>
          {parts.length ? ` · ${parts.join(' · ')}` : ''}{' '}
        </Text>
        <Button key="open" label="Open in VS Code" onPress={() => openInVSCode($, worktree.root)} />
      </Box>
    )
  })
}
