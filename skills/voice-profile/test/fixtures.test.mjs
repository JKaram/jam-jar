import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { parseSample } from '../skills/build-voice-profile/scripts/lib/frontmatter.mjs'
import { PLACEHOLDER } from '../skills/build-voice-profile/scripts/lib/text.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const VP = path.join(HERE, '../skills/build-voice-profile/scripts/vp.mjs')
const FIXTURES = path.join(HERE, '../fixtures')
const VOICES = ['formal-fran', 'terse-tam']

const vp = (...args) => {
  const r = spawnSync('node', [VP, ...args], { encoding: 'utf8' })
  return { status: r.status, out: JSON.parse(r.stdout) }
}
const tmpBuild = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vp-fixture-')), 'build')

for (const voice of VOICES) {
  const input = path.join(FIXTURES, voice)

  test(`${voice} passes vp intake with 20 samples and no warnings`, () => {
    const { status, out } = vp('intake', '--input', input, '--build', tmpBuild())
    assert.equal(status, 0, JSON.stringify(out.errors))
    assert.equal(out.count, 20)
    assert.deepEqual(out.warnings, [])
    assert.deepEqual(out.errors, [])
    assert.ok(Object.values(out.missing).every((gaps) => gaps.every((g) => g === 'purpose')))
  })

  test(`${voice} leftovers against itself flags nothing`, () => {
    const build = tmpBuild()
    fs.cpSync(path.join(input, 'samples'), path.join(build, 'scrubbed'), { recursive: true })
    const { out } = vp('leftovers', '--input', input, '--build', build)
    assert.deepEqual(out.flags, {})
    assert.deepEqual(out.missing, [])
  })

  test(`${voice} samples hold the mechanical quirks listed in EXPECTED.md`, () => {
    const dir = path.join(input, 'samples')
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
      const { header, body } = parseSample(fs.readFileSync(path.join(dir, f), 'utf8'))
      const text = body.trim()
      const where = `${voice}/${f}`
      if (voice === 'terse-tam') {
        if (header.channel === 'slack') {
          assert.ok(!/\p{Lu}/u.test(text.replace(PLACEHOLDER, '')), `${where} has uppercase`)
          assert.ok(!/^(hi|hello|hey|dear|good morning)\b/i.test(text), `${where} opens with a greeting`)
        } else assert.ok(text.endsWith('Thanks,\nTam'), `${where} sign-off`)
        assert.ok(text.includes(' - '), `${where} has no spaced hyphen`)
      } else {
        if (header.channel === 'email') assert.ok(text.endsWith('Kind regards,\nFran'), `${where} sign-off`)
        assert.ok(/^(Hi|Hello)\b/.test(text), `${where} has no greeting`)
        assert.ok(!/n't|'ll|'re|'ve|'m\b|'d\b|\b(it|that|there)'s\b/i.test(text), `${where} has a contraction`)
      }
    }
  })

  test(`${voice} has an EXPECTED.md with checkable quirks`, () => {
    const text = fs.readFileSync(path.join(input, 'EXPECTED.md'), 'utf8')
    const quirks = text.split('\n').filter((l) => /^- /.test(l))
    assert.ok(quirks.length >= 5, 'quirks and the generic-AI line are listed')
  })
}
