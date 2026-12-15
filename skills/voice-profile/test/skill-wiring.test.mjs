import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const SKILL_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../skills/build-voice-profile')
const VP = path.join(SKILL_DIR, 'scripts/vp.mjs')
const PROMPTS = path.join(SKILL_DIR, 'prompts')
const read = (file) => fs.readFileSync(file, 'utf8')

// vp.mjs with no command lists every command it knows.
function knownCommands() {
  const r = spawnSync('node', [VP], { encoding: 'utf8' })
  return JSON.parse(r.stdout).commands
}

test('every vp command named in SKILL.md exists in vp.mjs', () => {
  const named = [...read(path.join(SKILL_DIR, 'SKILL.md')).matchAll(/\bvp ([a-z][a-z-]*)/g)].map((m) => m[1])
  assert.ok(named.length >= 11, `expected SKILL.md to name the vp commands, found ${named.length}`)
  const known = new Set(knownCommands())
  for (const name of new Set(named)) assert.ok(known.has(name), `SKILL.md names unknown command: vp ${name}`)
  for (const name of known) assert.ok(named.includes(name), `SKILL.md never uses vp ${name}`)
})

test('every prompts/*.md named in SKILL.md exists, and every prompt file is named', () => {
  const named = new Set([...read(path.join(SKILL_DIR, 'SKILL.md')).matchAll(/prompts\/([a-z-]+\.md)/g)].map((m) => m[1]))
  const files = new Set(fs.readdirSync(PROMPTS).filter((f) => f.endsWith('.md')))
  for (const f of named) assert.ok(files.has(f), `SKILL.md names missing prompt: prompts/${f}`)
  for (const f of files) assert.ok(named.has(f), `prompt file never named in SKILL.md: prompts/${f}`)
  for (const f of ['scrub', 'gist', 'questions', 'analyze', 'merge', 'compile', 'judge', 'draft']) {
    assert.ok(files.has(`${f}.md`), `missing prompts/${f}.md`)
  }
})

// The main agent must never read a message body that may be in a blind test. Each sentence of
// SKILL.md naming one of these paths must, on its own:
//  - hand the file to a subagent (the word "subagent" comes before the first path), or
//  - be the "Output:" target of a subagent step, or
//  - describe what a `vp` command does (the sentence starts with it), or
//  - reach the files only through a header-only grep or `grep -L` (file names only),
// and never tell the main agent to read, open or show one. The blind-test ground rule is exempt, and
// once `vp blind-score` has run, the blind-test files (test/, runs/blind, pairs.json) are free to read.
const SENSITIVE = /build\/(?:dev|test|scrubbed)\/|pairs\.json|runs\/blind/
const AFTER_SCORE_FREE = /build\/test\/|pairs\.json|runs\/blind/
const HEADER_GREP = "grep -H -E '^(channel|audience|purpose):'"
const SAFE_GREP = (g) => g.startsWith('`' + HEADER_GREP) || g.startsWith('`grep -L ')

function sentenceProblem(sentence) {
  const withoutGreps = sentence.replace(/`grep [^`]*`/g, (g) => (SAFE_GREP(g) ? '`grep`' : g))
  const at = withoutGreps.search(SENSITIVE)
  if (at < 0) return null
  if (/\b(?:read|open|show|cat)\b/i.test(withoutGreps.slice(0, at))) return 'tells the main agent to read a set-aside file'
  if (withoutGreps.slice(0, at).includes('subagent')) return null
  if (/^Output: /.test(sentence) || /^(?:\d+\. )?`vp [a-z-]+/.test(sentence)) return null
  return 'reaches a set-aside file without a subagent, a vp command or a header-only grep'
}

function blindLeaks(markdown) {
  const leaks = []
  let scored = false
  for (const line of markdown.split('\n')) {
    if (line.startsWith('**The blind test stays blind.**')) continue
    for (const sentence of line.split(/(?<=\.)\s+/)) {
      const problem = scored && !SENSITIVE.test(sentence.replace(new RegExp(AFTER_SCORE_FREE, 'g'), '')) ? null : sentenceProblem(sentence)
      if (problem) leaks.push(`${problem}: ${sentence}`)
      if (sentence.includes('`vp blind-score')) scored = true
    }
  }
  return leaks
}

test('the blind-test check catches lines that would leak a set-aside message', () => {
  for (const bad of [
    'Read `build/test/001.md` to check its tone.',
    'A subagent writes `build/runs/blind/drafts/1.md`. Then open `build/runs/blind/drafts/1.md` and fix it.',
    'Check `build/dev/004.md` for typos.',
    '`grep -h . build/scrubbed/*.md` shows every message.',
    'Show the person `build/pairs.json` before they answer.',
  ]) assert.notDeepEqual(blindLeaks(bad), [], bad)
  assert.deepEqual(blindLeaks('`vp blind-score --build x`. Now read `build/pairs.json`.'), [])
  assert.notDeepEqual(blindLeaks('`vp blind-score --build x`. Now read `build/dev/001.md`.'), [])
})

test('SKILL.md only reaches set-aside messages through subagents, vp commands or header-only grep', () => {
  const md = read(path.join(SKILL_DIR, 'SKILL.md'))
  assert.ok(md.split('\n').filter((l) => SENSITIVE.test(l)).length > 5)
  assert.deepEqual(blindLeaks(md), [])
})

test('every prompt names an output path under build/', () => {
  for (const f of fs.readdirSync(PROMPTS).filter((x) => x.endsWith('.md'))) {
    const output = read(path.join(PROMPTS, f)).match(/^## Output\n([\s\S]*?)(?=^## |(?![\s\S]))/m)
    assert.ok(output, `prompts/${f} has no "## Output" section`)
    assert.match(output[1], /`build\/[^`\s]+`/, `prompts/${f} Output section names no path under build/`)
  }
})
