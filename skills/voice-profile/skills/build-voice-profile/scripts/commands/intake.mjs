import fs from 'node:fs'
import path from 'node:path'
import { parseSample } from '../lib/frontmatter.mjs'
import { normalizeChannel } from '../lib/channel.mjs'

const NAME_RE = /^[a-z][a-z0-9-]{1,40}$/
const REQUIRED_HEADER = ['channel', 'audience', 'purpose']
const WARN_BELOW = 10
const REFUSE_BELOW = 6
// Quoted or forwarded text: "> " lines, Gmail's "On … wrote:" (which may wrap onto a second line),
// Outlook's "-----Original Message-----", its "From:" header block with "Sent:" a few lines below,
// and the long underscore rule Outlook draws above a quoted message.
const QUOTED_REPLY = [
  /^>/m,
  /^On [^\n]+(?:\n[^\n]+)?wrote:[ \t]*$/m,
  /^-{3,}[ \t]*Original Message[ \t]*-{3,}/im,
  /^From:[^\n]*\n(?:[^\n]*\n){0,3}Sent:/m,
  /_{10,}/,
]

function optionErrors(options) {
  const errors = []
  if (!NAME_RE.test(options.name ?? '')) errors.push(`profile name "${options.name}" must match ${NAME_RE}`)
  if (typeof options.person !== 'string' || !options.person.trim()) errors.push('options.json: "person" must be your first name')
  if (typeof options.keepSamples !== 'boolean') errors.push('options.json: "keepSamples" must be true or false')
  if (!Array.isArray(options.channels) || options.channels.some((c) => typeof c !== 'string')) {
    errors.push('options.json: "channels" must be a list like ["chat", "email"]')
  }
  return errors
}

// "5 chat to peer, 2 email to manager, 1 not labelled yet": how thin each situation is.
function situationCounts(headers) {
  const counts = new Map()
  for (const h of headers) {
    const key = h.channel && h.audience ? `${normalizeChannel(h.channel)} to ${h.audience}` : 'not labelled yet'
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([k, n]) => `${n} ${k}`).join(', ')
}

// Samples may sit in input/samples/ (fixture layout) or directly in input/.
export function listSamples(input) {
  const dir = fs.existsSync(path.join(input, 'samples')) ? path.join(input, 'samples') : input
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort()
  return { dir, files, ids: files.map((f) => path.basename(f, '.md')) }
}

function run({ input, build }) {
  if (typeof input !== 'string' || typeof build !== 'string') {
    return { ok: false, errors: ['intake needs --input <dir> and --build <dir>'] }
  }
  if (!fs.existsSync(input) || !fs.statSync(input).isDirectory()) {
    return { ok: false, errors: [`input folder not found: ${input}`] }
  }
  const errors = []
  const warnings = []
  const missing = {}

  const optionsPath = path.join(input, 'options.json')
  let options = null
  if (!fs.existsSync(optionsPath)) errors.push(`options.json not found in ${input}`)
  else {
    try {
      options = JSON.parse(fs.readFileSync(optionsPath, 'utf8'))
      errors.push(...optionErrors(options ?? {}))
    } catch (e) {
      errors.push(`options.json is not valid JSON: ${e.message}`)
    }
  }

  const { files, ids, dir: samplesDir } = listSamples(input)

  const headers = []
  files.forEach((file, i) => {
    const id = ids[i]
    const { header, body } = parseSample(fs.readFileSync(path.join(samplesDir, file), 'utf8').replace(/\r\n?/g, '\n'))
    headers.push(header)
    if (!body.trim()) errors.push(`sample ${id} has an empty body`)
    else if (QUOTED_REPLY.some((re) => re.test(body))) errors.push(`sample ${id} contains a quoted reply; remove the quoted text`)
    const gaps = REQUIRED_HEADER.filter((k) => !header[k])
    if (gaps.length) missing[id] = gaps
  })

  if (ids.length < REFUSE_BELOW) errors.push(`${ids.length} samples is too few; need at least ${REFUSE_BELOW}`)
  else if (ids.length < WARN_BELOW) {
    warnings.push(`only ${ids.length} samples; ${WARN_BELOW}+ gives a better profile (about 20 is ideal). You have ${situationCounts(headers)}.`)
  }

  const result = { ok: errors.length === 0, count: ids.length, ids, warnings, errors, missing }
  fs.mkdirSync(build, { recursive: true })
  if (options) fs.writeFileSync(path.join(build, 'options.json'), JSON.stringify(options, null, 2) + '\n')
  fs.writeFileSync(path.join(build, 'intake.json'), JSON.stringify(result, null, 2) + '\n')
  return result
}

export const commands = { intake: run }
