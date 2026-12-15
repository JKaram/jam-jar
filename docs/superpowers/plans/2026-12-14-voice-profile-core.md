# Voice Profile, Phase 1 (Builder Core) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A jam-jar plugin whose `build-voice-profile` skill turns a folder of writing samples into an evidence-backed, tuned, blind-tested writing-voice skill, entirely in the terminal.

**Architecture:** The skill's SKILL.md orchestrates the user's own agent through the pipeline. Judgement steps (scrub, gist, questions, analysis, merge, compile, judge, draft) follow prompt files in `prompts/` and write JSON/Markdown into a build folder. Every mechanical step is a subcommand of one zero-dependency Node CLI, `scripts/vp.mjs`, which reads/writes that build folder and prints JSON.

**Tech Stack:** Node 22 ESM (`.mjs`), no npm dependencies, `node:test` for tests. Plugin packaging per jam-jar conventions.

**Spec:** `docs/superpowers/specs/2026-12-14-voice-profile-design.md`. Phase 2 (browser UI) gets its own plan after this phase's exit test.

## Global Constraints

- Zero runtime dependencies; Node ≥ 22 built-ins only.
- All data stays on the user's machine; no network calls from scripts.
- Real (even scrubbed) messages are never committed. Jamie's set lives in `.local-samples/` at repo root, git-ignored.
- Build data lives outside the skills folder: default `~/.claude/voice-profiles/<name>/build/`. Generated skill installs to `~/.claude/skills/<name>/`. `VP_HOME` env var replaces `~/.claude` (tests use a temp dir).
- Opt-out (`keepSamples: false`): build folder in `os.tmpdir()`, deleted after the blind test; no `examples/`; user approves every line of their own writing left in `SKILL.md`.
- The generated skill never reads build data and has no runtime dependency on the plugin.
- Starting values (tunable): suggest ~20 samples; warn below 10; refuse below 6. `SKILL.md` body ≤ 600 words. Tuning loop max 3 rounds.
- Confidence: **strong** = 3+ distinct training samples, **weak** = 1–2, **author-confirmed** = from an answer.
- Phase 1 never copies raw input: the agent reads the user's own folder and writes only scrubbed files. The spec's temporary raw folder arrives with the phase 2 UI.
- Commits: conventional, scope `voice-profile` (e.g. `feat(voice-profile): …`), on branch `feat/voice-profile`.

## Review Focus

1. **Install target already exists** (e.g. the user's old hand-written voice skill under the same name): never overwrite a folder the plugin didn't create; rebuilding a generated one replaces it. → Task 9 tests.
2. **A channel with only one or two samples**: the split must never leave a channel with zero training samples. → Task 3 tests.
3. **Smart quotes, emoji, odd whitespace in excerpts**: excerpt verification must match after normalising, not reject valid evidence. → Task 5 tests.
4. **Pasted email threads with quoted replies** (`> …`, `On … wrote:`): intake must flag them, or the profile learns other people's writing. → Task 1 tests.
5. **Placeholders like `[NAME]`** must count as one ordinary word in measures and must not be flagged as leftovers. → Tasks 2 and 4 tests.

---

## File Structure

```
skills/voice-profile/
  .claude-plugin/plugin.json
  README.md
  skills/build-voice-profile/
    SKILL.md                     orchestration: the pipeline, step by step
    prompts/                     one file per model step
      scrub.md gist.md questions.md analyze.md merge.md compile.md judge.md draft.md
    templates/profile-SKILL.md   skeleton of the generated skill
    scripts/
      vp.mjs                     CLI dispatcher: vp <command> [--flags] → JSON on stdout
      lib/frontmatter.mjs        parse/serialise sample headers
      lib/paths.mjs              VP_HOME, build/install dirs
      lib/text.mjs               words, sentences, placeholders, normalise
      lib/rng.mjs                seeded PRNG (mulberry32)
      commands/intake.mjs leftovers.mjs split.mjs measure.mjs evidence.mjs
               compile-check.mjs compare.mjs blind.mjs install.mjs
  fixtures/
    formal-fran/  samples/*.md  options.json
    terse-tam/    samples/*.md  options.json
  test/*.test.mjs
```

**Build folder layout** (all commands take `--build <dir>`):

```
build/
  options.json  intake.json
  scrubbed/<id>.md        all samples, scrubbed (model writes)
  samples/ dev/ test/     split copies of scrubbed/
  split.json  gists.json  questions.json  answers.json
  runs/analysis/<id>.json
  measures.json
  evidence.json  evidence.md       evidence.json is canonical; .md is rendered
  profile/SKILL.md  profile/examples/<channel>.md   compiled, pre-install
  compile-map.json
  runs/tune-<n>/drafts/<id>.md  runs/tune-<n>/compare.json  runs/tune-<n>/judge.md
  runs/blind/drafts/<id>.md  pairs.json  blind-answers.json  blind-result.json
  feedback.md             (kept mode, written by the generated skill)
```

`evidence.json` replaces the spec's `evidence.md` as source of truth so scripts can verify it; `evidence.md` is rendered from it for people. (Plan-level call.)

## Shared data shapes

```js
// sample header (frontmatter), all optional at intake
{ channel: 'slack'|'email'|'other', audience: 'manager'|'peer'|'report'|'external'|'group'|'other',
  purpose: string, context: string }
// options.json
{ name: string /* ^[a-z][a-z0-9-]{1,40}$ */, keepSamples: boolean, channels: string[], installDir?: string }
// runs/analysis/<id>.json  (analyze.md output)
{ sample: string, defaultVersion: string,
  differences: [{ category: 'voice'|'situation'|'mechanics'|'avoids', statement: string, excerpt: string }] }
// evidence.json  (merge.md output, normalised by `vp evidence`)
{ claims: [{ id: string /* V1, S1, M1, A1 */, category, scope: { channel?, audience? },
             statement: string, confidence: 'strong'|'weak'|'author-confirmed',
             evidence: [{ sample: string, excerpt: string }], answers?: string[] }],
  gaps: [{ channel?: string, audience?: string, note: string }] }
// compile-map.json
[{ rule: string /* exact bullet text in SKILL.md */, claims: string[] }]
// gists.json
{ [id]: string }
// questions.json / answers.json
[{ id: string, question: string, samples: string[], answer?: string }]
```

---

### Task 1: Plugin scaffold, sample parsing, intake

**Files:**
- Create: `skills/voice-profile/.claude-plugin/plugin.json`, `skills/voice-profile/README.md`, `scripts/vp.mjs`, `scripts/lib/frontmatter.mjs`, `scripts/lib/paths.mjs`, `scripts/commands/intake.mjs` (all `scripts/` paths under `skills/voice-profile/skills/build-voice-profile/`)
- Modify: `.claude-plugin/marketplace.json` (add `voice-profile`, source `./skills/voice-profile`), root `README.md` (table row), `.gitignore` (add `.local-samples/`)
- Test: `skills/voice-profile/test/frontmatter.test.mjs`, `skills/voice-profile/test/intake.test.mjs`

**Interfaces:**
- Produces: `parseSample(text) -> { header: object, body: string }`; `serializeSample({header, body}) -> string`; `paths.home() -> string` (VP_HOME or `~/.claude`); `paths.buildDir(name, keepSamples) -> string`; `paths.installDir(name, override?) -> string`; `vp intake --input <dir> --build <dir>` → writes `build/options.json`, `build/intake.json` = `{ ok, count, ids: string[], warnings: string[], errors: string[], missing: { [id]: string[] } }`. `vp.mjs` dispatch: `vp <command> --flag value`; each command module exports `run(flags) -> object`; non-ok results exit 1.

- [ ] **Step 1: Write the failing tests**

```js
test('parses header with comments and quoted values', () => {
  const s = parseSample('---\nchannel: slack   # slack | email\ncontext: "can you cover thursday?"\n---\ncan\'t thursday')
  assert.deepEqual(s.header, { channel: 'slack', context: 'can you cover thursday?' })
  assert.equal(s.body, "can't thursday")
})
test('sample without header is all body', () => assert.deepEqual(parseSample('hi').header, {}))
test('round-trips', () => { const s = { header: { channel: 'email' }, body: 'Hi' }; assert.deepEqual(parseSample(serializeSample(s)), s) })

test('intake accepts a valid folder', () => { /* 12 samples + options → ok, count 12, ids sorted */ })
test('intake warns under 10 and refuses under 6', () => { /* 8 → ok + warning; 5 → ok:false */ })
test('intake rejects bad profile name', () => { /* name "My Voice" → error */ })
test('intake flags quoted replies', () => {
  // body containing a line starting "> " or matching /^On .+ wrote:$/m → error naming the sample id
})
test('intake rejects empty body', () => {})
test('intake reports missing header fields per sample', () => { /* missing: { '003': ['audience','purpose'] } */ })
```

- [ ] **Step 2: Run to verify they fail**
Run: `node --test skills/voice-profile/test/`
Expected: FAIL (modules not found)

- [ ] **Step 3: Implement** `frontmatter.mjs` (flat `key: value` YAML subset: strips ` # comment` outside quotes, unquotes `"…"`), `paths.mjs`, `intake.mjs` (reads `*.md` from input, never copies raw files; copies `options.json`; sample id = filename stem), `vp.mjs` dispatcher, `plugin.json` (`name: voice-profile`, version `0.1.0`, author Jamie, MIT), marketplace/README/.gitignore edits.

- [ ] **Step 4: Run tests**
Run: `node --test skills/voice-profile/test/`
Expected: PASS

- [ ] **Step 5: Commit**
`git commit -m "feat(voice-profile): scaffold plugin and sample intake"`

---

### Task 2: Leftover check after scrubbing

**Files:**
- Create: `scripts/lib/text.mjs`, `scripts/commands/leftovers.mjs`
- Test: `skills/voice-profile/test/leftovers.test.mjs`, `skills/voice-profile/test/text.test.mjs`

**Interfaces:**
- Consumes: `parseSample`, intake ids.
- Produces: `text.PLACEHOLDER = /\[[A-Z][A-Z_]*\]/g`; `text.words(s) -> string[]` (a placeholder is one word); `text.sentences(s) -> string[]`; `text.normalize(s) -> string` (NFKC, curly→straight quotes, collapse whitespace, trim); `leftovers(raw: string, scrubbed: string) -> [{ kind: 'email'|'url'|'phone'|'handle'|'name', match: string }]`; `vp leftovers --input <dir> --build <dir>` compares each input sample with `build/scrubbed/<id>.md` (body and `context` header both) → `{ ok, flags: { [id]: Flag[] }, missing: string[] }`.

- [ ] **Step 1: Write the failing tests**

```js
test('placeholder counts as one word', () => assert.deepEqual(words('hey [NAME], ok'), ['hey', '[NAME]', 'ok']))
test('flags email, url, phone, @handle left in scrubbed text', () => {})
test('flags a mid-sentence capitalised word from raw that survives scrubbing', () => {
  assert.deepEqual(leftovers('thanks Dana for that', 'thanks Dana for that').map(f => f.match), ['Dana'])
})
test('does not flag placeholders or sentence-initial capitals or "I"', () => {
  assert.deepEqual(leftovers('Thanks Dana. I agree', 'Thanks [NAME]. I agree'), [])
})
test('reports samples with no scrubbed file', () => {})
test('checks the context header as well as the body', () => {})
```

- [ ] **Step 2: Run to verify they fail** — `node --test skills/voice-profile/test/` → FAIL
- [ ] **Step 3: Implement** `text.mjs` and `leftovers.mjs`. A "name" flag = a token capitalised mid-sentence in raw that appears unchanged in scrubbed; flags are for the model to review, so false positives are acceptable.
- [ ] **Step 4: Run tests** → PASS
- [ ] **Step 5: Commit** `feat(voice-profile): check scrubbed samples for leftovers`

---

### Task 3: Stratified split

**Files:**
- Create: `scripts/lib/rng.mjs`, `scripts/commands/split.mjs`
- Test: `skills/voice-profile/test/split.test.mjs`

**Interfaces:**
- Consumes: `build/scrubbed/*.md`, `parseSample`.
- Produces: `split(samples: [{id, channel}], seed = 1) -> { samples: string[], dev: string[], test: string[] }`; `vp split --build <dir> [--seed n]` copies files into `samples/ dev/ test/` and writes `split.json` `{ seed, samples, dev, test }`. If `split.json` already exists, reuse its assignment and only place ids not in it into `samples/`; `--reset` discards it and splits afresh (used for a re-test with a new `--seed`).

Sizing: per channel, dev = test = `floor(n * 0.15)`, but each held-out set takes from a channel only while that channel keeps ≥ 2 training samples; overall dev and test each ≥ 2 (taken from the largest channels) when total ≥ 6.

- [ ] **Step 1: Write the failing tests**

```js
test('20 samples split 14/3/3-ish with disjoint sets covering all ids', () => {})
test('deterministic for a seed', () => assert.deepEqual(split(S, 7), split(S, 7)))
test('channel with 2 samples keeps both in training', () => {
  const r = split([...slack(16), ...email(2)])
  assert.equal(r.samples.filter(isEmail).length, 2)
})
test('dev and test each have at least 2 when total >= 6', () => {})
test('existing split.json is reused; new ids go to samples', () => {})
test('--reset with a new seed produces a fresh assignment', () => {})
```

- [ ] **Step 2: Run → FAIL**  - [ ] **Step 3: Implement** (mulberry32 shuffle per channel)  - [ ] **Step 4: Run → PASS**
- [ ] **Step 5: Commit** `feat(voice-profile): stratified held-out split`

---

### Task 4: Measures

**Files:**
- Create: `scripts/commands/measure.mjs`
- Test: `skills/voice-profile/test/measure.test.mjs`

**Interfaces:**
- Consumes: `text.words`, `text.sentences`, `parseSample`.
- Produces: `measure(bodies: string[]) -> Measures` with exactly these keys: `count, words_median, words_p90, sentences_median, words_per_sentence_median, lowercase_start_rate, final_period_rate, exclamation_rate, question_rate, emoji_rate, spaced_hyphen_rate, em_dash_rate, contractions_per_100_words, multi_paragraph_rate, bullet_rate, greetings: [{form, rate}], signoffs: [{form, rate}]` (rates are share of messages, 0–1; greetings/signoffs top 3). `measureGroups(samples) -> { all, [channel], [channel/audience] }` (groups with < 2 samples omitted). `vp measure --build <dir> [--dir samples]` → writes `measures.json`.

Greeting form = first line lowercased, stripped of placeholders and trailing punctuation, if ≤ 3 words and the message has more lines; else `"(none)"`. Sign-off form = last line by the same rule.

- [ ] **Step 1: Write the failing tests**

```js
test('words and lowercase start', () => {
  const m = measure(["can't thursday, dentist", 'Sure - np'])
  assert.equal(m.words_median, 2.5); assert.equal(m.lowercase_start_rate, 0.5); assert.equal(m.spaced_hyphen_rate, 0.5)
})
test('placeholder is one ordinary word and not a capital start', () => {
  assert.equal(measure(['[NAME] can you check']).words_median, 4)
  assert.equal(measure(['[NAME] can you check']).lowercase_start_rate, 1)
})
test('greeting and signoff forms', () => {
  const m = measure(['Hi [NAME],\nAttached.\nThanks,\nJ', 'Hi [NAME],\nDone.\nThanks,\nJ'])
  assert.deepEqual(m.greetings[0], { form: 'hi', rate: 1 })
})
test('groups omit buckets under 2 samples', () => {})
test('emoji counted', () => {})
```

- [ ] **Step 2: Run → FAIL**  - [ ] **Step 3: Implement**  - [ ] **Step 4: Run → PASS**
- [ ] **Step 5: Commit** `feat(voice-profile): measure writing mechanics`

---

### Task 5: Evidence verification and rendering

**Files:**
- Create: `scripts/commands/evidence.mjs`
- Test: `skills/voice-profile/test/evidence.test.mjs`

**Interfaces:**
- Consumes: `text.normalize`, `split.json`, `answers.json`.
- Produces: `verifyEvidence(evidence, trainingBodies: {[id]: string}, answerIds: string[]) -> { ok, errors: string[], evidence }` where returned evidence has confidence recomputed; `renderEvidence(evidence) -> string` (Markdown: `## Voice / Situations / Mechanics / Avoids / Gaps`, each claim `**V1** statement _(strong)_` then `> excerpt — 007`). `vp evidence --build <dir>` verifies `evidence.json`, rewrites it normalised, writes `evidence.md`.

Rules: excerpt must be a substring of its sample's body after `normalize` on both; sample must be in `split.samples` (never dev/test); claim ids unique and prefixed by category (`V`,`S`,`M`,`A`); confidence = `author-confirmed` if `answers` non-empty and every id exists, else by distinct evidence samples (≥3 strong, 1–2 weak); a claim with no evidence and no answers is an error.

- [ ] **Step 1: Write the failing tests**

```js
test('accepts excerpt with curly quotes vs straight in sample', () => {
  // sample: "can't thursday"  excerpt: "can’t thursday" → ok
})
test('rejects excerpt not in its sample', () => {})
test('rejects evidence citing a dev or test sample', () => {})
test('recomputes confidence from distinct samples', () => {
  // 3 excerpts from 2 samples → 'weak'; from 3 samples → 'strong'
})
test('author-confirmed requires existing answer ids', () => {})
test('renders grouped markdown with excerpts', () => {})
```

- [ ] **Step 2: Run → FAIL**  - [ ] **Step 3: Implement**  - [ ] **Step 4: Run → PASS**
- [ ] **Step 5: Commit** `feat(voice-profile): verify and render evidence`

---

### Task 6: Profile template and compile check

**Files:**
- Create: `skills/build-voice-profile/templates/profile-SKILL.md`, `scripts/commands/compile-check.mjs`
- Test: `skills/voice-profile/test/compile-check.test.mjs`

**Interfaces:**
- Consumes: `evidence.json`, `text.words`.
- Produces: `checkCompiled(skillMd: string, map: [{rule, claims}], evidence) -> { ok, errors, bodyWords }`; `vp compile-check --build <dir>` checks `profile/SKILL.md` + `compile-map.json`.

Template (exact headings, in order; compile fills the `{{…}}`):

```markdown
---
name: {{name}}
description: Writes Slack messages, emails and similar text in {{person}}'s voice. Use when drafting, replying to or rewriting messages for them.
---

# Writing as {{person}}

## How {{person}} differs from default AI writing
## Voice
## By situation
## Avoid
## Examples
## Longer drafts
## Feedback
```

`## Longer drafts` (kept mode) tells the agent to read `examples/<channel>.md` for long or unusual drafts; omitted in opt-out. `## Feedback` is fixed copy: on an edited draft or "doesn't sound like me", propose a one-line change to this file and apply it once the user agrees; in kept mode also append it, dated, to `{{feedbackPath}}`; never read anything under `{{home}}/voice-profiles/`.

Checks: all seven (six in opt-out) headings present in order; body (after frontmatter) ≤ 600 words; every bullet under the first four sections appears verbatim in the map; every map entry's rule appears in SKILL.md and cites ≥ 1 existing claim id; frontmatter `name` matches options.

- [ ] **Step 1: Write the failing tests** — `passes a valid compiled profile`, `fails over 600 words`, `fails on an unmapped rule bullet`, `fails on a map entry citing unknown claim`, `fails on missing or reordered heading`, `opt-out profile without "Longer drafts" passes`.
- [ ] **Step 2: Run → FAIL**  - [ ] **Step 3: Implement**  - [ ] **Step 4: Run → PASS**
- [ ] **Step 5: Commit** `feat(voice-profile): profile template and compile check`

---

### Task 7: Tuning comparison

**Files:**
- Create: `scripts/commands/compare.mjs`
- Test: `skills/voice-profile/test/compare.test.mjs`

**Interfaces:**
- Consumes: `measure`.
- Produces: `compareMeasures(real: Measures, drafts: Measures) -> [{ key, real, draft, flagged: boolean }]`; `vp compare --build <dir> --run <n>` measures `dev/` vs `runs/tune-<n>/drafts/` (by channel and all) (drafts carry no header; each is grouped by its dev sample's header) → `runs/tune-<n>/compare.json` `{ groups: { [group]: Row[] }, flaggedCount }`.

Flag rules: rates flagged when `|draft − real| > 0.25`; medians/p90 flagged when relative diff > 0.3 **and** absolute diff ≥ 3; greetings/signoffs flagged when the top form differs.

- [ ] **Step 1: Write the failing tests** — `identical sets flag nothing`, `doubling length flags words_median`, `small absolute diff on short messages not flagged` (2 vs 4 words), `different top greeting flagged`, `missing draft for a dev id is an error`.
- [ ] **Step 2: Run → FAIL**  - [ ] **Step 3: Implement**  - [ ] **Step 4: Run → PASS**
- [ ] **Step 5: Commit** `feat(voice-profile): compare drafts with held-out messages`

---

### Task 8: Blind test pairs and scoring

**Files:**
- Create: `scripts/commands/blind.mjs`
- Test: `skills/voice-profile/test/blind.test.mjs`

**Interfaces:**
- Consumes: `rng`, `split.json`.
- Produces: `vp blind-pairs --build <dir> [--seed n]` reads `test/` and `runs/blind/drafts/` → writes `pairs.json` `[{ sample, real: 'A'|'B' }]`, prints `{ pairs: [{ n, situation: {channel,audience,purpose}, A: string, B: string }] }` (no labels). `vp blind-score --build <dir>` reads `blind-answers.json` `{ [n]: 'A'|'B'|'cant-tell' }` → writes and prints `blind-result.json` `{ total, spotted, fooled, cantTell, spottedSamples: string[] }`. `score(pairs, answers)` pure.

"Spotted" = the user picked the real message; "fooled" = picked the draft. Pass display: `spotted ≤ total / 2` reads as "couldn't reliably tell" (informational, not a gate).

- [ ] **Step 1: Write the failing tests** — `pairs cover every test sample once`, `A/B assignment is seeded and roughly balanced`, `printed pairs carry no real/draft label`, `scores spotted, fooled, cant-tell`, `errors if a test sample has no draft`.
- [ ] **Step 2: Run → FAIL**  - [ ] **Step 3: Implement**  - [ ] **Step 4: Run → PASS**
- [ ] **Step 5: Commit** `feat(voice-profile): blind test pairs and scoring`

---

### Task 9: Install, kept-lines and opt-out cleanup

**Files:**
- Create: `scripts/commands/install.mjs`
- Test: `skills/voice-profile/test/install.test.mjs`

**Interfaces:**
- Consumes: `paths`, `options.json`, `profile/`.
- Produces: `vp kept-lines --build <dir>` → `{ lines: [{ file, line }] }`: lines of `profile/SKILL.md` and `profile/examples/*` sharing any 6-word sequence (after `normalize`, lowercased) with a scrubbed sample. `vp install --build <dir>` copies `profile/` to the install dir and writes a marker file `.voice-profile` (`{ name, builtAt }`); refuses (`ok:false`) if the target exists without the marker; replaces it if the marker is present. In opt-out it skips `examples/` and then deletes the build folder (only if the build path is under `os.tmpdir()`). Kept mode creates `<home>/voice-profiles/<name>/feedback.md` if missing.

- [ ] **Step 1: Write the failing tests**

```js
test('installs into empty target with marker', () => {})
test('refuses to overwrite a folder without the marker', () => {
  // pre-create VP_HOME/skills/my-voice/SKILL.md → ok:false, file untouched
})
test('replaces a previously generated install', () => {})
test('opt-out: no examples/, build dir under tmpdir deleted', () => {})
test('opt-out never deletes a build dir outside tmpdir', () => {})
test('kept-lines finds a 6-word run copied from a sample', () => {})
test('kept mode creates feedback.md once and never overwrites it', () => {})
```

- [ ] **Step 2: Run → FAIL**  - [ ] **Step 3: Implement**  - [ ] **Step 4: Run → PASS**
- [ ] **Step 5: Commit** `feat(voice-profile): install generated skill safely`

---

### Task 10: Builder SKILL.md and model-step prompts

**Files:**
- Create: `skills/build-voice-profile/SKILL.md`, `prompts/{scrub,gist,questions,analyze,merge,compile,judge,draft}.md`
- Test: `skills/voice-profile/test/skill-wiring.test.mjs`

**Interfaces:**
- Consumes: every `vp` command above; data shapes above.
- Produces: the orchestration the agent follows.

SKILL.md frontmatter: `name: build-voice-profile`, description: "Builds or rebuilds a writing-voice skill from someone's real messages, so their agent can draft Slack messages and emails that sound like them. Use when the user wants to create, rebuild or test their writing voice profile." Before writing it, read `mattpocock-skills:writing-for-agents` and `superpowers:writing-skills`.

Pipeline the SKILL.md prescribes (numbers match the spec's steps; each line names its prompt or command):

1. Ask for the samples folder (point to the header format and the ~20-sample guidance); `vp intake`. For each sample, a subagent follows `scrub.md` → `build/scrubbed/<id>.md`; `vp leftovers`; resolve flags with the user; re-run until clean.
2. `vp split`; one subagent follows `gist.md` for each dev/test sample → `gists.json`.
3. `questions.md` (infer missing headers, find ambiguities and situation gaps, ≤ 8 questions) → `questions.json`; ask with the question tool (free-text via "Other"); → `answers.json`; apply header fixes to scrubbed files.
4. One subagent per training sample follows `analyze.md` (write the default-AI version for the situation, then list differences, each with a verbatim excerpt) → `runs/analysis/<id>.json`.
5. `vp measure`.
6. `merge.md` (cluster differences into claims, fold in measures as `M` claims citing samples, answers as author-confirmed, list gaps) → `evidence.json`; `vp evidence`; fix and repeat on errors.
8. `compile.md` (fill the template from strong/author-confirmed claims first, weak only where nothing stronger covers a situation; examples from training samples) → `profile/`, `compile-map.json`; `vp compile-check`.
9. Tuning, rounds 1–3: fresh subagents get **only** `profile/` plus each dev sample's header and gist, follow `draft.md` → `runs/tune-<n>/drafts/<id>.md`; `vp compare`; `judge.md` (real vs draft side by side: list voice differences, ignore content) → `judge.md`; if flags or judge findings remain, revise evidence/compile (back to 6/8) and run the next round.
10. Blind: drafts for `test/` the same way → `runs/blind/drafts/`; `vp blind-pairs`; show each pair, ask "Which one did you write?" (A / B / Can't tell); write `blind-answers.json`; `vp blind-score`; for each spotted pair ask what gave it away; offer one revision round using those notes (dev only, never re-test on the same test set).
11. Review: show `evidence.md` summary and the profile; opt-out: `vp kept-lines`, user approves each or compile paraphrases; `vp install`; tell the user where it was installed and how to give feedback. If the session looks remote/cloud (no persistent home), warn that the installed profile may not survive the session.

Prompt files: each states its input files, its exact output path and shape (from Shared data shapes), and its rules. Key rules to encode: all user-facing wording speaks as "I", says what's happening, why and what's next, and never uses "held-out", "claims" or "evidence"; questions.md infers `purpose` for every sample (shown for correction) and asks for any missing `channel`/`audience`, which are required before step 4; scrub covers the `context` header as well as the body; scrub replaces people/companies/clients/projects/places/numbers that identify with `[NAME]`, `[COMPANY]`, `[CLIENT]`, `[PROJECT]`, `[PLACE]`, `[NUMBER]`, changing nothing else (spelling, case, punctuation stay exactly); analyze statements are phrased as differences from the default ("Declines in one clause with the reason, no apology" not "direct"); merge never invents a claim without an excerpt or answer; draft gets nothing but the profile and the situation.

- [ ] **Step 1: Write the failing test**

```js
test('every vp command named in SKILL.md exists in vp.mjs', () => {})
test('every prompts/*.md named in SKILL.md exists, and every prompt file is named', () => {})
test('every prompt names an output path under build/', () => {})
```

- [ ] **Step 2: Run → FAIL**  - [ ] **Step 3: Write SKILL.md and prompts**  - [ ] **Step 4: Run → PASS**
- [ ] **Step 5: Commit** `feat(voice-profile): builder skill and step prompts`

---

### Task 11: Synthetic fixture voices

**Files:**
- Create: `skills/voice-profile/fixtures/formal-fran/{options.json,samples/001.md…020.md}`, `skills/voice-profile/fixtures/terse-tam/{…}`
- Test: `skills/voice-profile/test/fixtures.test.mjs`

**Interfaces:**
- Consumes: `vp intake`.
- Produces: two committed sample sets.

**Formal Fran:** account manager; long, warm, formal emails; "Hi [NAME]," / "Kind regards, Fran"; British spelling; semicolons; Slack messages still full sentences with greetings. **Terse Tam:** engineer; lowercase Slack, no greetings, "np", "lgtm", spaced hyphens; emails 1–3 lines, "Thanks, Tam". Each: 20 messages, mix of Slack and email across manager/peer/report/external, full headers, already using placeholders (no real names). Write them so each voice has 4–5 consistent quirks a profile should catch; list those quirks in `fixtures/<voice>/EXPECTED.md` for the end-to-end check.

- [ ] **Step 1: Write the failing test** — `each fixture passes vp intake with 20 samples and no warnings`, `vp leftovers on a fixture against itself flags nothing`.
- [ ] **Step 2: Run → FAIL**  - [ ] **Step 3: Write fixtures**  - [ ] **Step 4: Run → PASS**
- [ ] **Step 5: Commit** `test(voice-profile): synthetic fixture voices`

---

### Task 12: End-to-end run on a fixture

**Files:**
- Create: `skills/voice-profile/test/e2e-notes.md` (record of the run)

- [ ] **Step 1:** In a fresh session with the plugin loaded from the working tree (`claude --plugin-dir skills/voice-profile`), set `VP_HOME` to a temp dir and run the skill on `fixtures/terse-tam` with `keepSamples: true`. Answer questions as Tam would (per `EXPECTED.md`). For the blind test, answer as an outside reader would.
- [ ] **Step 2: Verify** `vp evidence` and `vp compile-check` pass on the final build; the installed `SKILL.md` is ≤ 600 words; every quirk in `EXPECTED.md` appears as a rule; `compare.json` of the last tuning round has `flaggedCount` ≤ 2.
- [ ] **Step 3:** Repeat on `fixtures/formal-fran` with `keepSamples: false`; verify no `examples/`, `kept-lines` was shown, and the tmp build folder is gone.
- [ ] **Step 4:** Record outcomes, failures and prompt fixes in `e2e-notes.md`; fix and re-run until both pass.
- [ ] **Step 5: Commit** `test(voice-profile): end-to-end runs on fixtures`

---

### Task 13: Phase 1 exit test (Jamie)

Manual; Jamie runs it.

- [ ] **Step 1:** Jamie gathers ~20+ real messages into `.local-samples/jamie/samples/` (git-ignored) with headers, plus `options.json`.
- [ ] **Step 2:** Run the skill end to end, keeping samples.
- [ ] **Step 3: Exit criterion:** in the terminal blind test, Jamie can't reliably pick out their own messages (`spotted ≤ total / 2`). If not met, use the "what gave it away" notes to fix prompts (not the profile by hand) and re-test by adding new messages and running a fresh build (a reshuffle would put messages Jamie already saw in review into the test).
- [ ] **Step 4:** Note the result in `e2e-notes.md` (no message content), then plan phase 2.
