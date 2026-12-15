import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { AgentInfo, AgentStatus, On, ProcessRunResult } from 'claude-code'

import { asSettings } from './editors'
import { baseName, fitSentence, isInside } from './register'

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
    bodyColumns: 200,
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
  opts: {
    cwd?: string
    mainRoot?: string
    changes?: number
    ahead?: string
    agents?: Agent[]
    gitFails?: boolean
    /** What the store holds from an earlier session, e.g. { settings: { editor: 'zed' } }. */
    stored?: Record<string, unknown>
  } = {},
) {
  mock.store(on, opts.stored ?? {})
  on('command.register', () => ({ value: { command: 'peek' } }))
  // Tests may change these between refreshes.
  const state = {
    changes: opts.changes ?? 0,
    gitFails: opts.gitFails ?? false,
    // First look at every process the mod runs; return nothing to leave it to git's answers.
    run: (_argv: readonly string[]): { value: ProcessRunResult } | undefined => undefined,
  }
  const root = opts.cwd ?? ROOT
  const clock = mock.clock(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => ({ value: root }))
  on('session.id', () => ({ value: 'session-1' }))
  on('vcs.detect', () => ({
    vcs: 'git',
    root,
    mainRoot: opts.mainRoot ?? '/repo',
    revision: 'abc123',
    branch: 'worktree-feature',
    defaultBranch: 'main',
    // What git reports: the remote's URL, not its name.
    remote: 'https://github.com/example/repo.git',
  }))
  on('vcs.status', () =>
    state.gitFails
      ? { unknown: 'not a repository' }
      : {
          changes: Array.from({ length: state.changes }, (_, i) => ({
            path: `f${i}.ts`,
            state: 'modified' as const,
          })),
          unpublished: 0,
        },
  )
  on('process.run', (_, e) => {
    const custom = state.run(e.argv)
    if (custom) return custom
    const [, verb] = e.argv
    if (verb === 'rev-parse') return ran(0, 'abc123\n')
    if (verb === 'rev-list') return state.gitFails ? ran(1) : ran(0, `${opts.ahead ?? '0'}\n`)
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
  return { state, clock }
}

/**
 * The row's own words as it rests, the sentence hovering reveals (it's drawn hidden,
 * after three spaces), and what its pulse draws (empty when there's no pulse).
 */
async function row($: Engine): Promise<{ text: string; sentence: string; pulse: string }> {
  const ui = await $.ui.mount(ABOVE_PROMPT)
  const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
  const hasPulse = (await ui.findAll({ type: 'Client', key: 'agents' })).length > 0
  const pulse = hasPulse ? await ui.findAll({ type: 'Text', in: 'agents' }) : []
  await ui.unmount()
  const isSentence = (t: string) => t.startsWith('   ') && t.trim() !== ''
  return {
    text: texts.filter(t => !isSentence(t)).join(''),
    sentence: texts.filter(isSentence).join('').trim(),
    pulse: pulse.map(t => t.text).join(''),
  }
}

async function rowText($: Engine): Promise<string> {
  return (await row($)).text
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

  const { text, sentence, pulse } = await row($)
  expect(text).toBe('⎇ feature (worktree-feature) · 3 files · 2 ahead ·  ')
  expect(pulse).toContain('2 agents')
  expect(sentence).toBe('3 changed files · 2 commits ahead of main · 2 agents here')
})

test('the agents dot pulses, and holds still when motion is reduced', async ($, on) => {
  world(on, { agents: [{ status: 'running', cwd: ROOT }] })
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(ABOVE_PROMPT)
  const dot = async () => (await ui.findAll({ type: 'Text', in: 'agents' }))[0]?.text
  const frames = new Set<string | undefined>()
  for (let i = 0; i < 5; i++) {
    frames.add(await dot())
    await ui.advance(180)
  }
  expect(frames.size).toBeGreaterThan(1)

  await ui.setMotionReduced(true)
  const still = await dot()
  await ui.advance(720)
  expect(await dot()).toBe(still)
  expect(still).toBe('●')
  await ui.unmount()
})

test('a clean worktree level with main says only that', async ($, on) => {
  world(on)
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })

  const { text, sentence } = await row($)
  expect(text).toBe('⎇ feature (worktree-feature) · no changes ')
  expect(sentence).toBe('no changed files')
})

test('one file and one commit read in the singular', async ($, on) => {
  world(on, { changes: 1, ahead: '1' })
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })

  const { text, sentence } = await row($)
  expect(text).toBe('⎇ feature (worktree-feature) · 1 file · 1 ahead ')
  expect(sentence).toBe('1 changed file · 1 commit ahead of main')
})

test('one agent is counted in the singular', async ($, on) => {
  world(on, { agents: [{ status: 'running', cwd: ROOT }] })
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })

  expect((await row($)).pulse).toContain('1 agent')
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

const START = { cwd: ROOT, surface: 'terminal', isInteractive: true } as const

test('Open in VS Code falls back to open -a, and toasts when both fail', async ($, on) => {
  const { state } = world(on)
  const runs: string[][] = []
  const toasts: string[] = []
  let codeExit = 1
  let openExit = 0
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  state.run = argv => {
    if (argv[0] === 'code') {
      runs.push([...argv])
      return ran(codeExit)
    }
    if (argv[0] === 'open') {
      runs.push([...argv])
      return ran(openExit)
    }
    return undefined
  }
  await $.session.start(START)

  const ui = await $.ui.mount(ABOVE_PROMPT)
  await ui.press({ key: 'open' })
  expect(runs).toEqual([
    ['code', '--new-window', ROOT],
    ['open', '-a', 'Visual Studio Code', ROOT],
  ])
  expect(toasts).toEqual([])

  openExit = 1
  runs.length = 0
  await ui.press({ key: 'open' })
  expect(runs.length).toBe(2)
  expect(toasts).toEqual([`Couldn't open VS Code at ${ROOT}`])
  await ui.unmount()
})

test('when git fails the row is just the name and branch', async ($, on) => {
  world(on, { gitFails: true })
  await $.session.start(START)

  expect(await rowText($)).toBe('⎇ feature (worktree-feature) ')
})

test('edits refresh the row; reads do not', async ($, on) => {
  const { state, clock } = world(on, { changes: 1 })
  on('tool.call', () => ({ result: 'ok' }))
  await $.session.start(START)
  expect(await rowText($)).toContain('· 1 file ')

  state.changes = 4
  await $.tool.call({ tool: 'Read', file_path: '/repo/a.ts' })
  await clock.settle()
  expect(await rowText($)).toContain('· 1 file ')

  await $.tool.call({ tool: 'Edit', file_path: '/repo/a.ts', old_string: 'a', new_string: 'b' })
  await clock.settle()
  expect(await rowText($)).toContain('· 4 files')
})

test('the row catches up every 5 seconds', async ($, on) => {
  const { state, clock } = world(on, { changes: 1 })
  await $.session.start(START)
  expect(await rowText($)).toContain('· 1 file ')

  state.changes = 2
  await clock.advance(4000)
  expect(await rowText($)).toContain('· 1 file ')
  await clock.advance(1000)
  expect(await rowText($)).toContain('· 2 files')
})

test('while a survey is up the mod draws nothing of its own', async ($, on) => {
  world(on, { changes: 3 })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start(START)

  const ui = await $.ui.mount({ ...ABOVE_PROMPT, props: { ...ABOVE_PROMPT.props, hasSurvey: true } })
  const text = (await ui.findAll({ type: 'Text' })).map(t => t.text).join('')
  await ui.unmount()
  expect(text).toBe('engine')
})

/** Runs `/peek <args>` as if typed at the prompt. */
const peek = ($: Engine, args: string) =>
  $.command.run({
    command: 'peek',
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 120 },
  })

test('/peek editor zed switches the button to Zed and remembers it', async ($, on) => {
  const { state } = world(on)
  const runs: string[][] = []
  on('ui.toast', () => ({ value: undefined }))
  state.run = argv => {
    if (argv[0] === 'zed') {
      runs.push([...argv])
      return ran(0)
    }
    return undefined
  }
  await $.session.start(START)

  const answer = await peek($, 'editor zed')
  expect(answer.text).toContain('Zed')

  const ui = await $.ui.mount(ABOVE_PROMPT)
  expect((await ui.find({ type: 'Button', key: 'open' }))?.text).toBe('Open in Zed')
  await ui.press({ key: 'open' })
  expect(runs).toEqual([['zed', '--new', ROOT]])
  await ui.unmount()
})

test('a saved editor is used from the start of the next session', async ($, on) => {
  world(on, { stored: { settings: { editor: 'cursor' } } })
  await $.session.start(START)

  const ui = await $.ui.mount(ABOVE_PROMPT)
  expect((await ui.find({ type: 'Button', key: 'open' }))?.text).toBe('Open in Cursor')
  await ui.unmount()
})

test('/peek explains itself, and refuses an editor it does not know', async ($, on) => {
  // A value it can't read falls back to VS Code.
  world(on, { stored: { settings: { editor: 'nano' } } })
  await $.session.start(START)

  const shown = await peek($, '')
  expect(shown.text).toContain('VS Code')
  expect(shown.text).toContain('/peek editor')

  const refused = await peek($, 'editor notepad')
  expect(refused.text).toContain('Usage: /peek editor vscode|cursor|zed')

  const ui = await $.ui.mount(ABOVE_PROMPT)
  expect((await ui.find({ type: 'Button', key: 'open' }))?.text).toBe('Open in VS Code')
  await ui.unmount()
})

test('in a narrow band the sentence is cut to fit, or left out', async ($, on) => {
  world(on, { changes: 3, ahead: '2' })
  await $.session.start(START)

  const narrow = async (bodyColumns: number) => {
    const ui = await $.ui.mount({ ...ABOVE_PROMPT, props: { ...ABOVE_PROMPT.props, bodyColumns } })
    const texts = (await ui.findAll({ type: 'Text' })).map(t => t.text)
    await ui.unmount()
    return texts.find(t => t.startsWith('   '))
  }
  // The row takes about 68 columns here; 90 leaves room for part of the sentence.
  const cut = await narrow(90)
  expect(cut?.endsWith('…')).toBe(true)
  expect((cut ?? '').length).toBeLessThanOrEqual(90 - 68)
  // 75 leaves too little to be worth drawing.
  expect(await narrow(75)).toBeUndefined()
})

test('fitSentence keeps the whole sentence when it fits', () => {
  expect(fitSentence('3 changed files', 40)).toBe('   3 changed files')
  expect(fitSentence('3 changed files · 2 commits ahead of main', 20)).toBe('   3 changed files…')
  expect(fitSentence('3 changed files', 10)).toBeNull()
})

test('ahead is counted against the main branch upstream, not a URL', async ($, on) => {
  const { state } = world(on, { ahead: '2' })
  const counted: string[] = []
  state.run = argv => {
    if (argv[1] === 'rev-list') counted.push(argv[3] ?? '')
    return undefined
  }
  await $.session.start(START)

  expect(counted[0]).toBe('main@{upstream}..HEAD')
})

test("a subagent's tool calls don't refresh the row", async ($, on) => {
  const { state, clock } = world(on, { changes: 1 })
  on('tool.call', () => ({ result: 'ok' }))
  await $.session.start(START)

  state.changes = 4
  await $.tool.call({ tool: 'Edit', file_path: '/repo/a.ts', old_string: 'a', new_string: 'b', agentId: 'sub-1' })
  await clock.settle()
  expect(await rowText($)).toContain('· 1 file ')

  await $.tool.call({ tool: 'Edit', file_path: '/repo/a.ts', old_string: 'a', new_string: 'b' })
  await clock.settle()
  expect(await rowText($)).toContain('· 4 files')
})

test('Windows paths are named and matched like POSIX ones', () => {
  const root = 'C:\\repo\\.claude\\worktrees\\feat'
  expect(baseName(root)).toBe('feat')
  expect(isInside('C:\\repo\\.claude\\worktrees\\feat\\src', root)).toBe(true)
  expect(isInside('C:\\repo\\.claude\\worktrees\\feat\\.claude\\worktrees\\agent-x', root)).toBe(false)
  expect(isInside('C:\\repo\\.claude\\worktrees\\feat-other', root)).toBe(false)
})

test('a stored editor named after an Object method falls back to VS Code', () => {
  expect(asSettings({ editor: 'constructor' })).toEqual({ editor: 'vscode' })
  expect(asSettings({ editor: 'toString' })).toEqual({ editor: 'vscode' })
  expect(asSettings({ editor: 'zed' })).toEqual({ editor: 'zed' })
})
