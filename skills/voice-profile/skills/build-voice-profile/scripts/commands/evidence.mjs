import fs from 'node:fs'
import path from 'node:path'
import { parseSample } from '../lib/frontmatter.mjs'
import { normalize } from '../lib/text.mjs'

const CATEGORIES = {
  voice: { prefix: 'V', heading: 'Voice' },
  situation: { prefix: 'S', heading: 'Situations' },
  mechanics: { prefix: 'M', heading: 'Mechanics' },
  avoids: { prefix: 'A', heading: 'Avoids' },
}

const STRONG_MIN_SAMPLES = 3

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x)
const typeName = (x) => (x === null ? 'null' : Array.isArray(x) ? 'array' : typeof x)

// Checks every claim against the training bodies and recomputes confidence.
// Excerpts match case-sensitively after normalize() on both sides (case is part of voice).
// evidence.json is model-written, so its shape is validated and problems come back as errors.
export function verifyEvidence(evidence, trainingBodies, answerIds) {
  if (!isObject(evidence) || !Array.isArray(evidence.claims)) {
    return { ok: false, errors: ['evidence.json: "claims" must be an array of claims'], evidence }
  }
  const errors = []
  const known = new Set(answerIds)
  const seen = new Set()
  const normalized = new Map(Object.entries(trainingBodies).map(([id, body]) => [id, normalize(body)]))

  const claims = evidence.claims.map((c, i) => {
    if (!isObject(c)) {
      errors.push(`claim #${i + 1}: must be an object with id, category, statement and evidence, got ${typeName(c)}`)
      return c
    }
    const hasId = typeof c.id === 'string' && c.id !== ''
    const where = hasId ? `claim ${c.id}` : `claim #${i + 1}`
    if (!hasId) errors.push(`${where}: missing "id" (e.g. V1)`)

    const cat = typeof c.category === 'string' && Object.hasOwn(CATEGORIES, c.category) ? CATEGORIES[c.category] : null
    if (c.category === undefined) errors.push(`${where}: missing "category"; use voice, situation, mechanics or avoids`)
    else if (!cat) errors.push(`${where}: unknown category ${JSON.stringify(c.category)}; use voice, situation, mechanics or avoids`)
    else if (hasId && !new RegExp(`^${cat.prefix}\\d+$`).test(c.id)) errors.push(`${where}: id must start with ${cat.prefix} for category ${c.category} (e.g. ${cat.prefix}1)`)
    if (hasId) {
      if (seen.has(c.id)) errors.push(`${where}: duplicate claim id`)
      seen.add(c.id)
    }

    if (typeof c.statement !== 'string' || !c.statement.trim()) errors.push(`${where}: "statement" must be a sentence saying how they write`)

    const evidenceOk = c.evidence === undefined || Array.isArray(c.evidence)
    const answersOk = c.answers === undefined || Array.isArray(c.answers)
    if (!evidenceOk) errors.push(`${where}: "evidence" must be an array of { sample, excerpt }, got ${typeName(c.evidence)}`)
    if (!answersOk) errors.push(`${where}: "answers" must be an array of answer ids, got ${typeName(c.answers)}`)
    const items = evidenceOk ? c.evidence ?? [] : []
    const answers = answersOk ? c.answers ?? [] : []
    if (evidenceOk && answersOk && items.length === 0 && answers.length === 0) {
      errors.push(`${where}: has no evidence excerpts and no answers; add an excerpt or remove the claim`)
    }

    items.forEach((item, j) => {
      if (!isObject(item)) {
        errors.push(`${where}: evidence item #${j + 1} must be { sample, excerpt }, got ${typeName(item)}`)
        return
      }
      const { sample, excerpt } = item
      if (typeof sample !== 'string' || !normalized.has(sample)) {
        errors.push(`${where}: sample ${JSON.stringify(sample)} is not a training sample (held-out or unknown samples cannot be cited); cite one from split.json "samples"`)
      } else if (typeof excerpt !== 'string') {
        errors.push(`${where}: excerpt for sample ${sample} must be a string, got ${typeName(excerpt)}`)
      } else if (!excerpt.trim() || !normalized.get(sample).includes(normalize(excerpt))) {
        errors.push(`${where}: excerpt not found in the body of sample ${sample}: "${excerpt}" (copy the words exactly, including case)`)
      }
    })
    for (const a of answers) {
      if (!known.has(a)) errors.push(`${where}: answer id ${a} does not exist in answers.json`)
    }

    const distinct = new Set(items.filter(isObject).map((e) => e.sample)).size
    const confidence = answers.length > 0 && answers.every((a) => known.has(a))
      ? 'author-confirmed'
      : distinct >= STRONG_MIN_SAMPLES ? 'strong' : 'weak'
    return { ...c, confidence }
  })

  return { ok: errors.length === 0, errors, evidence: { ...evidence, claims, gaps: evidence.gaps ?? [] } }
}

export function renderEvidence(evidence) {
  const out = []
  for (const [category, { heading }] of Object.entries(CATEGORIES)) {
    out.push(`## ${heading}`, '')
    for (const c of evidence.claims.filter((x) => x.category === category)) {
      out.push(`**${c.id}** ${c.statement} _(${c.confidence})_`)
      for (const e of c.evidence ?? []) out.push(`> ${e.excerpt} — ${e.sample}`)
      out.push('')
    }
  }
  out.push('## Gaps', '')
  for (const g of evidence.gaps ?? []) {
    const scope = [g.channel, g.audience].filter(Boolean).join(' / ')
    out.push(`- ${scope ? `${scope}: ` : ''}${g.note}`)
  }
  return out.join('\n').replace(/\n+$/, '') + '\n'
}

function readJson(file) {
  try {
    return { value: JSON.parse(fs.readFileSync(file, 'utf8')) }
  } catch (e) {
    return { error: `could not read ${file}: ${e.message}` }
  }
}

function run({ build }) {
  if (typeof build !== 'string') return { ok: false, errors: ['evidence needs --build <dir>'] }
  const inputs = {}
  for (const f of ['evidence.json', 'split.json']) {
    const r = readJson(path.join(build, f))
    if (r.error) return { ok: false, errors: [r.error] }
    inputs[f] = r.value
  }
  const answersFile = path.join(build, 'answers.json')
  const answers = fs.existsSync(answersFile) ? readJson(answersFile) : { value: [] }
  if (answers.error) return { ok: false, errors: [answers.error] }

  const bodies = {}
  for (const id of inputs['split.json'].samples) {
    const file = path.join(build, 'samples', `${id}.md`)
    if (fs.existsSync(file)) bodies[id] = parseSample(fs.readFileSync(file, 'utf8')).body
  }
  const result = verifyEvidence(inputs['evidence.json'], bodies, answers.value.map((a) => a.id))
  if (!result.ok) return { ok: false, errors: result.errors }

  fs.writeFileSync(path.join(build, 'evidence.json'), JSON.stringify(result.evidence, null, 2) + '\n')
  fs.writeFileSync(path.join(build, 'evidence.md'), renderEvidence(result.evidence))
  return { ok: true, claims: result.evidence.claims.length, errors: [] }
}

export const commands = { evidence: run }
