import fs from 'node:fs'
import path from 'node:path'
import { parseSample } from '../lib/frontmatter.mjs'
import { normalizeChannel } from '../lib/channel.mjs'
import { PLACEHOLDER, words, sentences } from '../lib/text.mjs'

const NONE = '(none)'
const EMOJI = /\p{Extended_Pictographic}/u
const CONTRACTION = /^\p{L}+'(?:t|s|re|ve|ll|d|m)$/iu // "'s" also matches possessives; accepted noise
const BULLET_LINE = /^\s*(?:[-*•]|\d+[.)])\s+\S/m
// A hyphen with a space each side and text on both sides, so indented "  - item" bullets don't
// count; "5 - 3" (a digit each side) is arithmetic, not a dash.
const SPACED_HYPHEN = /(\S)[ \t]-[ \t](\S)/g
const hasSpacedHyphen = (b) => [...b.matchAll(SPACED_HYPHEN)].some(([, l, r]) => !(/\d/.test(l) && /\d/.test(r)))
const TOP = 3

// Percentiles use linear interpolation between order statistics (the "type 7" method):
// for sorted values v[0..n-1] and fraction p, position = p * (n - 1), and the result blends the two
// neighbours: v[lo] + (v[hi] - v[lo]) * (position - lo). The median is p = 0.5, so an even count
// gives the mean of the middle two ([2, 3] -> 2.5). p90 is p = 0.9, rounded to 2 decimals.
// An empty list gives 0.
function percentile(values, p) {
  if (!values.length) return 0
  const v = [...values].sort((a, b) => a - b)
  const pos = p * (v.length - 1)
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return Math.round((v[lo] + (v[hi] - v[lo]) * (pos - lo)) * 100) / 100
}

// First letter of the message, skipping placeholders and anything non-alphabetic. A placeholder
// never counts as a capital start, so "[NAME] can you" starts lowercase.
function startsLowercase(body) {
  const first = body.replace(PLACEHOLDER, ' ').match(/\p{L}/u)?.[0]
  return first !== undefined && first === first.toLowerCase() && first !== first.toUpperCase()
}

// Greeting/sign-off form: the first/last line lowercased, minus placeholders and trailing
// punctuation, when it is at most 3 words and the message has more than one line; else "(none)".
function lineForm(lines, index) {
  if (lines.length < 2) return NONE
  const form = lines[index].replace(PLACEHOLDER, ' ').toLowerCase().replace(/[\s\p{P}]+$/u, '').replace(/\s+/g, ' ').trim()
  return form && form.split(' ').length <= TOP ? form : NONE
}

// A signature line: only placeholders ("[NAME]"), optionally after a dash, or a lone initial ("J",
// "J."). Scrubbing turns the author's name into [NAME] and drafts sign [NAME], so a capitalised word
// ("OK", "Done.", "LGTM") is never read as a name.
const LONE_INITIAL = /^\p{Lu}\.?$/u
function isNameLine(line) {
  const rest = line.replace(PLACEHOLDER, ' ').replace(/^[\s\-–—~]+/, '').replace(/\s+/g, ' ').trim()
  if (!rest) return new RegExp(PLACEHOLDER.source).test(line)
  return LONE_INITIAL.test(rest)
}

// When the last line is a signature ("Thanks!\n[NAME]"), the sign-off is the line above it,
// whatever it ends with. Otherwise the sign-off is the last line.
function signoffIndex(lines) {
  const last = lines.length - 1
  return last >= 1 && isNameLine(lines[last]) ? last - 1 : last
}

function topForms(forms, n) {
  const counts = new Map()
  for (const f of forms) counts.set(f, (counts.get(f) ?? 0) + 1)
  return [...counts]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, TOP)
    .map(([form, c]) => ({ form, rate: c / n }))
}

// Pure: measure(bodies) takes plain message strings (no headers), so compare can reuse it on drafts.
export function measure(rawBodies) {
  const bodies = rawBodies.map((b) => b.replace(/\r\n?/g, '\n')) // CRLF-safe for every metric
  const n = bodies.length
  const rate = (pred) => (n ? bodies.filter(pred).length / n : 0)
  const bodyWords = bodies.map(words)
  const sentenceCounts = bodies.map((b) => sentences(b).length)
  const totalWords = bodyWords.reduce((s, w) => s + w.length, 0)
  const contractions = bodyWords.flat().filter((w) => CONTRACTION.test(w)).length
  const lineSets = bodies.map((b) => b.split('\n').map((l) => l.trim()).filter(Boolean))

  return {
    count: n,
    words_median: percentile(bodyWords.map((w) => w.length), 0.5),
    words_p90: percentile(bodyWords.map((w) => w.length), 0.9),
    sentences_median: percentile(sentenceCounts, 0.5),
    words_per_sentence_median: percentile(
      bodyWords.map((w, i) => (sentenceCounts[i] ? w.length / sentenceCounts[i] : 0)),
      0.5,
    ),
    lowercase_start_rate: rate(startsLowercase),
    final_period_rate: rate((b) => b.trimEnd().endsWith('.')),
    exclamation_rate: rate((b) => b.includes('!')),
    question_rate: rate((b) => b.includes('?')),
    emoji_rate: rate((b) => EMOJI.test(b)),
    spaced_hyphen_rate: rate(hasSpacedHyphen),
    em_dash_rate: rate((b) => b.includes('—')),
    contractions_per_100_words: totalWords ? Math.round((contractions / totalWords) * 10000) / 100 : 0,
    multi_paragraph_rate: rate((b) => /\n[ \t]*\n/.test(b.trim())),
    bullet_rate: rate((b) => BULLET_LINE.test(b)),
    greetings: topForms(lineSets.map((l) => (l.length ? lineForm(l, 0) : NONE)), n),
    signoffs: topForms(lineSets.map((l) => (l.length ? lineForm(l, signoffIndex(l)) : NONE)), n),
  }
}

// samples: [{ header, body }] -> { all, [channel], [channel/audience] }; groups under 2 samples are omitted.
export function measureGroups(samples) {
  const buckets = new Map([['all', []]])
  for (const { header, body } of samples) {
    const channel = normalizeChannel(header.channel)
    const audience = header.audience || 'other'
    for (const key of ['all', channel, `${channel}/${audience}`]) {
      if (!buckets.has(key)) buckets.set(key, [])
      buckets.get(key).push(body)
    }
  }
  const out = {}
  for (const [key, bodies] of buckets) if (bodies.length >= 2) out[key] = measure(bodies)
  return out
}

function run({ build, dir = 'samples' }) {
  if (typeof build !== 'string') return { ok: false, errors: ['measure needs --build <dir>'] }
  const from = path.join(build, dir)
  if (!fs.existsSync(from)) return { ok: false, errors: [`no samples folder at ${from}`] }
  const samples = fs
    .readdirSync(from)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => parseSample(fs.readFileSync(path.join(from, f), 'utf8')))
  const groups = measureGroups(samples)
  fs.writeFileSync(path.join(build, 'measures.json'), JSON.stringify(groups, null, 2) + '\n')
  return { ok: true, count: samples.length, groups }
}

export const commands = { measure: run }
