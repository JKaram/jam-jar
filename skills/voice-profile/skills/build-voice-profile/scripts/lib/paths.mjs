import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export function readPerson(build) {
  try {
    return JSON.parse(fs.readFileSync(path.join(build, 'options.json'), 'utf8')).person
  } catch {
    return undefined
  }
}

export const paths = {
  home() {
    return process.env.VP_HOME || path.join(os.homedir(), '.claude')
  },
  buildDir(name, keepSamples) {
    return keepSamples
      ? path.join(paths.home(), 'voice-profiles', name, 'build')
      : path.join(os.tmpdir(), 'voice-profiles', name, 'build')
  },
  installDir(name, override) {
    return override || path.join(paths.home(), 'skills', name)
  },
}
