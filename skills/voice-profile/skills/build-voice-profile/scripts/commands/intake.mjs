import fs from 'node:fs'
import path from 'node:path'
import { parseSample } from '../lib/frontmatter.mjs'

const NAME_RE = /^[a-z][a-z0-9-]{1,40}$/
const REQUIRED_HEADER = ['channel', 'audience', 'purpose']
const WARN_BELOW = 10
const REFUSE_BELOW = 6
const QUOTED_REPLY = /^>[ \t]|^On .+ wrote:$/m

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
      if (!NAME_RE.test(options.name ?? '')) errors.push(`profile name "${options.name}" must match ${NAME_RE}`)
    } catch (e) {
      errors.push(`options.json is not valid JSON: ${e.message}`)
    }
  }

  const { files, ids, dir: samplesDir } = listSamples(input)

  files.forEach((file, i) => {
    const id = ids[i]
    const { header, body } = parseSample(fs.readFileSync(path.join(samplesDir, file), 'utf8'))
    if (!body.trim()) errors.push(`sample ${id} has an empty body`)
    else if (QUOTED_REPLY.test(body)) errors.push(`sample ${id} contains a quoted reply; remove the quoted text`)
    const gaps = REQUIRED_HEADER.filter((k) => !header[k])
    if (gaps.length) missing[id] = gaps
  })

  if (ids.length < REFUSE_BELOW) errors.push(`${ids.length} samples is too few; need at least ${REFUSE_BELOW}`)
  else if (ids.length < WARN_BELOW) warnings.push(`only ${ids.length} samples; ${WARN_BELOW}+ gives a better profile (about 20 is ideal)`)

  const result = { ok: errors.length === 0, count: ids.length, ids, warnings, errors, missing }
  fs.mkdirSync(build, { recursive: true })
  if (options) fs.writeFileSync(path.join(build, 'options.json'), JSON.stringify(options, null, 2) + '\n')
  fs.writeFileSync(path.join(build, 'intake.json'), JSON.stringify(result, null, 2) + '\n')
  return result
}

export const commands = { intake: run }
