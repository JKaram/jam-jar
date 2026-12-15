import fs from 'node:fs'
import path from 'node:path'
import { parseSample } from '../lib/frontmatter.mjs'
import { normalizeChannel } from '../lib/channel.mjs'
import { measure } from './measure.mjs'
import { readPerson } from '../lib/paths.mjs'
import { maskName } from '../lib/text.mjs'

const RATE_GAP = 0.25
const REL_GAP = 0.3
const ABS_GAP = 3
const NUMBER_KEYS = ['words_median', 'words_p90', 'sentences_median', 'words_per_sentence_median', 'contractions_per_100_words']
const RATE_KEYS = [
  'lowercase_start_rate', 'final_period_rate', 'exclamation_rate', 'question_rate', 'emoji_rate',
  'spaced_hyphen_rate', 'em_dash_rate', 'multi_paragraph_rate', 'bullet_rate',
]
const topForm = (forms) => forms?.[0]?.form ?? '(none)'

// real, drafts: Measures. One row per compared key; `count` is never compared.
export function compareMeasures(real, drafts) {
  const rows = []
  for (const key of NUMBER_KEYS) {
    const diff = Math.abs(drafts[key] - real[key])
    const flagged = diff >= ABS_GAP && diff > REL_GAP * Math.abs(real[key])
    rows.push({ key, real: real[key], draft: drafts[key], flagged })
  }
  for (const key of RATE_KEYS) {
    rows.push({ key, real: real[key], draft: drafts[key], flagged: Math.abs(drafts[key] - real[key]) > RATE_GAP })
  }
  for (const key of ['greetings', 'signoffs']) {
    const [r, d] = [topForm(real[key]), topForm(drafts[key])]
    rows.push({ key, real: r, draft: d, flagged: r !== d })
  }
  return rows
}

const listMd = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort()

function run({ build, run: n }) {
  if (typeof build !== 'string' || typeof n !== 'string') return { ok: false, errors: ['compare needs --build <dir> --run <n>'] }
  const devDir = path.join(build, 'dev')
  const draftDir = path.join(build, 'runs', `tune-${n}`, 'drafts')
  if (!fs.existsSync(devDir)) return { ok: false, errors: [`no dev messages at ${devDir}; run split first`] }
  if (!fs.existsSync(draftDir)) return { ok: false, errors: [`no drafts at ${draftDir}`] }

  const read = (dir, f) => parseSample(fs.readFileSync(path.join(dir, f), 'utf8'))
  const dev = listMd(devDir).map((f) => ({ id: path.basename(f, '.md'), ...read(devDir, f) }))
  const person = readPerson(build)
  const drafts = new Map(listMd(draftDir).map((f) => [path.basename(f, '.md'), maskName(read(draftDir, f).body, person)]))
  const devIds = new Set(dev.map((d) => d.id))

  const errors = [
    ...dev.filter((d) => !drafts.has(d.id)).map((d) => `no draft for dev message ${d.id}`),
    ...[...drafts.keys()].filter((id) => !devIds.has(id)).map((id) => `draft ${id} does not match any dev message`),
  ]
  if (errors.length) return { ok: false, errors }

  const buckets = new Map([['all', { real: [], draft: [] }]])
  for (const { id, header, body } of dev) {
    for (const key of ['all', normalizeChannel(header.channel)]) {
      if (!buckets.has(key)) buckets.set(key, { real: [], draft: [] })
      buckets.get(key).real.push(body)
      buckets.get(key).draft.push(drafts.get(id))
    }
  }
  const groups = {}
  for (const [key, { real, draft }] of buckets) {
    if (key === 'all' || real.length >= 2) groups[key] = compareMeasures(measure(real), measure(draft))
  }
  const flaggedCount = Object.values(groups).flat().filter((r) => r.flagged).length
  const result = { groups, flaggedCount }
  fs.writeFileSync(path.join(build, 'runs', `tune-${n}`, 'compare.json'), JSON.stringify(result, null, 2) + '\n')
  return { ok: true, ...result }
}

export const commands = { compare: run }
