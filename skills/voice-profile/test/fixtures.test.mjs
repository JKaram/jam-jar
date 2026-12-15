import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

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

  test(`${voice} has an EXPECTED.md with checkable quirks`, () => {
    const text = fs.readFileSync(path.join(input, 'EXPECTED.md'), 'utf8')
    const quirks = text.split('\n').filter((l) => /^- /.test(l))
    assert.ok(quirks.length >= 5, 'quirks and the generic-AI line are listed')
  })
}
