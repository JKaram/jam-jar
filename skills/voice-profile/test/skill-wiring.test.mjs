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

// The main agent must never read a set-aside body: each SKILL.md line naming build/dev/ or build/test/
// hands it to a subagent, reads headers only, describes split, or is the blind-test ground rule.
test('SKILL.md only reaches build/dev/ and build/test/ through subagents or header-only grep', () => {
  const HEADER_GREP = "grep -H -E '^(channel|audience|purpose):'"
  const lines = read(path.join(SKILL_DIR, 'SKILL.md')).split('\n').filter((l) => /build\/(dev|test)\//.test(l))
  assert.ok(lines.length > 0)
  for (const line of lines) {
    assert.ok(
      /subagent/.test(line) || line.includes(HEADER_GREP) || line.includes('`vp split') || line.startsWith('**The blind test stays blind.**'),
      `SKILL.md line may have the main agent read set-aside messages: ${line}`,
    )
    for (const grep of line.match(/`grep [^`]*`/g) ?? []) {
      assert.ok(grep.startsWith('`' + HEADER_GREP), `grep over set-aside messages must be header-only: ${grep}`)
    }
  }
})

test('every prompt names an output path under build/', () => {
  for (const f of fs.readdirSync(PROMPTS).filter((x) => x.endsWith('.md'))) {
    const output = read(path.join(PROMPTS, f)).match(/^## Output\n([\s\S]*?)(?=^## |(?![\s\S]))/m)
    assert.ok(output, `prompts/${f} has no "## Output" section`)
    assert.match(output[1], /`build\/[^`\s]+`/, `prompts/${f} Output section names no path under build/`)
  }
})
