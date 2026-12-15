import fs from 'node:fs'
import path from 'node:path'
import { parseSample } from '../lib/frontmatter.mjs'
import { normalizeChannel } from '../lib/channel.mjs'
import { mulberry32, shuffle } from '../lib/rng.mjs'

const SHARE = 0.15
const MIN_HELD_OUT = 2
const MIN_TOTAL_FOR_MIN = 6
// From 20 messages, the final test gets at least 4 (about 20%): 2 pairs can't show the person
// can't reliably pick out their own message.
const MIN_TOTAL_FOR_BIG_TEST = 20
const MIN_TEST_BIG = 4
const minimum = (set, total) => (set === 'test' && total >= MIN_TOTAL_FOR_BIG_TEST ? MIN_TEST_BIG : MIN_HELD_OUT)

// Sizing is applied in this order, so channel balance wins over the overall minimum:
//  1. Per channel, dev then test each take floor(n * 0.15), but only while the channel keeps
//     at least 2 training samples (dev is filled first, test from what is left).
//  2. If total >= 6 and dev or test still has fewer than its minimum (2; 4 for test from 20
//     messages), top it up one sample at a time from the channel with the most training samples
//     left, still keeping 2 in training.
//  3. If that is impossible (every channel is down to 2), repeat step 2 keeping only 1. A channel
//     never drops below 1 training sample, so a 1-sample channel never donates.
//  4. If dev or test is still under its minimum, return it smaller and add a warning.
export function split(samples, seed = 1) {
  const rand = mulberry32(seed)
  const byChannel = new Map()
  for (const { id, channel } of [...samples].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const key = normalizeChannel(channel)
    if (!byChannel.has(key)) byChannel.set(key, [])
    byChannel.get(key).push(id)
  }
  const groups = [...byChannel.keys()].sort().map((c) => ({ train: shuffle(byChannel.get(c), rand), dev: [], test: [] }))

  for (const g of groups) {
    const take = Math.floor(g.train.length * SHARE)
    for (const set of ['dev', 'test']) {
      for (let i = 0; i < take && g.train.length > 2; i++) g[set].push(g.train.pop())
    }
  }

  if (samples.length >= MIN_TOTAL_FOR_MIN) {
    for (const set of ['dev', 'test']) {
      for (const keep of [2, 1]) {
        while (groups.reduce((s, g) => s + g[set].length, 0) < minimum(set, samples.length)) {
          const donor = groups.filter((g) => g.train.length > keep).sort((a, b) => b.train.length - a.train.length)[0]
          if (!donor) break
          donor[set].push(donor.train.pop())
        }
      }
    }
  }

  const flat = (key) => groups.flatMap((g) => g[key]).sort()
  const out = { samples: flat('train'), dev: flat('dev'), test: flat('test'), warnings: [] }
  if (samples.length >= MIN_TOTAL_FOR_MIN) {
    for (const [set, what] of [['dev', 'tuning'], ['test', 'the final test']]) {
      if (out[set].length < minimum(set, samples.length)) {
        out.warnings.push(`Only ${out[set].length} message${out[set].length === 1 ? '' : 's'} set aside for ${what}; add more messages across your channels for a fairer test.`)
      }
    }
  }
  return out
}

// --reset starts the build over from the scrubbed messages: everything made from the old
// assignment goes, since it may quote messages that now land in the final test.
const DERIVED = ['runs', 'pairs.json', 'blind-answers.json', 'blind-result.json', 'evidence.json', 'evidence.md',
  'compile-map.json', 'profile', 'gists.json', 'questions.json', 'answers.json', 'measures.json']

function removeDerived(build) {
  const removed = []
  for (const name of DERIVED) {
    const p = path.join(build, name)
    if (!fs.lstatSync(p, { throwIfNoEntry: false })) continue
    fs.rmSync(p, { recursive: true, force: true })
    removed.push(name)
  }
  return removed
}

function run({ build, seed, reset }) {
  if (typeof build !== 'string') return { ok: false, errors: ['split needs --build <dir>'] }
  const seedNum = seed === undefined ? 1 : Number(seed)
  if (!Number.isInteger(seedNum)) return { ok: false, errors: [`--seed must be an integer, got ${seed}`] }
  const scrubbedDir = path.join(build, 'scrubbed')
  if (!fs.existsSync(scrubbedDir)) return { ok: false, errors: [`no scrubbed samples at ${scrubbedDir}`] }

  const found = fs.readdirSync(scrubbedDir).filter((f) => f.endsWith('.md')).sort().map((f) => ({
    id: path.basename(f, '.md'),
    channel: normalizeChannel(parseSample(fs.readFileSync(path.join(scrubbedDir, f), 'utf8')).header.channel),
  }))
  const present = new Set(found.map((s) => s.id))

  const splitFile = path.join(build, 'split.json')
  let result
  let warnings = []
  if (!reset && fs.existsSync(splitFile)) {
    let prior
    try {
      prior = JSON.parse(fs.readFileSync(splitFile, 'utf8'))
    } catch (e) {
      return { ok: false, errors: [`could not read ${splitFile}: ${e.message}; delete it or pass --reset`] }
    }
    const known = new Set([...prior.samples, ...prior.dev, ...prior.test])
    const fresh = found.filter((s) => !known.has(s.id)).map((s) => s.id)
    result = { seed: prior.seed, samples: [...prior.samples, ...fresh].sort(), dev: prior.dev, test: prior.test }
  } else {
    const { warnings: w, ...assignment } = split(found, seedNum)
    result = { seed: seedNum, ...assignment }
    warnings = w
  }

  const removed = reset ? removeDerived(build) : []
  const sets = ['samples', 'dev', 'test']
  const missing = sets.flatMap((k) => result[k]).filter((id) => !present.has(id))
  for (const k of sets) {
    fs.rmSync(path.join(build, k), { recursive: true, force: true })
    fs.mkdirSync(path.join(build, k), { recursive: true })
    for (const id of result[k]) {
      if (present.has(id)) fs.copyFileSync(path.join(scrubbedDir, `${id}.md`), path.join(build, k, `${id}.md`))
    }
  }
  fs.writeFileSync(splitFile, JSON.stringify(result, null, 2) + '\n')
  return { ok: true, ...result, missing, warnings, removed }
}

export const commands = { split: run }
