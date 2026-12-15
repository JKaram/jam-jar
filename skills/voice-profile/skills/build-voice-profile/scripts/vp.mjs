#!/usr/bin/env node
// vp <command> [--flag value | --flag] -> JSON on stdout; exit 1 when result.ok is false.
// To add commands: create commands/<module>.mjs exporting `commands`, then add one import and one MODULES entry.
import { commands as intake } from './commands/intake.mjs'
import { commands as leftovers } from './commands/leftovers.mjs'
import { commands as splitCmd } from './commands/split.mjs'

import { commands as measureCmd } from './commands/measure.mjs'
import { commands as evidenceCmd } from './commands/evidence.mjs'
import { commands as compileCheckCmd } from './commands/compile-check.mjs'

import { commands as compareCmd } from './commands/compare.mjs'
import { commands as blindCmd } from './commands/blind.mjs'
import { commands as installCmd } from './commands/install.mjs'

const MODULES = [intake, leftovers, splitCmd, measureCmd, evidenceCmd, compileCheckCmd, compareCmd, blindCmd, installCmd]
const commands = Object.assign({}, ...MODULES)

function parseArgs(argv) {
  const flags = {}
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue
    const key = argv[i].slice(2)
    const next = argv[i + 1]
    if (next === undefined || next.startsWith('--')) flags[key] = true
    else flags[key] = argv[++i]
  }
  return flags
}

const [command, ...rest] = process.argv.slice(2)
const run = commands[command]
if (!run) {
  console.log(JSON.stringify({ ok: false, errors: [`unknown command: ${command ?? '(none)'}`], commands: Object.keys(commands) }))
  process.exit(1)
}
let result
try {
  result = await run(parseArgs(rest))
} catch (e) {
  result = { ok: false, errors: [e.message] }
}
console.log(JSON.stringify(result, null, 2))
if (result?.ok === false) process.exit(1)
