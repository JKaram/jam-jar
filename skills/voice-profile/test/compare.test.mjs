import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { measure } from '../skills/build-voice-profile/scripts/commands/measure.mjs'
import { compareMeasures } from '../skills/build-voice-profile/scripts/commands/compare.mjs'

const VP = path.join(path.dirname(fileURLToPath(import.meta.url)), '../skills/build-voice-profile/scripts/vp.mjs')
const flagged = (rows) => rows.filter((r) => r.flagged).map((r) => r.key)
const words = (n) => Array.from({ length: n }, () => 'word').join(' ')

test('identical sets flag nothing', () => {
  const m = measure(['Hi\n\nSounds good. Thanks!\n\nJo', 'ok, will do', 'Can you check?'])
  assert.deepEqual(flagged(compareMeasures(m, m)), [])
})

test('doubling length flags words_median', () => {
  const real = measure([words(20), words(20), words(20)])
  const draft = measure([words(40), words(40), words(40)])
  assert.ok(flagged(compareMeasures(real, draft)).includes('words_median'))
})

test('small absolute diff on short messages not flagged', () => {
  const rows = compareMeasures(measure(['two words', 'two words']), measure([words(4), words(4)]))
  assert.ok(!flagged(rows).includes('words_median'))
})

test('rate gap over 0.25 flags, under does not', () => {
  const real = measure(['a!', 'b', 'c', 'd'])
  assert.ok(flagged(compareMeasures(real, measure(['a!', 'b!', 'c!', 'd']))).includes('exclamation_rate'))
  assert.ok(!flagged(compareMeasures(real, measure(['a!', 'b!', 'c', 'd']))).includes('exclamation_rate'))
})

test('different top greeting flagged', () => {
  const real = measure(['Hey\nbody one\nJo', 'Hey\nbody two\nJo'])
  const draft = measure(['Hello\nbody one\nJo', 'Hello\nbody two\nJo'])
  assert.deepEqual(flagged(compareMeasures(real, draft)), ['greetings'])
})

function setup(dev, drafts) {
  const build = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-compare-'))
  fs.mkdirSync(path.join(build, 'dev'))
  fs.mkdirSync(path.join(build, 'runs/tune-1/drafts'), { recursive: true })
  for (const [id, channel, body] of dev) fs.writeFileSync(path.join(build, 'dev', `${id}.md`), `---\nchannel: ${channel}\n---\n${body}\n`)
  for (const [id, body] of drafts) fs.writeFileSync(path.join(build, 'runs/tune-1/drafts', `${id}.md`), `${body}\n`)
  return build
}
const vp = (build) => {
  const r = spawnSync('node', [VP, 'compare', '--build', build, '--run', '1'], { encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}

test('compare writes compare.json grouped by channel and all', () => {
  const build = setup(
    [['a', 'slack', 'ok sure'], ['b', 'slack', 'sounds good'], ['c', 'email', 'Hello there, thanks.']],
    [['a', 'ok sure'], ['b', 'sounds good'], ['c', 'Hello there, thanks.']],
  )
  const { status, out } = vp(build)
  assert.equal(status, 0)
  assert.deepEqual(Object.keys(out.groups).sort(), ['all', 'slack'])
  assert.equal(out.flaggedCount, 0)
  const file = JSON.parse(fs.readFileSync(path.join(build, 'runs/tune-1/compare.json'), 'utf8'))
  assert.deepEqual(file, { groups: out.groups, flaggedCount: 0 })
})

test('missing draft for a dev id is an error', () => {
  const build = setup([['a', 'slack', 'ok'], ['b', 'slack', 'sure']], [['a', 'ok']])
  const { status, out } = vp(build)
  assert.equal(status, 1)
  assert.equal(out.ok, false)
  assert.match(out.errors[0], /\bb\b/)
})

test('draft with no matching dev id is an error', () => {
  const build = setup([['a', 'slack', 'ok']], [['a', 'ok'], ['zzz', 'x']])
  const { out } = vp(build)
  assert.equal(out.ok, false)
  assert.match(out.errors[0], /zzz/)
})

test('a draft with frontmatter is measured by its body', () => {
  const build = setup([['a', 'slack', 'ok'], ['b', 'slack', 'sure']], [['a', '---\nchannel: slack\n---\nok'], ['b', 'sure']])
  const { status, out } = vp(build)
  assert.equal(status, 0)
  assert.equal(out.flaggedCount, 0)
})

test("the person's name in a draft is measured as [NAME]", () => {
  const build = setup(
    [['a', 'email', 'Done.\nThanks,\n[NAME]'], ['b', 'email', 'Sent.\nThanks,\n[NAME]']],
    [['a', 'Done.\nThanks,\nTam'], ['b', 'Sent.\nThanks,\nTam']],
  )
  fs.writeFileSync(path.join(build, 'options.json'), JSON.stringify({ name: 'my-voice', person: 'Tam' }))
  const { status, out } = vp(build)
  assert.equal(status, 0)
  assert.equal(out.flaggedCount, 0)
})
