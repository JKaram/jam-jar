import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { swapIn } from '../skills/build-voice-profile/scripts/commands/install.mjs'

const HERE =path.dirname(fileURLToPath(import.meta.url))
const VP = path.join(HERE, '../skills/build-voice-profile/scripts/vp.mjs')

function vp(args, home) {
  const r = spawnSync('node', [VP, ...args], { encoding: 'utf8', env: { ...process.env, VP_HOME: home } })
  return { status: r.status, out: JSON.parse(r.stdout) }
}

// Builds a compiled build folder. Opt-out builds live in tmpdir (as paths.buildDir puts them).
function setup({ keepSamples = true, name = 'my-voice', buildParent } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-install-home-'))
  const build = path.join(buildParent ?? fs.mkdtempSync(path.join(os.tmpdir(), 'vp-install-build-')), 'build')
  fs.mkdirSync(path.join(build, 'profile/examples'), { recursive: true })
  fs.mkdirSync(path.join(build, 'scrubbed'))
  fs.writeFileSync(path.join(build, 'options.json'), JSON.stringify({ name, keepSamples, channels: ['slack'] }))
  fs.writeFileSync(path.join(build, 'profile/SKILL.md'), '# Voice\n\nKeep it short.\nI always say thanks a lot for the quick turnaround here.\n')
  fs.writeFileSync(path.join(build, 'profile/examples/slack.md'), 'example one\n')
  fs.writeFileSync(path.join(build, 'scrubbed/001.md'), '---\nchannel: slack\n---\nHey team, thanks a lot for the quick turnaround here, great work.\n')
  return { home, build }
}

test('installs into empty target with marker', () => {
  const { home, build } = setup()
  const { status, out } = vp(['install', '--build', build], home)
  assert.equal(status, 0)
  const target = path.join(home, 'skills/my-voice')
  assert.ok(fs.existsSync(path.join(target, 'SKILL.md')))
  assert.ok(fs.existsSync(path.join(target, 'examples/slack.md')))
  const marker = JSON.parse(fs.readFileSync(path.join(target, '.voice-profile'), 'utf8'))
  assert.equal(marker.name, 'my-voice')
  assert.ok(marker.builtAt)
  assert.equal(out.ok, true)
  assert.ok(fs.existsSync(build), 'kept build stays')
})

test('refuses to overwrite a folder without the marker', () => {
  const { home, build } = setup()
  const target = path.join(home, 'skills/my-voice')
  fs.mkdirSync(target, { recursive: true })
  fs.writeFileSync(path.join(target, 'SKILL.md'), 'mine')
  const { status, out } = vp(['install', '--build', build], home)
  assert.equal(status, 1)
  assert.equal(out.ok, false)
  assert.match(out.errors[0], /There's already a skill called my-voice that I didn't make, so I left it alone\. Pick another name\./)
  assert.equal(fs.readFileSync(path.join(target, 'SKILL.md'), 'utf8'), 'mine')
  assert.deepEqual(fs.readdirSync(path.dirname(target)), ['my-voice'])
})

test('replaces a previously generated install', () => {
  const { home, build } = setup()
  assert.equal(vp(['install', '--build', build], home).out.ok, true)
  const target = path.join(home, 'skills/my-voice')
  fs.writeFileSync(path.join(target, 'stale.md'), 'old')
  fs.writeFileSync(path.join(build, 'profile/SKILL.md'), 'new version')
  assert.equal(vp(['install', '--build', build], home).out.ok, true)
  assert.equal(fs.readFileSync(path.join(target, 'SKILL.md'), 'utf8'), 'new version')
  assert.ok(!fs.existsSync(path.join(target, 'stale.md')))
  assert.deepEqual(fs.readdirSync(path.dirname(target)), ['my-voice'])
})

test('rejects a bad name before touching any path', () => {
  const { home, build } = setup({ name: '../evil' })
  const { status, out } = vp(['install', '--build', build], home)
  assert.equal(status, 1)
  assert.equal(out.ok, false)
  assert.ok(!fs.existsSync(path.join(home, 'skills')))
})

test('opt-out: no examples/, build dir under tmpdir deleted', () => {
  const { home, build } = setup({ keepSamples: false })
  const { out } = vp(['install', '--build', build], home)
  assert.equal(out.ok, true)
  const target = path.join(home, 'skills/my-voice')
  assert.ok(fs.existsSync(path.join(target, 'SKILL.md')))
  assert.ok(!fs.existsSync(path.join(target, 'examples')))
  assert.ok(!fs.existsSync(build))
  assert.ok(!fs.existsSync(path.join(home, 'voice-profiles')))
})

test('opt-out also removes its empty voice-profiles/<name>/ and voice-profiles/ parents', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-install-root-'))
  try {
    const parent = path.join(root, 'voice-profiles/my-voice')
    fs.mkdirSync(parent, { recursive: true })
    const { home, build } = setup({ keepSamples: false, buildParent: parent })
    const { out } = vp(['install', '--build', build], home)
    assert.equal(out.buildDeleted, true)
    assert.deepEqual(fs.readdirSync(root), [], 'voice-profiles/my-voice and voice-profiles are gone')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('opt-out keeps parents that still hold something, and parents not named for the profile', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-install-root-'))
  try {
    fs.mkdirSync(path.join(root, 'voice-profiles/other-voice'), { recursive: true })
    const parent = path.join(root, 'voice-profiles/my-voice')
    fs.mkdirSync(parent, { recursive: true })
    const a = setup({ keepSamples: false, buildParent: parent })
    assert.equal(vp(['install', '--build', a.build], a.home).out.buildDeleted, true)
    assert.deepEqual(fs.readdirSync(path.join(root, 'voice-profiles')), ['other-voice'])

    const odd = path.join(root, 'not-a-profile')
    fs.mkdirSync(odd)
    const b = setup({ keepSamples: false, buildParent: odd })
    assert.equal(vp(['install', '--build', b.build], b.home).out.buildDeleted, true)
    assert.ok(fs.existsSync(odd), 'a parent not named for the profile stays')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('opt-out never deletes a build dir outside tmpdir', () => {
  const outside = fs.mkdtempSync(path.join(HERE, 'outside-'))
  try {
    const { home, build } = setup({ keepSamples: false, buildParent: outside })
    const { out } = vp(['install', '--build', build], home)
    assert.equal(out.ok, true)
    assert.equal(out.buildDeleted, false)
    assert.ok(fs.existsSync(path.join(build, 'options.json')))
  } finally {
    fs.rmSync(outside, { recursive: true, force: true })
  }
})

test('opt-out does not follow a symlink in tmpdir to a folder outside it', () => {
  const outside = fs.mkdtempSync(path.join(HERE, 'outside-'))
  const link = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vp-install-link-')), 'build')
  try {
    const { home, build } = setup({ keepSamples: false, buildParent: outside })
    fs.symlinkSync(build, link)
    const { out } = vp(['install', '--build', link], home)
    assert.equal(out.ok, true)
    assert.equal(out.buildDeleted, false)
    assert.ok(fs.existsSync(path.join(build, 'options.json')))
  } finally {
    fs.rmSync(outside, { recursive: true, force: true })
    fs.rmSync(path.dirname(link), { recursive: true, force: true })
  }
})

test('discard deletes an opt-out build and its empty parents', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-discard-root-'))
  try {
    const parent = path.join(root, 'voice-profiles/my-voice')
    fs.mkdirSync(parent, { recursive: true })
    const { home, build } = setup({ keepSamples: false, buildParent: parent })
    const { status, out } = vp(['discard', '--build', build], home)
    assert.equal(status, 0)
    assert.equal(out.buildDeleted, true)
    assert.deepEqual(fs.readdirSync(root), [])
    assert.ok(!fs.existsSync(path.join(home, 'skills/my-voice')), 'discard installs nothing')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('discard refuses a build that keeps the messages', () => {
  const { home, build } = setup({ keepSamples: true })
  const { status, out } = vp(['discard', '--build', build], home)
  assert.equal(status, 1)
  assert.match(out.errors[0], /keeps your messages/)
  assert.ok(fs.existsSync(path.join(build, 'scrubbed/001.md')))
})

test('discard never deletes a build outside tmpdir, and says where it is', () => {
  const outside = fs.mkdtempSync(path.join(HERE, 'outside-'))
  try {
    const { home, build } = setup({ keepSamples: false, buildParent: outside })
    const { status, out } = vp(['discard', '--build', build], home)
    assert.equal(status, 1)
    assert.ok(out.errors[0].includes(fs.realpathSync(build)))
    assert.ok(fs.existsSync(path.join(build, 'options.json')))
  } finally {
    fs.rmSync(outside, { recursive: true, force: true })
  }
})

test('discard of a build that is already gone is fine', () => {
  const missing = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vp-discard-')), 'build')
  const { status, out } = vp(['discard', '--build', missing], os.tmpdir())
  assert.equal(status, 0)
  assert.equal(out.buildDeleted, false)
})

test('kept-lines finds a 6-word run copied from a sample', () => {
  const { home, build } = setup()
  const { out } = vp(['kept-lines', '--build', build], home)
  assert.equal(out.ok, true)
  assert.equal(out.lines.length, 1)
  assert.equal(out.lines[0].file, 'SKILL.md')
  assert.equal(out.lines[0].line, 4)
})

test('kept-lines lists every line under ## Examples and quoted spans of 3+ words from a message, once each', () => {
  const { home, build } = setup()
  fs.writeFileSync(path.join(build, 'profile/SKILL.md'), [
    '---', 'name: my-voice', '---', '## Voice', '- Says "quick turnaround here" often', "- Says 'great work' a lot",
    '- Writes "not from any message at all"', '', '## Examples', 'Slack, thanks: "thanks a lot"', '', 'ok then',
    '## Feedback', 'Say “thanks a lot for” sometimes. I always say thanks a lot for the quick turnaround here.',
  ].join('\n'))
  const { out } = vp(['kept-lines', '--build', build], home)
  assert.equal(out.ok, true)
  assert.deepEqual(out.lines.map((l) => l.line), [5, 10, 12, 14])
  assert.equal(out.lines[1].text, 'Slack, thanks: "thanks a lot"')
})

test('kept mode creates feedback.md once and never overwrites it', () => {
  const { home, build } = setup()
  vp(['install', '--build', build], home)
  const fb = path.join(home, 'voice-profiles/my-voice/feedback.md')
  assert.ok(fs.readFileSync(fb, 'utf8').length > 0)
  fs.writeFileSync(fb, 'my notes')
  vp(['install', '--build', build], home)
  assert.equal(fs.readFileSync(fb, 'utf8'), 'my notes')
})

test('cleanup failure after a successful swap is a warning, not a failure', { skip: process.getuid?.() === 0 }, () => {
  const { home, build } = setup()
  assert.equal(vp(['install', '--build', build], home).out.ok, true)
  const target = path.join(home, 'skills/my-voice')
  const locked = path.join(target, 'locked')
  fs.mkdirSync(locked)
  fs.writeFileSync(path.join(locked, 'f.md'), 'x')
  fs.chmodSync(locked, 0o555)
  fs.writeFileSync(path.join(build, 'profile/SKILL.md'), 'new version')
  try {
    const { status, out } = vp(['install', '--build', build], home)
    assert.equal(status, 0)
    assert.equal(out.ok, true)
    assert.equal(out.warnings.length, 1)
    assert.match(out.warnings[0], /safe to delete/)
    assert.equal(fs.readFileSync(path.join(target, 'SKILL.md'), 'utf8'), 'new version')
    const left = fs.readdirSync(path.dirname(target)).filter((n) => n !== 'my-voice')
    assert.equal(left.length, 1)
    assert.ok(left[0].startsWith('.my-voice.vp-old-'), 'leftover is dot-named')
  } finally {
    for (const n of fs.readdirSync(path.join(home, 'skills'))) {
      const l = path.join(home, 'skills', n, 'locked')
      if (fs.existsSync(l)) fs.chmodSync(l, 0o755)
    }
  }
})

function swapSetup(failing) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-swap-'))
  const target = path.join(dir, 'my-voice')
  const staging = path.join(dir, '.my-voice.vp-new-1')
  const old = path.join(dir, '.my-voice.vp-old-1')
  fs.mkdirSync(target)
  fs.mkdirSync(staging)
  const ops = {
    renameSync(a, b) {
      if (failing(a, { staging, old })) throw new Error('disk trouble')
      return fs.renameSync(a, b)
    },
    rmSync: fs.rmSync,
  }
  return { target, staging, old, ops }
}

test('swapIn: rollback failure says where the earlier version is', () => {
  const { target, staging, old, ops } = swapSetup((a, p) => a === p.staging || a === p.old)
  const r = swapIn(staging, target, old, 'my-voice', ops)
  assert.equal(r.ok, false)
  assert.ok(r.errors[0].includes(old))
  assert.doesNotMatch(r.errors[0], /unchanged/)
  assert.ok(fs.existsSync(old))
})

test('swapIn: failed swap with successful rollback says earlier version is unchanged', () => {
  const { target, staging, old, ops } = swapSetup((a, p) => a === p.staging)
  const r = swapIn(staging, target, old, 'my-voice', ops)
  assert.equal(r.ok, false)
  assert.match(r.errors[0], /earlier version is unchanged/)
  assert.ok(fs.existsSync(target))
})
