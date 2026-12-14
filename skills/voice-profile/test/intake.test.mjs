import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const VP = path.join(path.dirname(fileURLToPath(import.meta.url)), '../skills/build-voice-profile/scripts/vp.mjs')
const HEADER = '---\nchannel: slack\naudience: peer\npurpose: ask\n---\n'

function setup(n, { name = 'my-voice', body = (id) => `message number ${id}`, header = () => HEADER } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-intake-'))
  const input = path.join(root, 'in')
  fs.mkdirSync(input)
  fs.writeFileSync(path.join(input, 'options.json'), JSON.stringify({ name, keepSamples: true, channels: ['slack'] }))
  for (let i = 1; i <= n; i++) {
    const id = String(i).padStart(3, '0')
    fs.writeFileSync(path.join(input, `${id}.md`), header(id) + body(id))
  }
  return { input, build: path.join(root, 'build') }
}
function intake({ input, build }) {
  const r = spawnSync('node', [VP, 'intake', '--input', input, '--build', build], { encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}

test('intake accepts a valid folder', () => {
  const d = setup(12)
  const { status, out } = intake(d)
  assert.equal(status, 0)
  assert.equal(out.ok, true)
  assert.equal(out.count, 12)
  assert.deepEqual(out.ids, [...out.ids].sort())
  assert.equal(out.ids[0], '001')
  assert.deepEqual(out.warnings, [])
  assert.equal(JSON.parse(fs.readFileSync(path.join(d.build, 'options.json'))).name, 'my-voice')
  assert.equal(JSON.parse(fs.readFileSync(path.join(d.build, 'intake.json'))).count, 12)
  assert.deepEqual(fs.readdirSync(d.build).sort(), ['intake.json', 'options.json'])
})
test('intake warns under 10 and refuses under 6', () => {
  const warn = intake(setup(8))
  assert.equal(warn.out.ok, true)
  assert.equal(warn.out.warnings.length, 1)
  const refuse = intake(setup(5))
  assert.equal(refuse.status, 1)
  assert.equal(refuse.out.ok, false)
})
test('intake rejects bad profile name', () => {
  const { out } = intake(setup(12, { name: 'My Voice' }))
  assert.equal(out.ok, false)
  assert.match(out.errors.join('\n'), /My Voice/)
})
test('intake flags quoted replies', () => {
  for (const quoted of ['thanks\n> earlier text', 'thanks\nOn Mon, Jan 5, Sam wrote:\nhi']) {
    const { out } = intake(setup(12, { body: (id) => (id === '004' ? quoted : 'fine') }))
    assert.equal(out.ok, false)
    assert.match(out.errors.join('\n'), /004/)
  }
})
test('intake rejects empty body', () => {
  const { out } = intake(setup(12, { body: (id) => (id === '002' ? '  \n' : 'fine') }))
  assert.equal(out.ok, false)
  assert.match(out.errors.join('\n'), /002.*empty/)
})
test('intake reports missing header fields per sample', () => {
  const { out } = intake(setup(12, { header: (id) => (id === '003' ? '---\nchannel: slack\n---\n' : HEADER) }))
  assert.deepEqual(out.missing, { '003': ['audience', 'purpose'] })
  assert.equal(out.ok, true)
})
test('nonexistent input dir gives JSON error on stdout and exit 1', () => {
  const { status, out } = intake({ input: path.join(os.tmpdir(), 'vp-no-such-dir'), build: path.join(os.tmpdir(), 'vp-b') })
  assert.equal(status, 1)
  assert.equal(out.ok, false)
  assert.match(out.errors[0], /vp-no-such-dir/)
})
test('unreadable sample is reported as JSON, not a stack trace', () => {
  const d = setup(12)
  fs.mkdirSync(path.join(d.input, '013.md'))
  const { status, out } = intake(d)
  assert.equal(status, 1)
  assert.equal(out.ok, false)
  assert.ok(out.errors.length > 0)
})
test('unknown command exits 1', () => {
  const r = spawnSync('node', [VP, 'nope'], { encoding: 'utf8' })
  assert.equal(r.status, 1)
})
