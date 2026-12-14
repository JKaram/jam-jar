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

export function sentences(s) {
  return s.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean)
}
