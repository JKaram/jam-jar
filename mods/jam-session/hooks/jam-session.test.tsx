import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const RIFF =
  'ok so I want a signup page, or maybe login first, and it should use our colours, no wait, the new colours, ' +
  'and basically just make it nice, you know, and it needs to send a welcome email when someone signs up, ' +
  'and the button should say join, or get started, whatever sounds better, and it should work on phones too ' +
  'because most people will use it there, and please keep it simple'

const ANALYSIS = {
  task: 'Build the signup page.',
  contradictions: [{ a: 'signup page', b: 'login first' }],
  filler: ['ok so', 'basically', 'you know'],
  fillerWords: 7,
  questions: [{ question: 'Which comes first?', header: 'Page', options: ['Signup', 'Login'] }],
  isInTune: false,
}

const ARRANGED =
  'Task: Build the signup page.\nWhy: none stated\nConstraints: New colours. Welcome email. Works on phones.\nDone when: A user can sign up.'

const USAGE = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

const composer = (text: string) => ({
  text,
  wait: false,
  origin: { kind: 'composer' as const },
})

type World = { filled: string[]; asked: string[]; models: string[]; toasts: string[] }

/** The engine beneath the plugin: settings, the box, the dialog and the model. */
const world = (
  on: On,
  opts: { enabled?: boolean; pick?: string; modelFails?: boolean; inTune?: boolean } = {},
): World => {
  const w: World = { filled: [], asked: [], models: [], toasts: [] }
  mock.store(on, { settings: { enabled: opts.enabled ?? true, words: 60, model: 'haiku' } })
  mock.clock(on)
  on('command.register', () => ({ value: { command: 'jamsession' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('prompt.fill', (_, e) => {
    w.filled.push(e.text)

    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('prompt.read', () => ({ value: { text: w.filled.at(-1) ?? '', cursor: 0 } }))
  on('ui.toast', (_, e) => {
    w.toasts.push(String(e.text))

    return { value: undefined }
  })
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => {
    const question = String(e.questions?.[0]?.question ?? '')
    w.asked.push(question)
    const answer = question.includes('riff') ? (opts.pick ?? 'Arrange it') : 'Signup'

    return { result: { questions: e.questions, answers: { [question]: answer } } }
  })
  on('model.complete', (_, e) => {
    w.models.push(String(e.model))
    if (opts.modelFails) {
      return { value: { isAnswered: false, reason: 'empty-reply' as const, usage: USAGE } }
    }
    const isAnalyze = e.schema !== undefined
    const text = isAnalyze
      ? JSON.stringify(
          opts.inTune
            ? { ...ANALYSIS, contradictions: [], questions: [], isInTune: true }
            : ANALYSIS,
        )
      : ARRANGED

    return { value: { isAnswered: true as const, text, usage: USAGE } }
  })

  return w
}

const start = ($: Engine) =>
  $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

test('off: a long prompt passes straight through', async ($, on) => {
  const w = world(on, { enabled: false })
  await start($)
  const r = await $.prompt.submit(composer(RIFF))

  expect(r.text).toBe(RIFF)
  expect(w.asked).toHaveLength(0)
})

test('on: a short prompt passes straight through', async ($, on) => {
  const w = world(on)
  await start($)
  const r = await $.prompt.submit(composer('Fix the typo in the signup button'))

  expect(r.text).toBe('Fix the typo in the signup button')
  expect(w.asked).toHaveLength(0)
})

test('on: "Send as is" sends the riff untouched, with no model call', async ($, on) => {
  const w = world(on, { pick: 'Send as is' })
  await start($)
  const r = await $.prompt.submit(composer(RIFF))

  expect(r.text).toBe(RIFF)
  expect(w.asked).toHaveLength(1)
  expect(w.models).toHaveLength(0)
})

test('on: "Arrange it" asks, calls Haiku twice and fills the box', async ($, on) => {
  const w = world(on)
  await start($)
  const r = await $.prompt.submit(composer(RIFF))

  expect(r.drop).toBeDefined()
  expect(w.asked).toEqual([expect.stringContaining('riff'), 'Which comes first?'])
  expect(w.models).toEqual(['haiku', 'haiku'])
  expect(w.filled.at(-1)).toBe(ARRANGED)

  // The reviewed prompt goes through on the next Enter, uncaught.
  const sent = await $.prompt.submit(composer(ARRANGED + ' and add a terms checkbox to the form please'))
  expect(sent.text).toStartWith('Task:')
  expect(w.asked).toHaveLength(2)
})

test('a model failure puts the riff back in the box', async ($, on) => {
  const w = world(on, { modelFails: true })
  await start($)
  const r = await $.prompt.submit(composer(RIFF))

  expect(r.drop).toBeDefined()
  expect(w.filled.at(-1)).toBe(RIFF)
  expect(w.toasts.some(t => t.includes('back'))).toBe(true)

  // And Enter now sends it as is.
  const again = await $.prompt.submit(composer(RIFF))
  expect(again.text).toBe(RIFF)
})

test('already in tune: sent as written after one call', async ($, on) => {
  const w = world(on, { inTune: true })
  await start($)
  const r = await $.prompt.submit(composer(RIFF))

  expect(r.text).toBe(RIFF)
  expect(w.models).toHaveLength(1)
})

test('the band shows while on, and pause turns it off', async ($, on) => {
  world(on)
  await start($)
  const ui = await $.ui.mount({
    plugin: 'jam-session',
    component: 'AbovePrompt',
    surface: 'terminal',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 2, bodyColumns: 100, scroll: { offset: 0, bodyRows: 2 }, view: {} },
  })

  expect((await ui.find({ type: 'Text', text: /listening for riffs over 60 words/ }))?.text).toBeDefined()
  await $.ui.press({ plugin: 'jam-session', key: 'pause' })
  expect(await ui.find({ type: 'Text', text: /listening/ })).toBeUndefined()
  await ui.unmount()
})
