import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// The person's first name from <build>/options.json, or undefined when it can't be read.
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
  // keepSamples true: persistent build folder; false: temp folder deleted after the blind test.
  buildDir(name, keepSamples) {
    return keepSamples
      ? path.join(paths.home(), 'voice-profiles', name, 'build')
      : path.join(os.tmpdir(), 'voice-profiles', name, 'build')
  },
  installDir(name, override) {
    return override || path.join(paths.home(), 'skills', name)
  },
}
