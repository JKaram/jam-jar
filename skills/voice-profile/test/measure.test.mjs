import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { measure, measureGroups } from '../skills/build-voice-profile/scripts/commands/measure.mjs'

const VP = path.join(path.dirname(fileURLToPath(import.meta.url)), '../skills/build-voice-profile/scripts/vp.mjs')

test('words and lowercase start', () => {
  const m = measure(["can't thursday, dentist", 'Sure - np'])
  assert.equal(m.count, 2)
  assert.equal(m.words_median, 2.5)
  assert.equal(m.lowercase_start_rate, 0.5)
  assert.equal(m.spaced_hyphen_rate, 0.5)
  assert.equal(m.contractions_per_100_words, 20)
})

test('exact key set', () => {
  assert.deepEqual(Object.keys(measure(['hi'])).sort(), [
    'bullet_rate', 'contractions_per_100_words', 'count', 'em_dash_rate', 'emoji_rate', 'exclamation_rate',
    'final_period_rate', 'greetings', 'lowercase_start_rate', 'multi_paragraph_rate', 'question_rate',
    'sentences_median', 'signoffs', 'spaced_hyphen_rate', 'words_median', 'words_p90', 'words_per_sentence_median',
  ])
})

test('median and p90 interpolate linearly', () => {
  const m = measure(['a', 'a b', 'a b c', 'a b c d', 'a b c d e', 'a b c d e f', 'a b c d e f g', 'a b c d e f g h', 'a b c d e f g h i', 'a b c d e f g h i j'])
  assert.equal(m.words_median, 5.5)
  assert.equal(m.words_p90, 9.1)
})

test('placeholder is one ordinary word and not a capital start', () => {
  assert.equal(measure(['[NAME] can you check']).words_median, 4)
  assert.equal(measure(['[NAME] can you check']).lowercase_start_rate, 1)
  assert.equal(measure(['[NAME] Can you check']).lowercase_start_rate, 0)
})

test('punctuation, dash, bullet and paragraph rates', () => {
  const m = measure(['Done.', 'Really? Yes!', 'a — b', '- one\n- two', 'para one\n\npara two'])
  assert.equal(m.final_period_rate, 0.2)
  assert.equal(m.question_rate, 0.2)
  assert.equal(m.exclamation_rate, 0.2)
  assert.equal(m.em_dash_rate, 0.2)
  assert.equal(m.bullet_rate, 0.2)
  assert.equal(m.multi_paragraph_rate, 0.2)
  assert.equal(m.spaced_hyphen_rate, 0)
})

test('greeting and signoff forms', () => {
  const m = measure(['Hi [NAME],\nAttached.\nThanks,\nJ', 'Hi [NAME],\nDone.\nThanks,\nJ', 'just one line'])
  assert.deepEqual(m.greetings[0], { form: 'hi', rate: 2 / 3 })
  assert.deepEqual(m.greetings[1], { form: '(none)', rate: 1 / 3 })
  assert.deepEqual(m.signoffs[0], { form: 'thanks', rate: 2 / 3 })
  const two = measure(['Hi [NAME],\nAttached.\nThanks,\nJ', 'Hi [NAME],\nDone.\nThanks,\nJ'])
  assert.deepEqual(two.greetings[0], { form: 'hi', rate: 1 })
})

test('a name line under the sign-off is the signature, whatever the sign-off ends with', () => {
  const m = measure(['Done.\n\nThanks,\n[NAME]', 'Done.\n\nBest regards,\n[NAME] [NAME]', 'Done.\n\nThanks\n[NAME]', 'Done.\n\nThanks!\n- [NAME]', 'Done.\nCheers,\nJ.'])
  assert.deepEqual(m.signoffs, [
    { form: 'thanks', rate: 3 / 5 },
    { form: 'best regards', rate: 1 / 5 },
    { form: 'cheers', rate: 1 / 5 },
  ])
})

test('the sign-off is the last line when that line is not a name', () => {
  const m = measure(['ok\ncheers', 'Hi [NAME],\nquick one,\ncheers', 'Options:\nred, blue,\ngreen', 'Hi [NAME],\nDone.\nCheers'])
  assert.deepEqual(m.signoffs, [
    { form: 'cheers', rate: 3 / 4 },
    { form: 'green', rate: 1 / 4 },
  ])
})

test('short Slack lines are never read as a signature', () => {
  const m = measure(['will do\nOK', 'yep, on it\nDone.', 'np\nThanks Tam', 'looked at it\nLGTM'])
  assert.deepEqual(m.signoffs.map((s) => s.form).sort(), ['done', 'lgtm', 'ok'])
  assert.deepEqual(measure(['np\nThanks Tam']).signoffs, [{ form: 'thanks tam', rate: 1 }])
  assert.deepEqual(measure(['will do\nOK']).signoffs, [{ form: 'ok', rate: 1 }])
  assert.deepEqual(measure(['looked at it\nLGTM']).signoffs, [{ form: 'lgtm', rate: 1 }])
  assert.deepEqual(measure(['yep, on it\nDone.']).signoffs, [{ form: 'done', rate: 1 }])
})

test('a lone initial or a dash and placeholder is a signature line', () => {
  assert.deepEqual(measure(['ok\nthanks\nJ']).signoffs, [{ form: 'thanks', rate: 1 }])
  assert.deepEqual(measure(['ok\ncheers\n— [NAME]']).signoffs, [{ form: 'cheers', rate: 1 }])
})

test('indented bullets and arithmetic are not spaced hyphens', () => {
  const m = measure(['list:\n  - one\n  - two', 'it went 5 - 3', 'sure - np'])
  assert.equal(m.spaced_hyphen_rate, 1 / 3)
})

test('long first line is not a greeting; top 3 only', () => {
  const m = measure(['this first line is long\nok'])
  assert.deepEqual(m.greetings, [{ form: '(none)', rate: 1 }])
  const many = measure(['a\nx', 'b\nx', 'c\nx', 'd\nx'])
  assert.equal(many.greetings.length, 3)
})

test('emoji counted', () => {
  const m = measure(['sounds good 👍', 'ok', 'yes 🎉 and 😀'])
  assert.equal(m.emoji_rate, 2 / 3)
})

test('empty input gives zeros', () => {
  const m = measure([])
  assert.equal(m.count, 0)
  assert.equal(m.words_median, 0)
  assert.deepEqual(m.greetings, [])
})

test('groups omit buckets under 2 samples', () => {
  const g = measureGroups([
    { header: { channel: 'slack', audience: 'peer' }, body: 'a b' },
    { header: { channel: 'slack', audience: 'peer' }, body: 'a b c' },
    { header: { channel: 'slack', audience: 'manager' }, body: 'x' },
    { header: { channel: 'email' }, body: 'y' },
  ])
  assert.deepEqual(Object.keys(g).sort(), ['all', 'slack', 'slack/peer'])
  assert.equal(g.all.count, 4)
  assert.equal(g.slack.count, 3)
  assert.equal(g['slack/peer'].count, 2)
})

test('missing channel and audience group as other', () => {
  const g = measureGroups([{ header: {}, body: 'a' }, { header: {}, body: 'b' }])
  assert.deepEqual(Object.keys(g).sort(), ['all', 'other', 'other/other'])
})

test('vp measure writes measures.json from the training set', () => {
  const build = fs.mkdtempSync(path.join(os.tmpdir(), 'vp-measure-'))
  fs.mkdirSync(path.join(build, 'samples'))
  for (const [id, body] of [['001', 'one two'], ['002', 'three']]) {
    fs.writeFileSync(path.join(build, 'samples', `${id}.md`), `---\nchannel: slack\naudience: peer\n---\n${body}`)
  }
  const r = spawnSync('node', [VP, 'measure', '--build', build], { encoding: 'utf8' })
  assert.equal(r.status, 0)
  const out = JSON.parse(r.stdout)
  assert.equal(out.ok, true)
  assert.equal(out.groups.all.words_median, 1.5)
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(build, 'measures.json'), 'utf8')), out.groups)
  const bad = spawnSync('node', [VP, 'measure', '--build', build, '--dir', 'nope'], { encoding: 'utf8' })
  assert.equal(bad.status, 1)
  assert.equal(JSON.parse(bad.stdout).ok, false)
})

test('CRLF bodies measure the same as LF', () => {
  const lf = ['Hi [NAME],\n\nAttached.\nThanks,\nJ', 'Hi [NAME],\n\nDone.\nThanks,\nJ']
  const crlf = lf.map((b) => b.replace(/\n/g, '\r\n'))
  assert.deepEqual(measure(crlf), measure(lf))
  assert.equal(measure(crlf).multi_paragraph_rate, 1)
  assert.deepEqual(measure(crlf).greetings[0], { form: 'hi', rate: 1 })
  assert.deepEqual(measure(crlf).signoffs[0], { form: 'thanks', rate: 1 })
})
