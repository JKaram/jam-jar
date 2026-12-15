import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { leftovers } from '../skills/build-voice-profile/scripts/commands/leftovers.mjs'

const VP = path.join(path.dirname(fileURLToPath(import.meta.url)), '../skills/build-voice-profile/scripts/vp.mjs')
const kinds = (raw, scrubbed) => leftovers(raw, scrubbed).map((f) => `${f.kind}:${f.match}`)
const H = (ctx) => `---\nchannel: slack\naudience: peer\npurpose: ask\ncontext: ${ctx}\n---\n`

test('flags email, url, phone, @handle left in scrubbed text', () => {
  const s = 'mail bo@example.com or see https://example.com/x, call +1 (555) 123-4567 or ping @bobby'
  assert.deepEqual(kinds('', s), [
    'email:bo@example.com', 'url:https://example.com/x', 'phone:+1 (555) 123-4567', 'handle:@bobby',
  ])
})
test('flags a mid-sentence capitalised word from raw that survives scrubbing', () => {
  assert.deepEqual(leftovers('thanks Dana for that', 'thanks Dana for that').map((f) => f.match), ['Dana'])
})
test('does not flag placeholders or sentence-initial capitals or "I"', () => {
  assert.deepEqual(leftovers('Thanks Dana. I agree', 'Thanks [NAME]. I agree'), [])
  assert.deepEqual(leftovers('so I think Dana', 'so I think [NAME]'), [])
})
test('does not flag weekdays, months, or all-caps acronyms', () => {
  const t = 'see you on Monday or in March, the API and the PR are fine'
  assert.deepEqual(leftovers(t, t), [])
})

function setup(scrubbed) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-left-'))
  const input = path.join(root, 'in')
  const build = path.join(root, 'build')
  fs.mkdirSync(input)
  fs.mkdirSync(path.join(build, 'scrubbed'), { recursive: true })
  fs.writeFileSync(path.join(input, '001.md'), H('about Dana') + 'ok thanks Dana')
  fs.writeFileSync(path.join(input, '002.md'), H('none') + 'hello there')
  for (const [id, text] of Object.entries(scrubbed)) fs.writeFileSync(path.join(build, 'scrubbed', `${id}.md`), text)
  return { input, build }
}
function run({ input, build }) {
  const r = spawnSync('node', [VP, 'leftovers', '--input', input, '--build', build], { encoding: 'utf8' })
  return JSON.parse(r.stdout)
}

test('reports samples with no scrubbed file', () => {
  const out = run(setup({ '001': H('about [NAME]') + 'ok thanks [NAME]' }))
  assert.equal(out.ok, true)
  assert.deepEqual(out.missing, ['002'])
  assert.deepEqual(out.flags, {})
})
test('checks the context header as well as the body', () => {
  const out = run(setup({ '001': H('about Dana') + 'ok thanks [NAME]', '002': H('none') + 'hello there' }))
  assert.deepEqual(out.missing, [])
  assert.deepEqual(out.flags['001'].map((f) => f.match), ['Dana'])
})

test('checks the purpose header too', () => {
  const head = (purpose) => `---\nchannel: slack\naudience: peer\npurpose: ${purpose}\n---\n`
  const d = setup({ '001': head('asking Dana for a review') + 'ok thanks [NAME]', '002': head('ask') + 'hello there' })
  fs.writeFileSync(path.join(d.input, '001.md'), head('asking Dana for a review') + 'ok thanks Dana')
  const out = run(d)
  assert.deepEqual(out.flags['001'].map((f) => f.match), ['Dana'])
})

test('a ticket ref scrubbed to #[NUMBER] is clean', () => {
  const raw = 'see #412 for the fix, and the auth pr (#418) before Friday'
  assert.deepEqual(leftovers(raw, 'see #[NUMBER] for the fix, and the auth pr (#[NUMBER]) before Friday'), [])
})
