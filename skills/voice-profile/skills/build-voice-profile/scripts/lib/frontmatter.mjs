// Flat `key: value` YAML subset for sample headers.

function stripComment(value) {
  let quote = false
  for (let i = 0; i < value.length; i++) {
    const c = value[i]
    if (c === '\\' && quote) i++
    else if (c === '"') quote = !quote
    else if (c === '#' && !quote && (i === 0 || /\s/.test(value[i - 1]))) return value.slice(0, i)
  }
  return value
}

function parseValue(raw) {
  const v = stripComment(raw).trim()
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
    return v.slice(1, -1).replace(/\\(["\\])/g, '$1')
  }
  return v
}

export function parseSample(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text)
  if (!m) return { header: {}, body: text }
  const header = {}
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z_][\w-]*):(.*)$/.exec(line)
    if (kv) header[kv[1]] = parseValue(kv[2])
  }
  return { header, body: text.slice(m[0].length) }
}

function formatValue(v) {
  const s = String(v)
  return /[#"\\]|^\s|\s$|^$/.test(s) ? `"${s.replace(/(["\\])/g, '\\$1')}"` : s
}

export function serializeSample({ header, body }) {
  const keys = Object.keys(header ?? {})
  if (keys.length === 0) return body
  return `---\n${keys.map((k) => `${k}: ${formatValue(header[k])}`).join('\n')}\n---\n${body}`
}
