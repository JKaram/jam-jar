export const PLACEHOLDER = /\[[A-Z][A-Z_]*\]/g

const WORD = new RegExp(`${PLACEHOLDER.source}|[\\p{L}\\p{N}][\\p{L}\\p{N}'_-]*`, 'gu')

export function normalize(s) {
  return s
    .normalize('NFKC')
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”‟]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
}

export function words(s) {
  return s.replace(/’/g, "'").match(WORD) ?? []
}

// The person's own name in a draft becomes [NAME], as scrubbing made it in their real messages, so a
// signature can't tell a draft from a real one. Whole word, case-sensitive; no person, no change.
export function maskName(body, person) {
  if (typeof person !== 'string' || !person.trim()) return body
  const escaped = person.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return body.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'gu'), '[NAME]')
}

export function sentences(s) {
  return s.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean)
}
