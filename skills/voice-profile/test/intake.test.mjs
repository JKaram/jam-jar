import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const VP = path.join(path.dirname(fileURLToPath(import.meta.url)), '../skills/build-voice-profile/scripts/vp.mjs')
const HEADER = '---\nchannel: chat\naudience: peer\npurpose: ask\n---\n'

function setup(n, { name = 'my-voice', body = (id) => `message number ${id}`, header = () => HEADER, options = {} } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-intake-'))
  const input = path.join(root, 'in')
  fs.mkdirSync(input)
  fs.writeFileSync(path.join(input, 'options.json'), JSON.stringify({ name, person: 'Jo', keepSamples: true, channels: ['chat'], ...options }))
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
test('intake flags quoted email threads', () => {
  const threads = [
    'thanks\n>earlier text',
    'see below\n\n-----Original Message-----\nFrom: Sam\nhello',
    'ok\n\nFrom: Sam Smith\nSent: Monday, 5 January 2026 10:00\nTo: Jo\nSubject: hi',
    'ok\n\nFrom: Sam Smith <sam@example.com>\nTo: Jo\nCc: Al\nSent: Monday\nhi',
    'ok\n________________________________\nFrom: Sam',
    'thanks\nOn Mon, Jan 5, 2026 at 10:00 AM Sam Smith <\nsam@example.com> wrote:\nhi',
  ]
  for (const quoted of threads) {
    const { out } = intake(setup(12, { body: (id) => (id === '004' ? quoted : 'fine') }))
    assert.equal(out.ok, false, quoted)
    assert.match(out.errors.join('\n'), /004/)
  }
})
test('ordinary lines that look a little like threads pass', () => {
  for (const body of ['From: the team\nthanks all', 'sent it - 5 > 3', 'a short_line_here']) {
    const { out } = intake(setup(12, { body: (id) => (id === '004' ? body : 'fine') }))
    assert.equal(out.ok, true, body)
  }
})
test('intake checks person, keepSamples and channels in options.json', () => {
  for (const [options, field] of [
    [{ person: '' }, 'person'], [{ person: 3 }, 'person'], [{ person: undefined }, 'person'],
    [{ keepSamples: 'no' }, 'keepSamples'], [{ keepSamples: undefined }, 'keepSamples'],
    [{ channels: 'chat' }, 'channels'], [{ channels: ['chat', 2] }, 'channels'],
  ]) {
    const { status, out } = intake(setup(12, { options }))
    assert.equal(status, 1, JSON.stringify(options))
    assert.match(out.errors.join('\n'), new RegExp(`"${field}"`))
  }
  assert.equal(intake(setup(12, { options: { keepSamples: false, channels: [] } })).status, 0)
})
test('the below-10 warning counts messages per channel and audience', () => {
  const header = (id) => (id <= '005' ? HEADER : id <= '007' ? '---\nchannel: email\naudience: manager\n---\n' : '')
  const { out } = intake(setup(8, { header }))
  assert.match(out.warnings[0], /5 chat to peer, 2 email to manager, 1 not labelled yet/)
})
test('intake rejects empty body', () => {
  const { out } = intake(setup(12, { body: (id) => (id === '002' ? '  \n' : 'fine') }))
  assert.equal(out.ok, false)
  assert.match(out.errors.join('\n'), /002.*empty/)
})
test('intake reports missing header fields per sample', () => {
  const { out } = intake(setup(12, { header: (id) => (id === '003' ? '---\nchannel: chat\n---\n' : HEADER) }))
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
test('a channel: teams sample is reported as chat', () => {
  const header = (id) => (id <= '003' ? '---\nchannel: teams\naudience: peer\n---\n' : HEADER)
  const { out } = intake(setup(8, { header }))
  assert.match(out.warnings[0], /8 chat to peer/)
})
