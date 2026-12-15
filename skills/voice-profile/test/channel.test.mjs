import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeChannel } from '../skills/build-voice-profile/scripts/lib/channel.mjs'

test('chat apps all become chat', () => {
  for (const v of ['slack', 'Slack', 'teams', 'Microsoft Teams', 'Google Chat', ' gchat ', 'whatsapp', 'iMessage', 'chat']) {
    assert.equal(normalizeChannel(v), 'chat', v)
  }
})
test('email stays email, other stays other', () => {
  assert.equal(normalizeChannel('Email'), 'email')
  assert.equal(normalizeChannel('other'), 'other')
})
test('anything unknown or missing becomes other', () => {
  for (const v of ['fax', 'letter', '', undefined, null]) assert.equal(normalizeChannel(v), 'other')
})
