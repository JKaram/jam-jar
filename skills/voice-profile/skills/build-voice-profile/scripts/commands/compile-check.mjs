import fs from 'node:fs'
import path from 'node:path'
import { words } from '../lib/text.mjs'

const MAX_WORDS = 600
const HEADINGS = [
  /^How .+ differs from default AI writing$/,
  /^Voice$/,
  /^By situation$/,
  /^Avoid$/,
  /^Examples$/,
  /^Longer drafts$/,
  /^Feedback$/,
]
const HEADING_NAMES = ['How <person> differs from default AI writing', 'Voice', 'By situation', 'Avoid', 'Examples', 'Longer drafts', 'Feedback']
const RULE_SECTIONS = 4

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x)

function splitFrontmatter(md) {
  const m = md.replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)
  if (!m) return null
  const fm = {}
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([A-Za-z_-]+):\s*(.*)$/)
    if (kv) fm[kv[1]] = kv[2].trim()
  }
  return { fm, body: m[2] }
}

// Checks a compiled SKILL.md against its rule map and the evidence claims.
// Inputs are model-written, so shapes are validated and problems come back as errors.
// options (optional): { name, keepSamples }. keepSamples === false means no "Longer drafts" section.
export function checkCompiled(skillMd, map, evidence, options) {
  const errors = []
  if (typeof skillMd !== 'string') return { ok: false, errors: ['SKILL.md must be text'], bodyWords: 0 }
  if (!Array.isArray(map) || map.some((e) => !isObject(e) || typeof e.rule !== 'string' || !Array.isArray(e.claims) || e.claims.some((c) => typeof c !== 'string'))) {
    errors.push('compile-map.json must be an array of {rule: string, claims: string[]}')
  }
  if (!isObject(evidence) || !Array.isArray(evidence.claims)) {
    errors.push('evidence.json: "claims" must be an array of claims')
  }
  const parts = splitFrontmatter(skillMd)
  if (!parts) errors.push('SKILL.md must start with frontmatter')
  if (errors.length) return { ok: false, errors, bodyWords: 0 }

  // The compile step fills every {{…}} and deletes every template comment; one left over means
  // the drafter would read template scaffolding.
  for (const p of new Set(skillMd.match(/\{\{[^}]*\}\}/g) ?? [])) errors.push(`template placeholder left in SKILL.md: ${p}`)
  if (skillMd.includes('<!--')) errors.push('HTML comment left in SKILL.md: delete every "<!-- … -->"')

  const body = parts.body.replace(/<!--[\s\S]*?-->/g, '')
  const bodyWords = words(body).length
  if (bodyWords > MAX_WORDS) errors.push(`body is ${bodyWords} words; the limit is ${MAX_WORDS}`)

  if (isObject(options) && typeof options.name === 'string' && parts.fm.name !== options.name) {
    errors.push(`frontmatter name "${parts.fm.name ?? ''}" does not match options name "${options.name}"`)
  }

  // Headings, in order, outside code fences.
  const lines = body.split('\n')
  const found = []
  let fence = false
  let section = -1
  const bullets = []
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue }
    if (fence) continue
    const h = line.match(/^## (.*?)\s*$/)
    if (h) { found.push(h[1]); section = found.length - 1; continue }
    const b = line.match(/^\s*[-*]\s+(.*\S)\s*$/)
    if (b && section >= 0 && section < RULE_SECTIONS) bullets.push(b[1])
  }
  const keep = !(isObject(options) && options.keepSamples === false)
  const wanted = keep ? HEADINGS : HEADINGS.filter((_, i) => i !== 5)
  const names = keep ? HEADING_NAMES : HEADING_NAMES.filter((_, i) => i !== 5)
  const ok = found.length === wanted.length && wanted.every((re, i) => re.test(found[i]))
  if (!ok) errors.push(`headings must be, in order: ${names.map((n) => `"## ${n}"`).join(', ')}; found: ${found.map((f) => `"## ${f}"`).join(', ') || 'none'}`)

  const ruleSet = new Set(map.map((e) => e.rule))
  for (const b of bullets) if (!ruleSet.has(b)) errors.push(`bullet is not in compile-map.json: ${b}`)

  const ids = new Set(evidence.claims.map((c) => c?.id))
  for (const e of map) {
    if (!skillMd.includes(e.rule)) errors.push(`map rule is not in SKILL.md: ${e.rule}`)
    if (e.claims.length === 0) errors.push(`map rule cites no claims: ${e.rule}`)
    for (const c of e.claims) if (!ids.has(c)) errors.push(`map rule cites unknown claim ${c}: ${e.rule}`)
  }
  return { ok: errors.length === 0, errors, bodyWords }
}

function readJson(file) {
  try {
    return { value: JSON.parse(fs.readFileSync(file, 'utf8')) }
  } catch (e) {
    return { error: `${path.basename(file)}: ${e.code === 'ENOENT' ? 'not found' : e.message}` }
  }
}

function run({ build }) {
  if (typeof build !== 'string') return { ok: false, errors: ['compile-check needs --build <dir>'] }
  const files = { options: 'options.json', map: 'compile-map.json', evidence: 'evidence.json' }
  const data = {}
  const errors = []
  for (const [k, f] of Object.entries(files)) {
    const r = readJson(path.join(build, f))
    if (r.error) errors.push(r.error)
    else data[k] = r.value
  }
  let skillMd
  try {
    skillMd = fs.readFileSync(path.join(build, 'profile', 'SKILL.md'), 'utf8')
  } catch {
    errors.push('profile/SKILL.md: not found')
  }
  if (errors.length) return { ok: false, errors }
  return checkCompiled(skillMd, data.map, data.evidence, data.options)
}

export const commands = { 'compile-check': run }
