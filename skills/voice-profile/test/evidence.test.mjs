import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { verifyEvidence, renderEvidence } from '../skills/build-voice-profile/scripts/commands/evidence.mjs'

const VP = path.join(path.dirname(fileURLToPath(import.meta.url)), '../skills/build-voice-profile/scripts/vp.mjs')

const bodies = {
  '001': "can't thursday, sorry",
  '002': 'Thanks so much! 🎉 See you then',
  '003': 'quick note: ship it',
  '004': 'fourth message here',
}
const claim = (over = {}) => ({
  id: 'V1',
  category: 'voice',
  scope: {},
  statement: 'Keeps it short',
  confidence: 'strong',
  evidence: [{ sample: '001', excerpt: "can't thursday" }],
  ...over,
})
const verify = (claims, ids = [], gaps = []) => verifyEvidence({ claims, gaps }, bodies, ids)

test('accepts excerpt with curly quotes vs straight in sample', () => {
  const r = verify([claim({ evidence: [{ sample: '001', excerpt: 'can’t thursday' }] })])
  assert.equal(r.ok, true, r.errors.join('\n'))
})

test('accepts excerpts with emoji and non-breaking space', () => {
  const r = verify([
    claim({ id: 'V1', evidence: [{ sample: '002', excerpt: 'so much! 🎉 See you' }] }),
    claim({ id: 'V2', evidence: [{ sample: '003', excerpt: 'quick note: ship it' }] }),
    claim({ id: 'V3', evidence: [{ sample: '003', excerpt: 'quick note:  ship it' }] }),
  ])
  assert.equal(r.ok, true, r.errors.join('\n'))
})

test('rejects excerpt not in its sample, naming claim and sample', () => {
  const r = verify([claim({ evidence: [{ sample: '001', excerpt: 'friday works' }] })])
  assert.equal(r.ok, false)
  assert.match(r.errors[0], /V1/)
  assert.match(r.errors[0], /001/)
  assert.match(r.errors[0], /not found/)
})

test('rejects excerpt whose case differs', () => {
  const r = verify([claim({ evidence: [{ sample: '001', excerpt: "Can't Thursday" }] })])
  assert.equal(r.ok, false)
  assert.match(r.errors[0], /V1/)
})

test('rejects evidence citing a dev or test sample', () => {
  const r = verifyEvidence({ claims: [claim({ evidence: [{ sample: '009', excerpt: 'x' }] })], gaps: [] }, bodies, [])
  assert.equal(r.ok, false)
  assert.match(r.errors[0], /V1/)
  assert.match(r.errors[0], /009/)
  assert.match(r.errors[0], /training/)
})

test('recomputes confidence from distinct samples', () => {
  const two = claim({
    confidence: 'strong',
    evidence: [
      { sample: '001', excerpt: "can't" },
      { sample: '001', excerpt: 'sorry' },
      { sample: '002', excerpt: 'Thanks' },
    ],
  })
  const three = claim({
    id: 'V2',
    confidence: 'weak',
    evidence: [
      { sample: '001', excerpt: "can't" },
      { sample: '002', excerpt: 'Thanks' },
      { sample: '004', excerpt: 'fourth' },
    ],
  })
  const r = verify([two, three])
  assert.equal(r.ok, true, r.errors.join('\n'))
  assert.equal(r.evidence.claims[0].confidence, 'weak')
  assert.equal(r.evidence.claims[1].confidence, 'strong')
})

test('author-confirmed requires existing answer ids', () => {
  const ok = verify([claim({ evidence: [], answers: ['q1'] })], ['q1'])
  assert.equal(ok.ok, true, ok.errors.join('\n'))
  assert.equal(ok.evidence.claims[0].confidence, 'author-confirmed')
  const bad = verify([claim({ evidence: [], answers: ['q9'] })], ['q1'])
  assert.equal(bad.ok, false)
  assert.match(bad.errors[0], /V1/)
  assert.match(bad.errors[0], /q9/)
})

test('claim with no evidence and no answers is an error', () => {
  const r = verify([claim({ evidence: [] })])
  assert.equal(r.ok, false)
  assert.match(r.errors[0], /V1/)
})

test('claim ids must be unique and prefixed by category', () => {
  const dup = verify([claim(), claim()])
  assert.equal(dup.ok, false)
  assert.match(dup.errors.join('\n'), /V1.*duplicate|duplicate.*V1/)
  const wrong = verify([claim({ id: 'S1' })])
  assert.equal(wrong.ok, false)
  assert.match(wrong.errors.join('\n'), /S1/)
})

test('rejects inherited property names as sample ids without crashing', () => {
  for (const sample of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
    const r = verify([claim({ evidence: [{ sample, excerpt: 'x' }] })])
    assert.equal(r.ok, false, sample)
    assert.match(r.errors[0], /V1/)
    assert.match(r.errors[0], new RegExp(sample))
    assert.match(r.errors[0], /training/)
  }
})

test('rejects empty and whitespace-only excerpts', () => {
  for (const excerpt of ['', '   ', ' \n']) {
    const r = verify([claim({ evidence: [{ sample: '001', excerpt }] })])
    assert.equal(r.ok, false, JSON.stringify(excerpt))
    assert.match(r.errors[0], /V1/)
    assert.match(r.errors[0], /001/)
  }
})

test('malformed evidence returns errors instead of throwing', () => {
  const check = (evidence, pattern) => {
    const r = verifyEvidence(evidence, bodies, [])
    assert.equal(r.ok, false, JSON.stringify(evidence))
    assert.match(r.errors.join('\n'), pattern)
  }
  check(null, /claims/)
  check({ claims: 'nope' }, /claims.*array/)
  check({ claims: {} }, /claims.*array/)
  check({ claims: [null] }, /claim #1.*null/)
  check({ claims: [claim(), 'x'] }, /claim #2/)
  check({ claims: [claim({ id: undefined })] }, /claim #1.*missing "id"/)
  check({ claims: [claim({ category: undefined })] }, /V1.*missing "category"/)
  check({ claims: [claim({ category: 'constructor' })] }, /V1.*unknown category/)
  check({ claims: [claim({ evidence: 'text' })] }, /V1.*"evidence" must be an array/)
  check({ claims: [claim({ evidence: [null] })] }, /V1.*evidence item #1.*null/)
  check({ claims: [claim({ evidence: [{ sample: '001', excerpt: 42 }] })] }, /V1.*001.*must be a string/)
  check({ claims: [claim({ evidence: [{ sample: '001' }] })] }, /V1.*001.*must be a string/)
  check({ claims: [claim({ answers: 'q1' })] }, /V1.*"answers" must be an array/)
  check({ claims: [claim({ statement: undefined })] }, /V1.*"statement"/)
  check({ claims: [claim({ statement: '  ' })] }, /V1.*"statement"/)
  check({ claims: [claim({ statement: 7 })] }, /V1.*"statement"/)
})

test('renders grouped markdown with excerpts', () => {
  const r = verify(
    [
      claim(),
      claim({ id: 'S1', category: 'situation', statement: 'Warmer with peers', evidence: [{ sample: '002', excerpt: 'Thanks so much!' }] }),
      claim({ id: 'M1', category: 'mechanics', statement: 'No full stops', evidence: [{ sample: '003', excerpt: 'ship it' }] }),
      claim({ id: 'A1', category: 'avoids', statement: 'Never says regards', evidence: [{ sample: '004', excerpt: 'fourth' }] }),
    ],
    [],
    [{ channel: 'email', note: 'No email samples' }],
  )
  assert.equal(r.ok, true, r.errors.join('\n'))
  const md = renderEvidence(r.evidence)
  const heads = [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1])
  assert.deepEqual(heads, ['Voice', 'Situations', 'Mechanics', 'Avoids', 'Gaps'])
  assert.match(md, /\*\*V1\*\* Keeps it short _\(weak\)_/)
  assert.match(md, /> can't thursday — 001/)
  assert.match(md, /No email samples/)
})

function setupBuild(evidence, answers = []) {
  const build = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-evidence-'))
  fs.mkdirSync(path.join(build, 'samples'))
  fs.writeFileSync(path.join(build, 'samples', '001.md'), "---\ncontext: can't mention this\n---\ncan't thursday, sorry")
  fs.writeFileSync(path.join(build, 'split.json'), JSON.stringify({ seed: 1, samples: ['001'], dev: ['002'], test: ['003'] }))
  fs.writeFileSync(path.join(build, 'answers.json'), JSON.stringify(answers))
  fs.writeFileSync(path.join(build, 'evidence.json'), JSON.stringify(evidence))
  return build
}
const cli = (build) => {
  const r = spawnSync('node', [VP, 'evidence', '--build', build], { encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}

test('vp evidence rewrites evidence.json and writes evidence.md', () => {
  const build = setupBuild({ claims: [claim({ evidence: [{ sample: '001', excerpt: 'can’t thursday' }] })], gaps: [] })
  const { status, out } = cli(build)
  assert.equal(status, 0, JSON.stringify(out))
  assert.equal(out.ok, true)
  assert.equal(JSON.parse(fs.readFileSync(path.join(build, 'evidence.json'), 'utf8')).claims[0].confidence, 'weak')
  assert.match(fs.readFileSync(path.join(build, 'evidence.md'), 'utf8'), /## Voice/)
})

test('vp evidence never matches excerpts against the context header', () => {
  const build = setupBuild({ claims: [claim({ evidence: [{ sample: '001', excerpt: 'mention this' }] })], gaps: [] })
  const { status, out } = cli(build)
  assert.equal(status, 1)
  assert.equal(out.ok, false)
  assert.match(out.errors[0], /V1/)
})
