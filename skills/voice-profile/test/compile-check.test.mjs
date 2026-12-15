import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { checkCompiled } from '../skills/build-voice-profile/scripts/commands/compile-check.mjs'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../skills/build-voice-profile')
const VP = path.join(ROOT, 'scripts/vp.mjs')
const TEMPLATE = fs.readFileSync(path.join(ROOT, 'templates/profile-SKILL.md'), 'utf8')

const evidence = { claims: [{ id: 'V1' }, { id: 'S1' }, { id: 'A1' }], gaps: [] }
const map = [
  { rule: 'Opens with the answer, no greeting.', claims: ['V1'] },
  { rule: 'Keeps it to two sentences.', claims: ['V1'] },
  { rule: 'Drops the sign-off in Slack.', claims: ['S1'] },
  { rule: 'Never uses exclamation marks.', claims: ['A1'] },
]
const options = { name: 'my-voice', keepSamples: true }

function skill({ longer = true, extra = '', name = 'my-voice', headings } = {}) {
  const h = headings ?? ['## How Sam differs from default AI writing', '## Voice', '## By situation', '## Avoid', '## Examples', ...(longer ? ['## Longer drafts'] : []), '## Feedback']
  const bodies = {
    0: '- Opens with the answer, no greeting.',
    1: '- Keeps it to two sentences.',
    2: '- Drops the sign-off in Slack.',
    3: '- Never uses exclamation marks.',
  }
  const sections = h.map((x, i) => `${x}\n${bodies[i] ?? 'Some text.'}\n`).join('\n')
  return `---\nname: ${name}\ndescription: Writes in Sam's voice.\n---\n\n# Writing as Sam\n\n${sections}\n${extra}`
}

test('passes a valid compiled profile', () => {
  const r = checkCompiled(skill(), map, evidence, options)
  assert.deepEqual(r.errors, [])
  assert.equal(r.ok, true)
  assert.ok(r.bodyWords > 0)
})

test('fails over 600 words', () => {
  const r = checkCompiled(skill({ extra: 'word '.repeat(600) }), map, evidence, options)
  assert.equal(r.ok, false)
  assert.match(r.errors.join('\n'), /600/)
})

test('a leftover HTML comment or template placeholder is an error', () => {
  const comment = checkCompiled(skill({ extra: '<!-- Bullets: fill me in -->' }), map, evidence, options)
  assert.equal(comment.ok, false)
  assert.match(comment.errors.join('\n'), /<!--/)
  const placeholder = checkCompiled(skill({ extra: 'Append it to `{{feedbackPath}}`.' }), map, evidence, options)
  assert.equal(placeholder.ok, false)
  assert.match(placeholder.errors.join('\n'), /\{\{feedbackPath\}\}/)
  const inFrontmatter = checkCompiled(skill({ name: '{{name}}' }), map, evidence, {})
  assert.match(inFrontmatter.errors.join('\n'), /\{\{name\}\}/)
})

test('fails on an unmapped rule bullet', () => {
  const r = checkCompiled(skill().replace('Keeps it to two sentences.', 'Keeps it short.'), map, evidence, options)
  assert.equal(r.ok, false)
  assert.match(r.errors.join('\n'), /Keeps it short/)
})

test('fails on a map entry citing unknown claim', () => {
  const r = checkCompiled(skill(), [...map.slice(0, 3), { rule: 'Never uses exclamation marks.', claims: ['A9'] }], evidence, options)
  assert.equal(r.ok, false)
  assert.match(r.errors.join('\n'), /A9/)
})

test('fails on missing or reordered heading', () => {
  const missing = checkCompiled(skill({ headings: ['## How Sam differs from default AI writing', '## Voice', '## By situation', '## Avoid', '## Longer drafts', '## Feedback'] }), map, evidence, options)
  assert.equal(missing.ok, false)
  const reordered = checkCompiled(skill({ headings: ['## How Sam differs from default AI writing', '## By situation', '## Voice', '## Avoid', '## Examples', '## Longer drafts', '## Feedback'] }), map, evidence, options)
  assert.equal(reordered.ok, false)
  assert.match(reordered.errors.join('\n'), /headings/)
})

test('opt-out profile without "Longer drafts" passes', () => {
  const r = checkCompiled(skill({ longer: false }), map, evidence, { name: 'my-voice', keepSamples: false })
  assert.deepEqual(r.errors, [])
  assert.equal(checkCompiled(skill({ longer: false }), map, evidence, options).ok, false)
})

test('fails when frontmatter name differs from options', () => {
  assert.equal(checkCompiled(skill({ name: 'other' }), map, evidence, options).ok, false)
})

test('malformed input returns errors without throwing', () => {
  for (const bad of [null, {}, [null], [{ rule: 1, claims: [] }], [{ rule: 'x' }]]) {
    assert.equal(checkCompiled(skill(), bad, evidence, options).ok, false)
  }
  assert.equal(checkCompiled(skill(), map, { claims: 'no' }, options).ok, false)
  assert.equal(checkCompiled('no frontmatter', map, evidence, options).ok, false)
  assert.equal(checkCompiled(undefined, map, evidence, options).ok, false)
})

test('template has the exact headings in order and its fixed copy', () => {
  const heads = TEMPLATE.match(/^## .*$/gm)
  assert.deepEqual(heads, ['## How {{person}} differs from default AI writing', '## Voice', '## By situation', '## Avoid', '## Examples', '## Longer drafts', '## Feedback'])
  assert.match(TEMPLATE, /\{\{feedbackPath\}\}/)
  assert.match(TEMPLATE, /Never read anything under `\{\{home\}\}\/voice-profiles\/`/)
  assert.match(TEMPLATE, /examples\/<channel>\.md/)
  // Appending must not need a Read under voice-profiles/: a one-line shell >> is the one exception.
  const append = TEMPLATE.match(/Append the agreed change[^\n]*?(?<=\.)(?= )/)?.[0] ?? ''
  assert.match(append, />> "\{\{feedbackPath\}\}"/)
  assert.match(append, /one exception/)
  assert.doesNotMatch(TEMPLATE, /held-out|claims|evidence/i)
})

test('vp compile-check reads the build folder', () => {
  const build = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-cc-'))
  fs.mkdirSync(path.join(build, 'profile'))
  fs.writeFileSync(path.join(build, 'options.json'), JSON.stringify(options))
  fs.writeFileSync(path.join(build, 'evidence.json'), JSON.stringify(evidence))
  fs.writeFileSync(path.join(build, 'compile-map.json'), JSON.stringify(map))
  fs.writeFileSync(path.join(build, 'profile/SKILL.md'), skill())
  const run = () => spawnSync('node', [VP, 'compile-check', '--build', build], { encoding: 'utf8' })
  let r = run()
  assert.equal(r.status, 0)
  assert.equal(JSON.parse(r.stdout).ok, true)
  fs.writeFileSync(path.join(build, 'compile-map.json'), '{oops')
  r = run()
  assert.equal(r.status, 1)
  assert.equal(JSON.parse(r.stdout).ok, false)
})
