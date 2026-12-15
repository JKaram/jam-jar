import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSample, serializeSample } from '../skills/build-voice-profile/scripts/lib/frontmatter.mjs'

test('parses header with comments and quoted values', () => {
  const s = parseSample('---\nchannel: slack   # slack | email\ncontext: "can you cover thursday?"\n---\ncan\'t thursday')
  assert.deepEqual(s.header, { channel: 'slack', context: 'can you cover thursday?' })
  assert.equal(s.body, "can't thursday")
})
test('sample without header is all body', () => {
  assert.deepEqual(parseSample('hi'), { header: {}, body: 'hi' })
})
test('round-trips', () => {
  const s = { header: { channel: 'email' }, body: 'Hi' }
  assert.deepEqual(parseSample(serializeSample(s)), s)
})
test('round-trips values with hashes and quotes', () => {
  const s = { header: { context: 'ticket #42 said "no"' }, body: 'ok' }
  assert.deepEqual(parseSample(serializeSample(s)), s)
})
