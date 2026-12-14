import test from 'node:test'
import assert from 'node:assert/strict'
import { words, sentences, normalize, PLACEHOLDER } from '../skills/build-voice-profile/scripts/lib/text.mjs'

test('placeholder counts as one word, even before punctuation', () => {
  assert.deepEqual(words('hey [NAME], ok'), ['hey', '[NAME]', 'ok'])
  assert.deepEqual(words("don't stop"), ["don't", 'stop'])
})
test('sentences splits on terminators and newlines', () => {
  assert.deepEqual(sentences('One. Two!\nThree? four'), ['One.', 'Two!', 'Three?', 'four'])
})
test('normalize applies NFKC, straight quotes, collapsed whitespace', () => {
  assert.equal(normalize('  it’s  “fine” \n okﬁ '), 'it\'s "fine" okfi')
})
test('PLACEHOLDER matches [NAME] and [EMAIL_ADDRESS] only', () => {
  assert.deepEqual('[NAME] [x] [EMAIL_ADDRESS]'.match(PLACEHOLDER), ['[NAME]', '[EMAIL_ADDRESS]'])
})
