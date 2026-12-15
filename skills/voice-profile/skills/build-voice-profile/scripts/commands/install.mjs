import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { paths } from '../lib/paths.mjs'
import { parseSample } from '../lib/frontmatter.mjs'
import { normalize, words } from '../lib/text.mjs'

const NAME = /^[a-z][a-z0-9-]{1,40}$/
const MARKER = '.voice-profile'
const RUN = 6

function readOptions(flags) {
  if (typeof flags.build !== 'string') throw new Error('--build <dir> is required')
  const build = path.resolve(flags.build)
  const options = JSON.parse(fs.readFileSync(path.join(build, 'options.json'), 'utf8'))
  if (typeof options.name !== 'string' || !NAME.test(options.name)) {
    throw new Error('The profile name must be lowercase letters, digits and hyphens, starting with a letter.')
  }
  return { build, options }
}

function sixWordRuns(text) {
  const w = words(normalize(text).toLowerCase())
  const out = []
  for (let i = 0; i + RUN <= w.length; i++) out.push(w.slice(i, i + RUN).join(' '))
  return out
}

function filesUnder(dir) {
  const files = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) files.push(...filesUnder(p))
    else if (e.isFile()) files.push(p)
  }
  return files
}

// Lines of the compiled profile that repeat 6+ words in a row from one of the user's own messages.
function keptLines(flags) {
  const { build } = readOptions(flags)
  const profile = path.join(build, 'profile')
  if (!fs.existsSync(profile)) return { ok: false, errors: ["I haven't compiled the profile yet."] }
  const scrubbedDir = path.join(build, 'scrubbed')
  const theirs = new Set()
  if (fs.existsSync(scrubbedDir)) {
    for (const f of fs.readdirSync(scrubbedDir).filter((x) => x.endsWith('.md'))) {
      for (const r of sixWordRuns(parseSample(fs.readFileSync(path.join(scrubbedDir, f), 'utf8')).body)) theirs.add(r)
    }
  }
  const lines = []
  for (const file of filesUnder(profile)) {
    fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach((text, i) => {
      if (sixWordRuns(text).some((r) => theirs.has(r))) lines.push({ file: path.relative(profile, file), line: i + 1, text })
    })
  }
  return { ok: true, lines }
}

function isMarkedDir(target) {
  const st = fs.lstatSync(target)
  if (!st.isDirectory()) return false
  try {
    return fs.lstatSync(path.join(target, MARKER)).isFile()
  } catch {
    return false
  }
}

function exists(p) {
  try {
    fs.lstatSync(p)
    return true
  } catch {
    return false
  }
}

function strictlyInside(dir, root) {
  const rel = path.relative(root, dir)
  return !!rel && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel)
}

function removeIfEmpty(dir) {
  try {
    if (fs.readdirSync(dir).length) return false
    fs.rmdirSync(dir)
    return true
  } catch {
    return false
  }
}

// Delete the build folder only when its real path is strictly inside the real temp dir. Then remove
// its parents <name>/ and voice-profiles/ (the layout paths.buildDir makes) when they are empty,
// under the same guard.
function removeOptOutBuild(build, name) {
  let real, tmp
  try {
    real = fs.realpathSync(build)
    tmp = fs.realpathSync(os.tmpdir())
  } catch {
    return false
  }
  if (!strictlyInside(real, tmp)) return false
  fs.rmSync(real, { recursive: true, force: true })
  const parent = path.dirname(real)
  const grandparent = path.dirname(parent)
  if (path.basename(parent) === name && path.basename(grandparent) === 'voice-profiles' && strictlyInside(grandparent, tmp)) {
    if (removeIfEmpty(parent)) removeIfEmpty(grandparent)
  }
  return true
}

// Replace target with staging. On failure the earlier version is put back; if that also fails, say where it is.
export function swapIn(staging, target, old, name, ops = fs) {
  const replacing = exists(target)
  if (replacing) {
    try {
      ops.renameSync(target, old)
    } catch (e) {
      ops.rmSync(staging, { recursive: true, force: true })
      return { ok: false, errors: [`I couldn't finish installing ${name}, and the earlier version is unchanged: ${e.message}`] }
    }
  }
  try {
    ops.renameSync(staging, target)
  } catch (e) {
    let msg = `I couldn't finish installing ${name}: ${e.message}.`
    if (replacing) {
      try {
        ops.renameSync(old, target)
        msg += ' The earlier version is unchanged.'
      } catch {
        msg += ` I couldn't put the earlier version back. It's now in ${old}, so move it back to ${target} to restore it.`
      }
    }
    ops.rmSync(staging, { recursive: true, force: true })
    return { ok: false, errors: [msg] }
  }
  const warnings = []
  if (replacing) {
    try {
      ops.rmSync(old, { recursive: true, force: true })
    } catch (e) {
      warnings.push(`${name} is installed, but I couldn't delete the earlier copy at ${old} (${e.message}). It's safe to delete.`)
    }
  }
  return { ok: true, warnings }
}

function install(flags) {
  const { build, options } = readOptions(flags)
  const { name, keepSamples } = options
  const profile = path.join(build, 'profile')
  if (!fs.existsSync(path.join(profile, 'SKILL.md'))) return { ok: false, errors: ["I haven't compiled the profile yet."] }
  const target = path.resolve(paths.installDir(name, options.installDir))

  if (exists(target) && !isMarkedDir(target)) {
    return { ok: false, errors: [`There's already a skill called ${name} that I didn't make, so I left it alone. Pick another name.`] }
  }

  // Copy beside the target (dot-named so a leftover is never loaded as a skill), then swap.
  fs.mkdirSync(path.dirname(target), { recursive: true })
  const tag = `${process.pid}-${Date.now()}`
  const staging = path.join(path.dirname(target), `.${path.basename(target)}.vp-new-${tag}`)
  const old = path.join(path.dirname(target), `.${path.basename(target)}.vp-old-${tag}`)
  try {
    fs.cpSync(profile, staging, {
      recursive: true,
      filter: (src) => keepSamples || path.relative(profile, src).split(path.sep)[0] !== 'examples',
    })
    fs.writeFileSync(path.join(staging, MARKER), JSON.stringify({ name, builtAt: new Date().toISOString() }, null, 2))
  } catch (e) {
    fs.rmSync(staging, { recursive: true, force: true })
    return { ok: false, errors: [`I couldn't finish installing ${name}, and any earlier version is unchanged: ${e.message}`] }
  }
  const swapped = swapIn(staging, target, old, name)
  if (!swapped.ok) return swapped
  const warnings = swapped.warnings

  const result = { ok: true, name, installedTo: target, warnings }
  if (keepSamples) {
    const feedback = path.join(paths.home(), 'voice-profiles', name, 'feedback.md')
    if (!exists(feedback)) {
      fs.mkdirSync(path.dirname(feedback), { recursive: true })
      fs.writeFileSync(feedback, `# Notes on drafts in my ${name} voice that didn't sound right\n`, { flag: 'wx' })
    }
    result.feedback = feedback
  } else {
    result.buildDeleted = removeOptOutBuild(build, name)
  }
  return result
}

export const commands = { install, 'kept-lines': keptLines }
