import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { JamPhase, JamSettings, JamSummary } from '../types'
import {
  AGENT_KNOWS,
  ANALYZE_SCHEMA,
  ANALYZE_SYSTEM,
  ARRANGE_SYSTEM,
  DEFAULT_SETTINGS,
  STEP_WORDS,
  TIMEOUT_MS,
  analyzePrompt,
  arrangePrompt,
  cleanArranged,
  countWords,
  notesFrame,
  parseAnalysis,
  parseCommand,
  summaryLine,
} from './arrange'
import type { Answer } from './arrange'

const PLUGIN = 'jam-session'
const COMMAND = 'jamsession'
const STORE_KEY = 'settings'
const ARRANGE = 'Arrange it'
const SEND = 'Send as is'
const ALWAYS = '↻ Always arrange'

const settings = atom({ plugin: 'jam-session', key: 'settings' } as const, DEFAULT_SETTINGS)
const phase = atom({ plugin: 'jam-session', key: 'phase' } as const, 'idle' as JamPhase)
const step = atom({ plugin: 'jam-session', key: 'step' } as const, 0)
const frame = atom({ plugin: 'jam-session', key: 'frame' } as const, 0)
const summary = atom({ plugin: 'jam-session', key: 'summary' } as const, null as JamSummary | null)
const original = atom({ plugin: 'jam-session', key: 'original' } as const, null as string | null)
const bypassNext = atom({ plugin: 'jam-session', key: 'bypassNext' } as const, false)
const draftWords = atom({ plugin: 'jam-session', key: 'draftWords' } as const, 0)

/** Keeps the live word count in step with the box, redrawing only when it moves. */
async function countDraft($: EngineInterface, text: string) {
  const n = countWords(text)
  if ((await read($, draftWords)) !== n) {
    await update($, draftWords, () => n)
  }
}

const asSettings = (value: unknown): JamSettings => {
  const v = (typeof value === 'object' && value !== null ? value : {}) as Partial<JamSettings>

  return {
    enabled: v.enabled === true,
    auto: v.auto === true,
    words: typeof v.words === 'number' && v.words > 0 ? v.words : DEFAULT_SETTINGS.words,
    model: v.model === 'sonnet' ? 'sonnet' : 'haiku',
  }
}

/** A model call failed, timed out, or answered something unusable. */
class OffKey extends Error {}

// The hopping-notes timer. Module-level: it starts over on a reload, as it should.
let notes: { cancel: () => void } | undefined

function stopNotes() {
  notes?.cancel()
  notes = undefined
}

async function setPhase($: EngineInterface, next: JamPhase) {
  if (next !== 'working') {
    stopNotes()
  }
  await update($, phase, () => next)
}

async function startWorking($: EngineInterface) {
  stopNotes()
  await update($, step, () => 0)
  await update($, frame, () => 0)
  await update($, phase, () => 'working' as JamPhase)
  notes = $.clock.every(120, () => {
    void update($, frame, f => f + 1)
  })
}

async function saveSettings($: EngineInterface, change: (s: JamSettings) => JamSettings) {
  const next = change(await read($, settings))
  await update($, settings, () => next)
  await $.store.set(STORE_KEY, next)

  return next
}

/** Puts the person's words back in the box and lets their next Enter through untouched. */
async function giveBack($: EngineInterface, riff: string, toast: string) {
  await setPhase($, 'idle')
  await update($, summary, () => null)
  await update($, original, () => null)
  await update($, bypassNext, () => true)
  fillBoxAfterDrop($, riff)
  $.ui.toast(toast)
}

async function replaceIfDifferent($: EngineInterface, text: string) {
  const box = await $.prompt.read()
  if (box.text !== text) {
    await $.prompt.fill({ text, mode: 'replace' }).catch(() => undefined)
  }
}

/**
 * Puts `text` in the box once the dropped submission has settled. Claude Code
 * puts a dropped prompt back in the box by itself, so a fill made before the
 * drop ends up beside that copy; replacing afterwards leaves `text` alone.
 */
function fillBoxAfterDrop($: EngineInterface, text: string) {
  $.clock.after(50, () => {
    void $.prompt.fill({ text, mode: 'replace' }).catch(() => undefined)
  })
  $.clock.after(400, () => {
    void replaceIfDifferent($, text)
  })
}

async function showReview($: EngineInterface) {
  if ((await read($, phase)) === 'done') {
    await update($, phase, () => 'review' as JamPhase)
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: COMMAND,
      description: 'Turn jam-session on or off',
      argumentHint: '[auto | words N | model haiku|sonnet]',
    })
    const saved = asSettings(await $.store.get(STORE_KEY))
    await update($, settings, () => saved)
    await setPhase($, 'idle')

    return next(e)
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const cmd = parseCommand(e.args)

    if (cmd.kind === 'error') {
      return { text: cmd.message, isTextDisplayOnly: true }
    }
    if (cmd.kind === 'toggle') {
      const s = await saveSettings($, s => ({ ...s, enabled: !s.enabled }))
      if (!s.enabled) {
        await setPhase($, 'idle')
      }
      const text = s.enabled ? 'On. Riff away.' : 'Off. Ramble freely.'
      $.ui.toast(text)

      return { text, isTextDisplayOnly: true }
    }
    if (cmd.kind === 'auto') {
      const s = await saveSettings($, s => ({ ...s, auto: !s.auto, enabled: s.auto ? s.enabled : true }))
      const text = s.auto
        ? 'Auto on. Long riffs get arranged without asking.'
        : "Auto off. I'll ask before arranging."
      $.ui.toast(text)

      return { text, isTextDisplayOnly: true }
    }
    if (cmd.kind === 'words') {
      await saveSettings($, s => ({ ...s, words: cmd.words }))
      const text = `Now listening for riffs over ${cmd.words} words.`
      $.ui.toast(text)

      return { text, isTextDisplayOnly: true }
    }
    await saveSettings($, s => ({ ...s, model: cmd.model }))
    const text =
      cmd.model === 'sonnet'
        ? 'Arranging with Sonnet now. Slower, smarter, pricier.'
        : 'Arranging with Haiku now. Quick and cheap.'
    $.ui.toast(text)

    return { text, isTextDisplayOnly: true }
  })

  on('prompt.submit', async ($, e, next) => {
    // The prompt the person reviewed (or got back) goes straight through, once.
    if (await read($, bypassNext)) {
      await update($, bypassNext, () => false)
      if ((await read($, phase)) === 'review') {
        await setPhase($, 'idle')
      }

      return next(e)
    }

    const s = await read($, settings)
    const words = countWords(e.text)
    const isMine = e.origin.kind === 'composer' && !e.command && !e.isMeta

    if (!s.enabled || !isMine || words <= s.words) {
      return next(e)
    }

    const pick = s.auto
      ? ARRANGE
      : await $.ui
          .ask(`♪ That's a ${words}-word riff. Arrange it into a prompt?`, {
            header: 'jam-session',
            options: [ARRANGE, SEND, ALWAYS],
          })
          .catch(() => SEND)

    if (pick === ALWAYS) {
      await saveSettings($, s => ({ ...s, auto: true }))
      $.ui.toast('Auto on. Long riffs get arranged without asking. /jamsession auto turns it off.')
    } else if (pick !== ARRANGE) {
      return next(e)
    }

    const riff = e.text
    await startWorking($)

    try {
      // Call 1 · analyze
      const first = await $.model.complete(
        {
          model: s.model,
          system: ANALYZE_SYSTEM,
          prompt: analyzePrompt(riff),
          schema: ANALYZE_SCHEMA,
          maxTokens: 1000,
          timeoutMs: TIMEOUT_MS,
        },
        { signal: next.signal },
      )
      if (!first.isAnswered) {
        throw new OffKey(first.reason)
      }
      const analysis = parseAnalysis(first.text)

      if (analysis.isInTune) {
        await setPhase($, 'idle')
        $.ui.toast('Already in tune. Sending it as you wrote it.')

        return next(e)
      }

      // Questions · at most 2; Esc skips one
      await update($, step, () => 1)
      const answers: Answer[] = []
      for (const q of analysis.questions) {
        const answer = await $.ui
          .ask(q.question, { header: q.header, options: [...q.options.slice(0, 3), AGENT_KNOWS] })
          .catch(() => null)
        answers.push({ question: q.question, answer })
      }

      // Call 2 · arrange
      await update($, step, () => 2)
      const second = await $.model.complete(
        {
          model: s.model,
          system: ARRANGE_SYSTEM,
          prompt: arrangePrompt(riff, analysis, answers),
          maxTokens: 1500,
          timeoutMs: TIMEOUT_MS,
        },
        { signal: next.signal },
      )
      if (!second.isAnswered) {
        throw new OffKey(second.reason)
      }
      await update($, step, () => 3)
      const arranged = cleanArranged(second.text)
      if (arranged === '') {
        throw new OffKey('empty arrangement')
      }

      // Review · a short "Arranged!" burst, then the band with Undo
      await update($, summary, () => ({
        before: words,
        after: countWords(arranged),
        clashes: analysis.contradictions.length,
      }))
      await update($, original, () => riff)
      await update($, bypassNext, () => true)
      await setPhase($, 'done')
      $.clock.after(1000, () => {
        void showReview($)
      })
      fillBoxAfterDrop($, arranged)

      return { drop: '♪ Arranged. Review it in the prompt box, then press Enter.' }
    } catch (error) {
      $.ui.log(`jam-session gave the riff back: ${error instanceof Error ? error.message : String(error)}`, { to: 'debug' })
      await giveBack($, riff, "The band couldn't reach the model. Your riff is back as you played it.")

      return { drop: '♪ Your riff is back in the prompt box, untouched.' }
    }
  })

  // The person typing or pasting.
  on('prompt.edit', async ($, e, next) => {
    const r = await next(e)
    await countDraft($, r.text)

    return r
  })

  // Everything else that changes the box: history, a clear or submit, undo, a fill, dictation.
  on('prompt.change', async ($, e, next) => {
    await countDraft($, e.text)

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) {
      return next(e)
    }
    const s = await read($, settings)
    const p = await read($, phase)

    if (!s.enabled && p === 'idle') {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)

    if (p === 'working') {
      const f = await read($, frame)
      const at = await read($, step)

      return (
        <Box>
          <Text color="warning">{notesFrame(f)}</Text>
          <Text> {STEP_WORDS[Math.min(at, STEP_WORDS.length - 1)]}</Text>
        </Box>
      )
    }

    if (p === 'done') {
      return (
        <Box>
          <Text color="warning" bold>
            ♪ ♫ ♬ Arranged!
          </Text>
        </Box>
      )
    }

    if (p === 'review') {
      const sum = await read($, summary)

      return (
        <Box>
          <Text>{sum === null ? '♪ Arranged' : summaryLine(sum)} </Text>
          <Button
            key="undo"
            label="Undo"
            onPress={async () => {
              const riff = await read($, original)
              if (riff !== null) {
                await giveBack($, riff, 'Your riff is back, untouched. Enter sends it as is.')
              }
            }}
          />
        </Box>
      )
    }

    const typed = await read($, draftWords)
    const isLong = typed > s.words
    const listening = `♪ jam-session · ${s.auto ? 'auto-arranging' : 'listening for'} riffs over ${s.words} words `
    const pause = (
      <Button
        key="pause"
        label="pause"
        dimColor
        onPress={async () => {
          await saveSettings($, s => ({ ...s, enabled: false }))
          $.ui.toast('Off. Ramble freely.')
        }}
      />
    )

    // Every piece is a Text straight in the row, as the label and pause are:
    // a Text nested in a Text, or a fragment, drops onto lines of its own in the terminal.
    if (typed === 0) {
      return (
        <Box flexDirection="row">
          <Text dimColor>{listening}</Text>
          {pause}
        </Box>
      )
    }

    return (
      <Box flexDirection="row">
        <Text dimColor>{`${listening}· `}</Text>
        <Text key="count" color={isLong ? 'warning' : undefined} bold={isLong} dimColor={!isLong}>
          {`${typed} ${typed === 1 ? 'word' : 'words'}`}
        </Text>
        <Text dimColor>{' · '}</Text>
        {pause}
      </Box>
    )
  })
}
