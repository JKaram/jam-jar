import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { split } from '../skills/build-voice-profile/scripts/commands/split.mjs'

const VP = path.join(path.dirname(fileURLToPath(import.meta.url)), '../skills/build-voice-profile/scripts/vp.mjs')
const make = (channel, n, start = 1) =>
  Array.from({ length: n }, (_, i) => ({ id: `${channel}${String(start + i).padStart(3, '0')}`, channel }))
const chat = (n) => make('chat', n)
const email = (n) => make('email', n)
const all = (r) => [...r.samples, ...r.dev, ...r.test]
const countIn = (ids, prefix) => ids.filter((id) => id.startsWith(prefix)).length

test('20 samples split 13/3/4 with disjoint sets covering all ids', () => {
  const S = chat(20)
  const r = split(S)
  assert.deepEqual([r.samples.length, r.dev.length, r.test.length], [13, 3, 4])
  assert.deepEqual(all(r).sort(), S.map((s) => s.id).sort())
  assert.equal(new Set(all(r)).size, 20)
})

test('with 20 or more, at least 4 go to the final test and 2 to tuning, keeping 2 training per channel', () => {
  const r = split([...chat(12), ...email(8)])
  assert.ok(r.test.length >= 4, `test ${r.test.length}`)
  assert.ok(r.dev.length >= 2, `dev ${r.dev.length}`)
  assert.ok(countIn(r.samples, 'chat') >= 2 && countIn(r.samples, 'email') >= 2)
  assert.deepEqual(r.warnings, [])
  const many = split([...chat(10), ...email(4), ...make('other', 3), ...make('x', 3)])
  assert.ok(many.test.length >= 4 && many.dev.length >= 2)
})

test('below 20 the final test keeps its old minimum of 2', () => {
  const r = split(chat(19))
  assert.deepEqual([r.samples.length, r.dev.length, r.test.length], [15, 2, 2])
})

test('deterministic for a seed, different across seeds', () => {
  const S = [...chat(20), ...email(10)]
  assert.deepEqual(split(S, 7), split(S, 7))
  assert.notDeepEqual(split(S, 7), split(S, 8))
})

test('channel with 2 samples keeps both in training', () => {
  const r = split([...chat(16), ...email(2)])
  assert.equal(countIn(r.samples, 'email'), 2)
})

test('dev and test each have at least 2 when total >= 6, keeping 2 training per channel', () => {
  const r = split(chat(6))
  assert.deepEqual([r.samples.length, r.dev.length, r.test.length], [2, 2, 2])
  const r2 = split([...chat(8), ...email(3)])
  assert.ok(r2.dev.length >= 2 && r2.test.length >= 2)
  assert.ok(countIn(r2.samples, 'email') >= 2)
})

const noEmptyChannel = (r, S) => {
  for (const c of new Set(S.map((s) => s.channel))) assert.ok(countIn(r.samples, c) >= 1, `channel ${c} has no training`)
}

test('three channels of 2: no channel loses all training; warns that dev/test are small', () => {
  const S = [...chat(2), ...email(2), ...make('other', 2)]
  const r = split(S)
  noEmptyChannel(r, S)
  assert.ok(r.dev.length < 2 || r.test.length < 2)
  assert.ok(r.warnings.length >= 1)
  assert.ok(r.warnings.every((w) => !/held-out/.test(w)))
})

test('three channels of 1: nothing set aside from single-sample channels', () => {
  const S = ['chat', 'email', 'other'].flatMap((c) => make(c, 1))
  const r = split(S)
  noEmptyChannel(r, S)
  assert.equal(r.dev.length + r.test.length, 0)
})

test('a 1-sample channel is never a donor', () => {
  const S = [...chat(4), ...email(1), ...make('other', 1)]
  const r = split(S)
  noEmptyChannel(r, S)
  assert.equal(countIn(r.samples, 'email'), 1)
  assert.ok(r.warnings.length >= 1)
})

test('no warnings when dev and test reach 2', () => {
  assert.deepEqual(split(chat(20)).warnings, [])
  assert.deepEqual(split(chat(6)).warnings, [])
})

test('mixed 2- and 1-sample channels keep one training each', () => {
  const S = [...chat(3), ...email(2), ...make('other', 1)]
  noEmptyChannel(split(S), S)
})

test('below 6 samples nothing is forced out of training', () => {
  assert.equal(split(chat(5)).samples.length, 5)
})

function add(build, entries) {
  for (const { id, channel } of entries) {
    const head = channel ? `---\nchannel: ${channel}\naudience: peer\n---\n` : ''
    fs.writeFileSync(path.join(build, 'scrubbed', `${id}.md`), `${head}text ${id}`)
  }
}
function setup(entries) {
  const build = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-split-'))
  fs.mkdirSync(path.join(build, 'scrubbed'))
  add(build, entries)
  return build
}
function vp(build, ...extra) {
  const r = spawnSync('node', [VP, 'split', '--build', build, ...extra], { encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}
const ls = (build, d) => fs.readdirSync(path.join(build, d)).map((f) => f.replace('.md', '')).sort()

test('CLI copies files into samples/dev/test and writes split.json; missing channel is other', () => {
  const build = setup([...chat(12), { id: 'x1', channel: '' }, { id: 'x2', channel: '' }])
  const { status, out } = vp(build, '--seed', '3')
  assert.equal(status, 0)
  assert.equal(out.seed, 3)
  const saved = JSON.parse(fs.readFileSync(path.join(build, 'split.json')))
  assert.deepEqual(saved, { seed: 3, samples: out.samples, dev: out.dev, test: out.test })
  for (const k of ['samples', 'dev', 'test']) assert.deepEqual(ls(build, k), saved[k])
  assert.ok(saved.samples.includes('x1') && saved.samples.includes('x2'))
})

test('existing split.json is reused; new ids go to samples', () => {
  const build = setup(chat(20))
  const first = vp(build, '--seed', '5').out
  add(build, make('chat', 2, 21))
  const second = vp(build, '--seed', '99').out
  assert.deepEqual(second.dev, first.dev)
  assert.deepEqual(second.test, first.test)
  assert.deepEqual(second.samples, [...first.samples, 'chat021', 'chat022'].sort())
  assert.equal(second.seed, 5)
  assert.deepEqual(ls(build, 'samples'), second.samples)
})

test('--reset with a new seed produces a fresh assignment', () => {
  const build = setup(chat(30))
  const first = vp(build, '--seed', '1').out
  const second = vp(build, '--seed', '2', '--reset').out
  assert.equal(second.seed, 2)
  assert.notDeepEqual(second.dev, first.dev)
  assert.deepEqual(ls(build, 'dev'), second.dev)
  assert.equal(new Set(all(second)).size, 30)
})

const DERIVED = ['runs', 'pairs.json', 'blind-answers.json', 'blind-result.json', 'evidence.json', 'evidence.md',
  'compile-map.json', 'profile', 'gists.json', 'questions.json', 'answers.json', 'measures.json']

test('--reset deletes every derived file and folder, and only those', () => {
  const build = setup(chat(20))
  vp(build)
  for (const f of DERIVED) {
    if (f.includes('.')) fs.writeFileSync(path.join(build, f), '{}')
    else fs.mkdirSync(path.join(build, f, 'inner'), { recursive: true })
  }
  fs.writeFileSync(path.join(build, 'options.json'), '{}')
  fs.writeFileSync(path.join(build, 'intake.json'), '{}')
  fs.writeFileSync(path.join(path.dirname(build), 'pairs.json'), 'outside')
  const { status, out } = vp(build, '--reset', '--seed', '4')
  assert.equal(status, 0)
  assert.deepEqual([...out.removed].sort(), [...DERIVED].sort())
  for (const f of DERIVED) assert.ok(!fs.existsSync(path.join(build, f)), `${f} still there`)
  assert.deepEqual(fs.readdirSync(build).sort(), ['dev', 'intake.json', 'options.json', 'samples', 'scrubbed', 'split.json', 'test'])
  assert.ok(fs.existsSync(path.join(path.dirname(build), 'pairs.json')))
  assert.equal(fs.readdirSync(path.join(build, 'scrubbed')).length, 20)
})

test('without --reset nothing derived is removed', () => {
  const build = setup(chat(20))
  vp(build)
  fs.writeFileSync(path.join(build, 'answers.json'), '[]')
  const { out } = vp(build)
  assert.deepEqual(out.removed, [])
  assert.ok(fs.existsSync(path.join(build, 'answers.json')))
})

test('errors without --build or scrubbed folder', () => {
  assert.equal(spawnSync('node', [VP, 'split'], { encoding: 'utf8' }).status, 1)
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-split-'))
  assert.equal(vp(empty).status, 1)
})

test('corrupt split.json returns ok:false naming the file', () => {
  const build = setup(chat(10))
  fs.writeFileSync(path.join(build, 'split.json'), '{nope')
  const { status, out } = vp(build)
  assert.equal(status, 1)
  assert.equal(out.ok, false)
  assert.match(out.errors[0], /split\.json/)
})

test('a sample labelled teams, Slack or Google Chat groups with chat', () => {
  const ids = chat(20).map((s) => s.id)
  const spelled = ids.map((id, i) => ({ id, channel: ['chat', 'teams', 'Slack', 'Google Chat'][i % 4] }))
  assert.deepEqual(split(spelled), split(ids.map((id) => ({ id, channel: 'chat' }))))
})
