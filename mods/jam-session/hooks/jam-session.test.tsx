import { expect, mock, test } from 'claude-code/testing'
import type { Engine, EngineCall, MockClock } from 'claude-code/testing'
import type { On } from 'claude-code'

import { ANALYZE_SCHEMA, ARRANGE_SYSTEM, parseAnalysis } from './arrange'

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

type World = {
  filled: string[]
  asked: string[]
  models: string[]
  toasts: string[]
  options: string[][]
  prompts: string[]
  box: { text: string }
  clock: MockClock
}

/** The engine beneath the plugin: settings, the box, the dialog and the model. */
const world = (
  on: On,
  opts: { enabled?: boolean; auto?: boolean; pick?: string; answer?: string; modelFails?: boolean; inTune?: boolean; arranged?: string } = {},
): World => {
  mock.store(on, { settings: { enabled: opts.enabled ?? true, auto: opts.auto ?? false, words: 60, model: 'haiku' } })
  const w: World = { filled: [], asked: [], models: [], toasts: [], options: [], prompts: [], box: { text: '' }, clock: mock.clock(on) }
  on('command.register', () => ({ value: { command: 'jamsession' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  // Enter empties the box; a prompt that gets through is sent.
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('prompt.fill', (_, e) => {
    w.filled.push(e.text)
    w.box.text = e.mode === 'replace' ? e.text : w.box.text + e.text

    return { isFilled: true, text: w.box.text, cursor: w.box.text.length }
  })
  on('prompt.read', () => ({ value: { text: w.box.text, cursor: 0 } }))
  on('ui.toast', (_, e) => {
    w.toasts.push(String(e.text))

    return { value: undefined }
  })
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => {
    const question = String(e.questions?.[0]?.question ?? '')
    w.asked.push(question)
    w.options.push((e.questions?.[0]?.options ?? []).map(o => String(o.label)))
    const answer = question.includes('riff') ? (opts.pick ?? 'Arrange it') : (opts.answer ?? 'Signup')

    return { result: { questions: e.questions, answers: { [question]: answer } } }
  })
  on('model.complete', (_, e) => {
    w.models.push(String(e.model))
    w.prompts.push(String(e.prompt))
    if (opts.modelFails) {
      return { value: { isAnswered: false, reason: 'empty-reply' as const, usage: USAGE } }
    }
    const isAnalyze = e.schema !== undefined
    const text = isAnalyze
      ? JSON.stringify(
          opts.inTune
            ? { ...ANALYSIS, contradictions: [], questions: [], filler: [], fillerWords: 0, isInTune: true }
            : ANALYSIS,
        )
      : (opts.arranged ?? ARRANGED)

    return { value: { isAnswered: true as const, text, usage: USAGE } }
  })

  return w
}

/** Presses Enter as a person does: the box empties, and Claude Code puts a dropped prompt back itself. */
const enter = async ($: Engine, w: World, text: string) => {
  w.box.text = ''
  const r = await $.prompt.submit(composer(text))
  if (r.drop !== undefined) {
    w.box.text += text
  }
  await w.clock.advance(1000)

  return r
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
  const r = await enter($, w, RIFF)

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
  const r = await enter($, w, RIFF)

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

test('the analyze schema has no keywords the API refuses (a real 400)', () => {
  const refused = ['maxLength', 'minLength', 'minItems', 'maxItems', 'minimum', 'maximum']
  const found: string[] = []
  const walk = (v: unknown) => {
    if (Array.isArray(v)) {
      v.forEach(walk)
    } else if (v !== null && typeof v === 'object') {
      for (const [k, x] of Object.entries(v)) {
        if (refused.includes(k)) {
          found.push(k)
        }
        walk(x)
      }
    }
  }
  walk(ANALYZE_SCHEMA)

  expect(found).toEqual([])
})

test('after arranging, the box holds the arranged prompt alone', async ($, on) => {
  const w = world(on)
  await start($)
  await enter($, w, RIFF)

  expect(w.box.text).toBe(ARRANGED)
})

test('after a failure, the box holds the riff once, not twice', async ($, on) => {
  const w = world(on, { modelFails: true })
  await start($)
  await enter($, w, RIFF)

  expect(w.box.text).toBe(RIFF)
})

test('a plain-sentence rewrite is kept as is, with no template forced on it', async ($, on) => {
  const prose =
    'Build the signup page first, using the new colours. When someone signs up, send them a welcome email. It needs to work well on phones.'
  const w = world(on, { arranged: prose })
  await start($)
  await enter($, w, RIFF)

  expect(w.box.text).toBe(prose)
})

test('a reply wrapped in a code fence is unwrapped', async ($, on) => {
  const w = world(on, { arranged: '```\nBuild the signup page first.\n```' })
  await start($)
  await enter($, w, RIFF)

  expect(w.box.text).toBe('Build the signup page first.')
})

test('a section with nothing real in it is removed', async ($, on) => {
  const reply = [
    'Build the signup page using the new colours in brand.css.',
    '',
    'Context:',
    '- none stated',
    '',
    'Requirements:',
    '- Send a welcome email on sign-up.',
    '- Works well on phones.',
    '',
    'Done when: unknown',
  ].join('\n')
  const w = world(on, { arranged: reply })
  await start($)
  await enter($, w, RIFF)

  expect(w.box.text).toBe(
    [
      'Build the signup page using the new colours in brand.css.',
      '',
      'Requirements:',
      '- Send a welcome email on sign-up.',
      '- Works well on phones.',
    ].join('\n'),
  )
})

test('the arrange prompt names the section menu', () => {
  for (const heading of ['Context:', 'Requirements:', 'Done when:']) {
    expect(ARRANGE_SYSTEM).toContain(heading)
  }
  expect(ARRANGE_SYSTEM).toContain('Never add a section')
})

test('every question offers "The agent will know", after at most 3 of the model\'s own options', async ($, on) => {
  const w = world(on)
  await start($)
  await enter($, w, RIFF)

  expect(w.options[1]).toEqual(['Signup', 'Login', 'The agent will know'])
})

test('"The agent will know" tells the rewrite to leave it to the agent, not mark it open', async ($, on) => {
  const w = world(on, { answer: 'The agent will know' })
  await start($)
  await enter($, w, RIFF)

  expect(w.prompts[1]).toContain('A: (leave to the agent)')
  expect(ARRANGE_SYSTEM).toContain('leave to the agent')
})

test('the "(leave to the agent)" marker never reaches the box', async ($, on) => {
  const w = world(on, { arranged: 'Fix the retry logic.\n\nRequirements:\n- Work out whether the count or the backoff is wrong (leave to the agent).' })
  await start($)
  await enter($, w, RIFF)

  expect(w.box.text).toBe('Fix the retry logic.\n\nRequirements:\n- Work out whether the count or the backoff is wrong.')
})

test('auto: a long riff is arranged with no offer, but the questions still come', async ($, on) => {
  const w = world(on, { auto: true })
  await start($)
  const r = await enter($, w, RIFF)

  expect(r.drop).toBeDefined()
  expect(w.asked).toEqual(['Which comes first?'])
  expect(w.models).toEqual(['haiku', 'haiku'])
  expect(w.box.text).toBe(ARRANGED)
})

test('/jamsession auto switches auto on (and the mod with it), then off', async ($, on) => {
  const w = world(on, { enabled: false })
  await start($)
  const run = (args: string) =>
    $.command.run({ command: 'jamsession', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })

  const first = await run('auto')
  expect(String(first.text)).toContain('Auto on')
  const r = await enter($, w, RIFF)
  expect(r.drop).toBeDefined()
  expect(w.asked.some(q => q.includes('riff'))).toBe(false)

  const second = await run('auto')
  expect(String(second.text)).toContain('Auto off')
})

test('"Always arrange" on the offer arranges this riff and turns auto on for the next', async ($, on) => {
  const w = world(on, { pick: '↻ Always arrange' })
  await start($)

  await enter($, w, RIFF)
  expect(w.options[0]).toEqual(['Arrange it', 'Send as is', '↻ Always arrange'])
  expect(w.box.text).toBe(ARRANGED)

  await enter($, w, ARRANGED) // the reviewed prompt goes through
  w.asked.length = 0
  await enter($, w, RIFF)
  expect(w.asked.some(q => q.includes('riff'))).toBe(false)
})

const band = ($: Engine) =>
  $.ui.mount({
    plugin: 'jam-session',
    component: 'AbovePrompt',
    surface: 'terminal',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 2, bodyColumns: 100, scroll: { offset: 0, bodyRows: 2 }, view: {} },
  })

/** The box's own events, which the engine raises at runtime but the test kit's types leave out. */
const box = ($: Engine) =>
  $.prompt as unknown as { edit: EngineCall<'prompt.edit'>; change: EngineCall<'prompt.change'> }

const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(' ')

test('the band counts words live as you type, and keeps the listening text', async ($, on) => {
  world(on)
  on('prompt.edit', (_, e) => {
    const text = e.text.slice(0, e.start) + e.inputText + e.text.slice(e.end)

    return { text, cursor: e.start + e.inputText.length }
  })
  on('prompt.change', (_, e) => ({ text: e.text }))
  await start($)
  const ui = await band($)

  expect(await ui.find({ type: 'Text', text: /\d+ words?$/ })).toBeUndefined()

  await box($).edit({ origin: { kind: 'composer' }, text: '', cursor: 0, start: 0, end: 0, inputText: 'fix the login bug' })
  // One row: label, count, separator and pause sit side by side in the band's Box, none nested.
  const row = (await ui.drawn()) as { type: string; children?: Array<{ type?: string; children?: unknown[] }> }
  expect(row.type).toBe('Box')
  expect((row.children ?? []).map(c => c.type)).toEqual(['Text', 'Text', 'Text', 'Button'])
  expect((row.children ?? []).every(c => c.type !== 'Text' || (c.children ?? []).every(k => typeof k === 'string'))).toBe(true)
  expect((await ui.find({ type: 'Text', text: /listening for riffs over 60 words/ }))?.text).toBeDefined()
  const count = await ui.find({ type: 'Text', text: /^4 words$/ })
  expect(count?.text).toBeDefined()
  expect(count?.props.bold).toBeFalsy()

  await box($).change({ text: words(61), cursor: 0, origin: { kind: 'engine' } })
  const long = await ui.find({ type: 'Text', text: /^61 words$/ })
  expect(long?.props.color).toBe('warning')

  await box($).change({ text: '', cursor: 0, origin: { kind: 'clear' } })
  expect(await ui.find({ type: 'Text', text: /\d+ words?$/ })).toBeUndefined()
  await ui.unmount()
})

test('any filler means it gets arranged, even if the model calls it in tune', () => {
  const clean = { ...ANALYSIS, contradictions: [], questions: [], filler: [], fillerWords: 0, isInTune: true }
  expect(parseAnalysis(JSON.stringify(clean)).isInTune).toBe(true)
  expect(parseAnalysis(JSON.stringify({ ...clean, filler: ['basically'], fillerWords: 1 })).isInTune).toBe(false)
  expect(parseAnalysis(JSON.stringify({ ...clean, fillerWords: 2 })).isInTune).toBe(false)
})
