import fs from 'node:fs'
import path from 'node:path'
import { parseSample } from '../lib/frontmatter.mjs'
import { PLACEHOLDER, sentences, words } from '../lib/text.mjs'
import { listSamples } from './intake.mjs'

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"')\]]*[^\s<>"')\].,;:!?]/g
const PHONE = /(?<![\w.])\+?\d[\d\s().-]{7,}\d(?!\w)/g
const HANDLE = /(?<![\w@])@\w{2,}/g
const NOT_NAMES = new Set([
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december',
])

// Words capitalised mid-sentence: candidate proper nouns.
function midSentenceCapitals(text) {
  const out = []
  for (const s of sentences(text)) {
    words(s).slice(1).forEach((w) => {
      if (w === 'I' || /^I['-]/.test(w)) return
      if (w.match(PLACEHOLDER) || !/^\p{Lu}/u.test(w)) return
      if (w === w.toUpperCase() || NOT_NAMES.has(w.toLowerCase())) return
      out.push(w)
    })
  }
  return out
}

export function leftovers(raw, scrubbed) {
  const flags = []
  const seen = new Set()
  const add = (kind, match) => {
    if (seen.has(kind + match)) return
    seen.add(kind + match)
    flags.push({ kind, match })
  }
  for (const [kind, re] of [['email', EMAIL], ['url', URL_RE], ['phone', PHONE], ['handle', HANDLE]]) {
    for (const m of scrubbed.match(re) ?? []) add(kind, m)
  }
  const kept = new Set(words(scrubbed))
  for (const w of midSentenceCapitals(raw)) if (kept.has(w)) add('name', w)
  return flags
}

// Body plus the context and purpose headers, so a name hiding in any of them is caught.
const comparable = (text) => {
  const { header, body } = parseSample(text)
  return [body, header.context ?? '', header.purpose ?? ''].join('\n')
}

function run({ input, build }) {
  if (typeof input !== 'string' || typeof build !== 'string') {
    return { ok: false, errors: ['leftovers needs --input <dir> and --build <dir>'] }
  }
  const { dir, files, ids } = listSamples(input)
  const flags = {}
  const missing = []
  files.forEach((file, i) => {
    const id = ids[i]
    const scrubbedPath = path.join(build, 'scrubbed', `${id}.md`)
    if (!fs.existsSync(scrubbedPath)) return missing.push(id)
    const found = leftovers(
      comparable(fs.readFileSync(path.join(dir, file), 'utf8')),
      comparable(fs.readFileSync(scrubbedPath, 'utf8')),
    )
    if (found.length) flags[id] = found
  })
  return { ok: true, flags, missing }
}

export const commands = { leftovers: run }
