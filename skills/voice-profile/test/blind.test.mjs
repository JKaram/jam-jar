import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { score } from '../skills/build-voice-profile/scripts/commands/blind.mjs'

const VP = path.join(path.dirname(fileURLToPath(import.meta.url)), '../skills/build-voice-profile/scripts/vp.mjs')
const vp = (...args) => {
  const r = spawnSync('node', [VP, ...args], { encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout), stdout: r.stdout }
}

function setup(count = 6, { skipDraft } = {}) {
  const build = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-blind-'))
  fs.mkdirSync(path.join(build, 'test'))
  fs.mkdirSync(path.join(build, 'runs/blind/drafts'), { recursive: true })
  for (let i = 1; i <= count; i++) {
    const id = `s${i}`
    fs.writeFileSync(path.join(build, 'test', `${id}.md`), `---\nchannel: slack\naudience: peer\npurpose: ask for a review\ncontext: SECRET-CONTEXT-${i}\n---\nREAL body ${i}\n`)
    if (id !== skipDraft) fs.writeFileSync(path.join(build, 'runs/blind/drafts', `${id}.md`), `DRAFT body ${i}\n`)
  }
  return build
}

const readPairs = (build) => JSON.parse(fs.readFileSync(path.join(build, 'pairs.json'), 'utf8'))

test('pairs cover every test sample once', () => {
  const build = setup()
  const { status, out } = vp('blind-pairs', '--build', build)
  assert.equal(status, 0)
  assert.deepEqual(out.pairs.map((p) => p.n), [1, 2, 3, 4, 5, 6])
  const pairs = readPairs(build)
  assert.deepEqual(pairs.map((p) => p.sample).sort(), ['s1', 's2', 's3', 's4', 's5', 's6'])
  pairs.forEach((p, i) => {
    const shown = out.pairs[i]
    const num = p.sample.slice(1)
    assert.equal(shown[p.real], `REAL body ${num}`)
    assert.equal(shown[p.real === 'A' ? 'B' : 'A'], `DRAFT body ${num}`)
    assert.deepEqual(shown.situation, { channel: 'slack', audience: 'peer', purpose: 'ask for a review' })
  })
})

test('A/B assignment is seeded and roughly balanced', () => {
  const run = (seed) => {
    const build = setup(8)
    vp('blind-pairs', '--build', build, '--seed', seed)
    return readPairs(build)
  }
  assert.deepEqual(run('7'), run('7'))
  assert.equal(run('7').filter((p) => p.real === 'A').length, 4)
  assert.notDeepEqual(run('7'), run('8'))
})

test('printed pairs carry no real/draft label, id or context', () => {
  const { out, stdout } = vp('blind-pairs', '--build', setup())
  for (const p of out.pairs) assert.deepEqual(Object.keys(p).sort(), ['A', 'B', 'n', 'situation'])
  assert.doesNotMatch(stdout, /"real"|"sample"|SECRET-CONTEXT|"s\d"/)
})

test('scores spotted, fooled, cant-tell', () => {
  const pairs = [
    { sample: 's1', real: 'A' }, { sample: 's2', real: 'B' }, { sample: 's3', real: 'A' }, { sample: 's4', real: 'B' },
  ]
  assert.deepEqual(score(pairs, { 1: 'A', 2: 'A', 3: 'cant-tell', 4: 'B' }), {
    total: 4, spotted: 2, fooled: 1, cantTell: 1, spottedSamples: ['s1', 's4'],
  })
})

test('blind-score writes result with a plain summary', () => {
  const build = setup(4)
  vp('blind-pairs', '--build', build)
  const pairs = readPairs(build)
  const other = (l) => (l === 'A' ? 'B' : 'A')
  const write = (answers) => fs.writeFileSync(path.join(build, 'blind-answers.json'), JSON.stringify(answers))
  write({ 1: pairs[0].real, 2: pairs[1].real, 3: other(pairs[2].real), 4: 'cant-tell' })
  let { out } = vp('blind-score', '--build', build)
  assert.equal(out.spotted, 2)
  assert.match(out.summary, /^You picked out your own message in 2 of 4 pairs\. That's close to guessing/)
  const saved = JSON.parse(fs.readFileSync(path.join(build, 'blind-result.json'), 'utf8'))
  assert.deepEqual(saved.spottedSamples, [pairs[0].sample, pairs[1].sample])
  write(Object.fromEntries(pairs.map((p, i) => [i + 1, p.real])))
  out = vp('blind-score', '--build', build).out
  assert.match(out.summary, /^You spotted your own message in 4 of 4 pairs, so the drafts still sound different from you\.$/)
  assert.doesNotMatch(out.summary, /held-out|claims|evidence/)
})

test('blind-score rejects missing and invalid answers', () => {
  const build = setup(3)
  vp('blind-pairs', '--build', build)
  const answers = path.join(build, 'blind-answers.json')
  fs.writeFileSync(answers, JSON.stringify({ 1: 'A', 3: 'B' }))
  let r = vp('blind-score', '--build', build)
  assert.equal(r.status, 1)
  assert.deepEqual(r.out.errors, ['no answer for pair 2'])
  fs.writeFileSync(answers, JSON.stringify({ 1: 'A', 2: 'maybe', 3: 'B', 4: 'A' }))
  r = vp('blind-score', '--build', build)
  assert.deepEqual(r.out.errors, ['answer for pair 2 must be A, B or cant-tell', 'answer for pair 4 does not match any pair'])
  fs.writeFileSync(answers, '["A"]')
  assert.equal(vp('blind-score', '--build', build).status, 1)
})

test('errors if a test sample has no draft', () => {
  const build = setup(3, { skipDraft: 's2' })
  const { status, out } = vp('blind-pairs', '--build', build)
  assert.equal(status, 1)
  assert.deepEqual(out.errors, ['no draft for test message s2'])
  assert.ok(!fs.existsSync(path.join(build, 'pairs.json')))
})

test('with an odd count, the extra real message lands in A for some seeds and B for others', () => {
  const extra = new Set()
  for (let seed = 1; seed <= 30; seed++) {
    const build = setup(5)
    vp('blind-pairs', '--build', build, '--seed', String(seed))
    const a = readPairs(build).filter((p) => p.real === 'A').length
    assert.ok(a === 2 || a === 3, `seed ${seed}: ${a} in A`)
    extra.add(a === 3 ? 'A' : 'B')
  }
  assert.deepEqual([...extra].sort(), ['A', 'B'])
})

test('CRLF bodies are shown with LF line ends', () => {
  const build = setup(2)
  fs.writeFileSync(path.join(build, 'test', 's1.md'), '---\r\nchannel: slack\r\n---\r\nline one\r\nline two\r\n')
  fs.writeFileSync(path.join(build, 'runs/blind/drafts', 's1.md'), 'draft one\r\ndraft two\r\n')
  const { out, stdout } = vp('blind-pairs', '--build', build)
  const i = readPairs(build).findIndex((p) => p.sample === 's1')
  assert.deepEqual([out.pairs[i].A, out.pairs[i].B].sort(), ['draft one\ndraft two', 'line one\nline two'])
  assert.doesNotMatch(stdout, /\\r/)
})

test("the person's name in a draft becomes [NAME], whole word and case-sensitive", () => {
  const build = setup(1)
  fs.writeFileSync(path.join(build, 'options.json'), JSON.stringify({ name: 'my-voice', person: 'Tam' }))
  fs.writeFileSync(path.join(build, 'runs/blind/drafts', 's1.md'), 'on it\nThanks,\nTam\nTammy and tam stay\n')
  const { out } = vp('blind-pairs', '--build', build)
  const draft = readPairs(build)[0].real === 'A' ? out.pairs[0].B : out.pairs[0].A
  assert.equal(draft, 'on it\nThanks,\n[NAME]\nTammy and tam stay')
})

test('without options.json the draft is left as it is', () => {
  const build = setup(1)
  fs.writeFileSync(path.join(build, 'runs/blind/drafts', 's1.md'), 'Thanks,\nTam\n')
  const { status, out } = vp('blind-pairs', '--build', build)
  assert.equal(status, 0)
  assert.ok([out.pairs[0].A, out.pairs[0].B].includes('Thanks,\nTam'))
})
