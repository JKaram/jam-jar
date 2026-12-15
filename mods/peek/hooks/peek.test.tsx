import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { AgentInfo, AgentStatus, On, ProcessRunResult } from 'claude-code'

const ROOT = '/repo/.claude/worktrees/feature'

const ABOVE_PROMPT = {
  plugin: 'peek',
  component: 'AbovePrompt',
  requestId: 'above-prompt',
  surface: 'terminal',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 4,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 4 },
    view: {},
  },
} as const

type Agent = { status: AgentStatus; cwd: string }

const ran = (exitCode: number, stdout = ''): { value: ProcessRunResult } => ({
  value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
})

/** The engine beneath the mod: a session in a worktree, git, and the agent list. */
function world(
  on: On,
  opts: { cwd?: string; mainRoot?: string; changes?: number; ahead?: string; agents?: Agent[] } = {},
) {
  const root = opts.cwd ?? ROOT
  mock.clock(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: root }))
  on('vcs.detect', () => ({
    vcs: 'git',
    root,
    mainRoot: opts.mainRoot ?? '/repo',
    revision: 'abc123',
    branch: 'worktree-feature',
    defaultBranch: 'main',
    remote: 'origin',
  }))
  on('vcs.status', () => ({
    changes: Array.from({ length: opts.changes ?? 0 }, (_, i) => ({ path: `f${i}.ts`, state: 'modified' as const })),
    unpublished: 0,
  }))
  on('process.run', (_, e) => {
    const [, verb] = e.argv
    if (verb === 'rev-parse') return ran(0, 'abc123\n')
    if (verb === 'rev-list') return ran(0, `${opts.ahead ?? '0'}\n`)
    return ran(1)
  })
  on('agent.list', () => ({
    value: (opts.agents ?? []).map(
      (a, i): AgentInfo => ({
        id: `a${i}`,
        description: 'work',
        type: 'general-purpose',
        kind: 'local_agent',
        taskStatus: 'running',
        label: 'work',
        startTime: 0,
        tokenCount: 0,
        tokenSamples: [],
        hasRow: false,
        ...a,
      }),
    ),
  }))
}

async function rowText($: Engine): Promise<string> {
  const ui = await $.ui.mount(ABOVE_PROMPT)
  const texts = await ui.findAll({ type: 'Text' })
  await ui.unmount()
  return texts.map(t => t.text).join('')
}

test('a worktree shows its changes, commits ahead and agents at work', async ($, on) => {
  world(on, {
    changes: 3,
    ahead: '2',
    agents: [
      { status: 'running', cwd: ROOT },
      { status: 'waiting', cwd: `${ROOT}/src` },
      { status: 'completed', cwd: ROOT },
      { status: 'running', cwd: '/repo' },
      { status: 'running', cwd: `${ROOT}-other` },
      // In a worktree of its own nested under this one: not here.
      { status: 'running', cwd: `${ROOT}/.claude/worktrees/agent-x` },
    ],
  })
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })

  expect(await rowText($)).toBe('⎇ feature (worktree-feature) · ● 3 changed · ↑2 · 2 agents here ')
})

test('a clean worktree level with main says only that', async ($, on) => {
  world(on)
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })

  expect(await rowText($)).toBe('⎇ feature (worktree-feature) · clean ')
})

test('one agent is counted in the singular', async ($, on) => {
  world(on, { agents: [{ status: 'running', cwd: ROOT }] })
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })

  expect(await rowText($)).toContain('· 1 agent here')
})

test('the main checkout draws no row', async ($, on) => {
  world(on, { cwd: '/repo', mainRoot: '/repo' })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })

  expect(await rowText($)).toBe('engine')
})
