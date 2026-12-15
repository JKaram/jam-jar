import fs from 'node:fs'
import path from 'node:path'
import { parseSample } from '../lib/frontmatter.mjs'
import { normalizeChannel } from '../lib/channel.mjs'
import { mulberry32, shuffle } from '../lib/rng.mjs'
import { readPerson } from '../lib/paths.mjs'
import { maskName } from '../lib/text.mjs'

const ANSWERS = ['A', 'B', 'cant-tell']
const listMd = (dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort()

// pairs: [{ sample, real: 'A'|'B' }]; answers: { [n]: 'A'|'B'|'cant-tell' } with n 1-based. Assumes valid input.
export function score(pairs, answers) {
  const result = { total: pairs.length, spotted: 0, fooled: 0, cantTell: 0, spottedSamples: [] }
  pairs.forEach((pair, i) => {
    const answer = answers[String(i + 1)]
    if (answer === 'cant-tell') result.cantTell++
    else if (answer === pair.real) {
      result.spotted++
      result.spottedSamples.push(pair.sample)
    } else result.fooled++
  })
  return result
}

function summarize({ total, spotted }) {
  const count = `${spotted} of ${total} pair${total === 1 ? '' : 's'}`
  return spotted <= total / 2
    ? `You picked out your own message in ${count}. That's close to guessing, so the profile is doing its job.`
    : `You spotted your own message in ${count}, so the drafts still sound different from you.`
}

function answerErrors(pairs, answers) {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return ['blind-answers.json must be an object like {"1": "A"}']
  const errors = []
  for (let n = 1; n <= pairs.length; n++) {
    if (!(String(n) in answers)) errors.push(`no answer for pair ${n}`)
    else if (!ANSWERS.includes(answers[String(n)])) errors.push(`answer for pair ${n} must be A, B or cant-tell`)
  }
  for (const key of Object.keys(answers)) {
    if (!/^[1-9]\d*$/.test(key) || Number(key) > pairs.length) errors.push(`answer for pair ${key} does not match any pair`)
  }
  return errors
}

function blindPairs({ build, seed }) {
  if (typeof build !== 'string') return { ok: false, errors: ['blind-pairs needs --build <dir>'] }
  const testDir = path.join(build, 'test')
  const draftDir = path.join(build, 'runs', 'blind', 'drafts')
  if (!fs.existsSync(testDir)) return { ok: false, errors: [`no test messages at ${testDir}; run split first`] }
  if (!fs.existsSync(draftDir)) return { ok: false, errors: [`no drafts at ${draftDir}`] }

  const read = (dir, f) => parseSample(fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n?/g, '\n'))
  const person = readPerson(build)
  const real = listMd(testDir).map((f) => ({ id: path.basename(f, '.md'), ...read(testDir, f) }))
  const drafts = new Map(listMd(draftDir).map((f) => [path.basename(f, '.md'), maskName(read(draftDir, f).body, person)]))
  const realIds = new Set(real.map((r) => r.id))
  const errors = [
    ...real.filter((r) => !drafts.has(r.id)).map((r) => `no draft for test message ${r.id}`),
    ...[...drafts.keys()].filter((id) => !realIds.has(id)).map((id) => `draft ${id} does not match any test message`),
  ]
  if (errors.length) return { ok: false, errors }
  if (real.length === 0) return { ok: false, errors: [`no test messages in ${testDir}`] }

  const seedNumber = seed === undefined || seed === true ? 1 : Number(seed)
  if (!Number.isInteger(seedNumber)) return { ok: false, errors: ['--seed must be an integer'] }
  const rand = mulberry32(seedNumber)
  const ordered = shuffle(real, rand)
  // Half the real messages go in slot A, half in B, in seeded random order; with an odd count
  // the extra one goes to A or B by coin flip, so neither slot is favoured.
  const half = Math.floor(ordered.length / 2)
  const balanced = [...Array(half).fill('A'), ...Array(half).fill('B')]
  if (ordered.length % 2) balanced.push(rand() < 0.5 ? 'A' : 'B')
  const sides = shuffle(balanced, rand)

  const pairs = ordered.map((r, i) => ({ sample: r.id, real: sides[i] }))
  fs.writeFileSync(path.join(build, 'pairs.json'), JSON.stringify(pairs, null, 2) + '\n')

  // Printed pairs carry nothing that says which side is real: no ids, no labels, no context header.
  const shown = ordered.map((r, i) => {
    const [realBody, draftBody] = [r.body.trim(), drafts.get(r.id).trim()]
    return {
      n: i + 1,
      situation: { channel: r.header.channel ? normalizeChannel(r.header.channel) : '', audience: r.header.audience ?? '', purpose: r.header.purpose ?? '' },
      A: sides[i] === 'A' ? realBody : draftBody,
      B: sides[i] === 'B' ? realBody : draftBody,
    }
  })
  return { ok: true, pairs: shown }
}

function blindScore({ build }) {
  if (typeof build !== 'string') return { ok: false, errors: ['blind-score needs --build <dir>'] }
  const pairsFile = path.join(build, 'pairs.json')
  const answersFile = path.join(build, 'blind-answers.json')
  if (!fs.existsSync(pairsFile)) return { ok: false, errors: [`no pairs at ${pairsFile}; run blind-pairs first`] }
  if (!fs.existsSync(answersFile)) return { ok: false, errors: [`no answers at ${answersFile}`] }
  const pairs = JSON.parse(fs.readFileSync(pairsFile, 'utf8'))
  const answers = JSON.parse(fs.readFileSync(answersFile, 'utf8'))
  const errors = answerErrors(pairs, answers)
  if (errors.length) return { ok: false, errors }

  const scored = score(pairs, answers)
  const result = { ...scored, summary: summarize(scored) }
  fs.writeFileSync(path.join(build, 'blind-result.json'), JSON.stringify(result, null, 2) + '\n')
  return { ok: true, ...result }
}

export const commands = { 'blind-pairs': blindPairs, 'blind-score': blindScore }
