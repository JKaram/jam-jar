# Voice profile: design

A jam-jar plugin that turns someone's real writing samples into a tested
**writing profile**: a skill their agent loads to draft chat messages,
emails and similar text in their voice.

Status: design, awaiting approval. Working names (`voice-profile` for the
plugin, `build-voice-profile` for the builder skill, `my-voice` for the
generated skill) are placeholders and the builder's call.

## Intent

Jamie's first attempt was a hand-written voice skill. It wasn't built up
from writing samples, and the implementation got lost. This version
starts from the foundation: **samples first, profile second**, and the
profile has to be demonstrably right before anything else gets attention.

It is for **other people installing it from jam-jar**, running it with no
context and no help. They should come away with a profile they trust,
because they've seen it pass a blind test against their own messages.

## Goals

- Build a profile from real samples, where every rule traces back to
  evidence in those samples.
- Capture what makes the person different from default AI writing, not
  generic adjectives ("friendly, concise").
- Keep drafting cheap: one small file per draft, no references re-read.
- Prove the profile works with a blind test the user takes.
- Store samples locally, scrubbed, with an opt-out that stores none.
- A browser UI for collecting samples, answering the agent's questions,
  and taking the blind test.

## Non-goals (for now)

- Importing from Slack or Gmail directly. Samples come in by paste or
  file. Connectors can fill the same input folder later.
- Sending messages. The generated skill drafts; the user sends.
- Mods or Claude Code-only UI. The UI is a browser page so it works
  wherever the skill runs.

## Anti-goals (failure even if it technically works)

- A profile that reads like a brand style guide: true of everyone,
  distinctive of no one.
- Rules the samples don't support.
- Real names, client details or confidential content left in stored
  files.
- A long, opaque process where the user (or the builder) gets lost. Every
  step leaves files you can open and check.

## What a profile is

Based on the research (summarised at the end), the profile follows the
**claims-with-evidence** pattern from the "Author Writing Sheet" paper,
adapted for short messages.

**The core move: contrast with the default.** For each sample, the
builder writes what a default AI would send in the same situation, then
records how the real message differs. Those differences become claims.

There are two artifacts. The writer only ever sees the second.

### 1. Evidence sheet (`build/evidence.md`): the source of truth

Claims grouped into:

- **Voice**: holds in every situation.
- **Situations**: varies by channel (chat, email) and audience (manager,
  peer, report, external, group).
- **Mechanics**: measured by script: message length, sentence length,
  punctuation, capitalisation, greetings and sign-offs.
- **Avoids**: default-AI habits that never appear in their writing.

Each claim has:

- an id
- a one-line statement, phrased as a difference from the default
- a confidence level: **strong** (3+ samples), **weak** (1–2), or
  **author-confirmed** (from a question answer)
- evidence: short scrubbed excerpts, each tagged with its sample id

Gaps (situations with no samples) are listed explicitly.

### 2. Compiled profile: what the drafting agent loads

```
~/.claude/skills/my-voice/
  SKILL.md        ← compact profile, loaded on every draft
  examples/
    chat.md       ← full examples, read only for long/unusual drafts
    email.md
```

- `SKILL.md` contains the condensed rules: top differences from the
  default, voice, by-situation, avoids, plus 2–3 very short examples.
  It has a word budget (starting point ~600 words of body; builder may
  tune). Once loaded it stays in the conversation, so repeated drafts
  cost one read.
- It tells the agent when to open one `examples/` file, and never to read
  build data.
- It includes a feedback rule: when the user edits a draft or says it
  doesn't sound like them, propose a one-line change to `SKILL.md` and
  apply it once they agree. With stored samples, it also appends the
  change to `~/.claude/voice-profiles/<name>/feedback.md` (write-only;
  the drafting skill never reads build data). The next rebuild, run
  through the builder skill, folds `feedback.md` in as author-confirmed
  claims. The generated skill has no runtime dependency on the plugin.
  *(Builder's-check call.)*
- The map from each rule to its claim ids lives in
  `build/compile-map.json`, not in `SKILL.md`, so the profile stays
  clean.

### Storage and the opt-out

Build data lives **outside the skills folder**, so the drafting agent
can't wander into it:

```
~/.claude/voice-profiles/my-voice/build/
  samples/      scrubbed training messages
  dev/          held out, for the automatic tuning loop
  test/         held out, for the blind test only
  answers.json  the user's answers to the agent's questions
  measures.json
  evidence.md
  compile-map.json
  runs/         per-step outputs (per-sample analyses, judge reports)
```

- **Keep samples (default):** everything above stays, so the profile can
  be rebuilt, re-tested, and improved later.
- **Don't keep samples:** build data goes in a temp folder and is deleted
  at the end. The blind test runs before deletion. Before finishing, the
  user sees every line of their own writing left in `SKILL.md` and
  approves it (or the examples become paraphrases). `examples/` isn't
  created.
- **Never kept in either mode:** the raw text the user pasted in. Raw
  text exists only in a temporary session folder, is scrubbed first
  (step 1), and the temp copy is deleted as soon as scrubbing passes.
  Everything after that sees only scrubbed text. *(Builder's-check call.)*

## Input: the samples folder

This is the hand-off point between collection (UI, later connectors) and
the builder, so the builder can be developed and tested on hand-made
folders before the UI exists.

```
samples/
  001.md
  002.md
options.json
```

Each sample is one message with a small header:

```markdown
---
channel: chat             # chat | email | other (Slack, Teams and similar all count as chat)
audience: peer            # manager | peer | report | external | group | other
purpose: turning down a request to cover a shift
context: "can you cover thursday?"   # optional: what it replied to
---
can't thursday, dentist. could do friday morning if that helps
```

The header can be partial. **Channel and audience** are required by the
time analysis runs: the UI collects them with two taps per message, and
the builder asks about any still missing. **Purpose** is inferred by the
agent and shown for correction, not typed. **Context** (what the message
replied to) is optional but encouraged for replies: a short reply only
makes sense next to its question, and the default-AI comparison needs
the same prompt. Context is someone else's words, so it is scrubbed like
the body and never used as evidence of the person's voice; excerpts come
from the body only.

`options.json` holds: profile name, keep or don't keep samples, which
channels to cover, and where to install the generated skill.

### Which messages to ask for

Guidance shown before the person pastes anything:

- **Their own, actually sent.** No drafts, templates, or messages someone
  else or an AI wrote or heavily edited: those teach the profile default
  AI writing.
- **Recent,** roughly the last few months.
- **Everyday over careful.** Short chat replies count as much as long
  emails, and they're most of what the agent will draft.
- **A spread of situations,** including saying no, bad news, disagreeing,
  asking for something, thanks and apologies.
- **Leave out** quoted replies, forwarded text, auto-signatures, pasted
  code or logs.

Target for about 20: roughly 10 chat (Slack, Teams and similar), 5 email, and at least one of each
harder moment; a coverage view tracks this. The builder warns below a
minimum (starting point: 10) and lists which situations are thin. Exact
numbers are the builder's call, to be tuned against real sample sets.

### How the agent talks to the person

The agent speaks as "I" throughout, in the browser and the terminal: it
is the same agent that will later draft their messages. Every step says
what's happening, why, and what's next, including how long it takes and
what is kept. Internal terms ("held-out", "claims", "evidence") never
appear. Draft wording per step lives in the living doc's journey
section.

## The pipeline

Option **B** (chosen): a skill driving the user's own agent, with
scripts for everything mechanical. Each step writes files, so a bad
profile can be traced to the step that caused it.

| # | Step | Who | Output |
|---|------|-----|--------|
| 1 | Validate input; scrub names and identifying details to placeholders (`[NAME]`, `[CLIENT]`); script re-checks for leftovers it can detect; delete the raw temp copy | model + script | scrubbed samples |
| 2 | Split off `dev/` and `test/` (stratified by channel); record the assignment in `split.json` so later rebuilds keep `test/` unseen | script | folders, `split.json` |
| 3 | Infer missing headers; find ambiguities and gaps; ask the user | model | `questions.json` → `answers.json` |
| 4 | Per-sample analysis: write the default-AI version, record differences with excerpts | model, one subagent per sample | `runs/analysis/*.json` |
| 5 | Measure mechanics per channel and audience | script | `measures.json` |
| 6 | Merge candidate claims, count support, set confidence; fold in measures and answers | model | `evidence.md` |
| 7 | Verify every excerpt exists verbatim in a training sample (never `dev/`/`test/`) | script | pass/fail report |
| 8 | Compile `SKILL.md` and `examples/`; check the word budget and that every rule maps to claims | model + script | profile, `compile-map.json` |
| 9 | Tuning loop on `dev/`: a fresh subagent given only the compiled profile drafts each dev situation; the script compares measures and the model judge lists differences; revise steps 6–8. Max 3 rounds | model + script | `runs/tune-*/` |
| 10 | Blind test on `test/`: drafts from the profile shown in shuffled pairs with the real messages; the user picks which one they wrote | UI + script | results |
| 11 | Review: user sees rules with their evidence; opt-out approval of remaining excerpts; install | UI | installed skill |

**What the drafter gets for a held-out sample:** the situation header
plus a neutral one-line **gist** of what the message says ("declines
covering Thursday because of an appointment; offers Friday morning"),
written by the model at split time in its own words. The drafter
re-voices the gist. This tests voice, not content, so the user can't
spot the real message by what it says. It also matches real use, where
the user tells the agent what to say. *(Builder's-check call.)*

**Why two held-out sets:** tuning against the same messages used for the
blind test would make the test flatter the profile. `test/` is never
seen before step 10: the agent that writes the profile never reads a
set-aside message, and the tuning judge describes differences without
quoting the real messages.

**Sizes:** with 20 or more messages, at least 4 go to the blind test
(about 20%) and at least 2 to tuning, keeping at least 2 per channel in
training. A re-test after a blind test needs a fresh build with new
messages; reshuffling would test on messages the person already read
in review.

**Blind test result:** reported to the user, not used as a hard gate:
with a handful of pairs the statistics are weak. Each pair the user gets
"right" (spots the fake) comes with a prompt to say what gave it away,
which feeds one more revision if they want it.

## The UI

A local browser page, using the same pattern as the superpowers visual
companion: the skill's first instruction runs a bundled Node server
script (no dependencies). It serves on `localhost` behind a session key
and opens the browser. The page and the agent communicate through files
in a session folder. A blocking wait script lets the agent pause until
the page submits, so the user never types "done" in the terminal.

Screens:

1. **Samples and options.** Paste or drop messages; tap channel and
   audience for each; optionally paste what it replied to; choose
   options. A coverage view shows thin situations. Submitting writes
   `samples/` + `options.json`.
2. **Questions.** The agent's questions from step 3 ("Dana: manager or
   peer?", "Is 'cheers' your usual sign-off?", "No examples of saying no.
   How would you turn down a request from your manager?"). Answers can
   become author-confirmed claims.
3. **Progress.** Which step is running, in plain words.
4. **Blind test.** Side-by-side pairs; click the one you wrote.
5. **Review.** Rules with evidence; excerpt approval in opt-out mode;
   install.

**Fallback:** if no browser can open (remote or headless), the same steps
run in the terminal: pasted samples, the agent's built-in question tool,
pairs shown inline.

## Build order

1. **Builder core, all steps in terminal form**, developed against
   hand-made sample folders. This includes a terminal blind test (pairs
   shown inline, answered with the agent's question tool), because that
   is the bar for phase 1. **Exit criterion:** Jamie takes the terminal
   blind test on their own profile and can't reliably pick out their own
   messages. *(Builder's-check call.)*
2. **UI** on top, writing the same folder the core reads and showing the
   same blind test in the browser.

## Development sample sets

Decided with Jamie:

- **Jamie's real messages**: the main tuning set and the phase 1 exit
  test. Kept **local only** in a git-ignored folder; jam-jar is a public
  repo, so real messages (even scrubbed) are never committed.
- **One or two synthetic voices**, committed as fixtures for repeatable
  tests: ~20 model-written messages per invented person, deliberately
  unlike Jamie (e.g. long, warm, formal; signs off "Kind regards").
  Caveat: synthetic voices sit closer to default AI writing, so they're
  an easier test than a real person. They check the builder generalises;
  they don't prove it.
- **A real second person** if someone offers; not a blocker.

## Constraints

- Runs inside the user's own agent session; no API keys, no services
  other than the agent's model.
- Scripts need Node (already required by jam-jar's mod and by the
  visual companion).
- Packaged as a jam-jar plugin under `skills/` (a skill with bundled
  scripts), listed in `.claude-plugin/marketplace.json`.
- Every file the builder keeps is scrubbed and stays on the user's machine. The messages are still read by the model, and Claude Code keeps its own session history; the opt-out doesn't delete that, and the builder says so.
- **Hosts:** local Claude Code (CLI and desktop app) for v1. Cloud or
  remote sessions, where `~/.claude` may not persist, are out of scope;
  there the terminal fallback still works, but the user is warned the
  profile may not survive the session. *(Builder's-check call.)*
- **Adding samples later** is out of scope for v1. Rebuilds run from
  scratch on all stored samples, but `split.json` keeps the held-out
  assignment fixed so this can be added without a redesign.
  *(Builder's-check call.)*

## Left to the builder

- Script language details (Node expected), file formats beyond what's
  specified, and prompt wording for each model step.
- The `dev`/`test` sizes, sample minimums and the `SKILL.md` word budget,
  tuned on real sample sets.
- How the scrubber detects identifying details beyond names.
- Exact contents of the synthetic voices (see Development sample sets).

## Approaches considered

- **A. Instructions-only skill.** Simplest to ship, but a long multi-step
  job run purely from instructions drifts, fills the context with every
  sample, and can't measure reliably. Closest to where the first attempt
  got lost. Rejected.
- **B. Skill plus scripts.** *Chosen.* Exact where exactness matters,
  inspectable at every step, runs on the user's agent, and the UI drives
  the same scripts.
- **C. Standalone pipeline calling Claude directly.** Most repeatable,
  but outside the user's session, may need an API key, and is far from
  the product. Could be added later as a test harness reusing B's
  prompts.

## Research behind this

- Sectioned markdown style guides (MindStudio, Composio, UMD email
  exercise): common, unmeasured. Useful ideas: never-do lists, audience
  segments, separating strong patterns from one-offs.
- Weighted structured profiles (jbdamask `my-voice`): weight,
  variability, author confirmations, open questions.
- **Author Writing Sheet** (arXiv 2502.13028): claims plus excerpt
  evidence, derived by contrast with an average version, then condensed
  for generation. The only source with measured results (78% win rate
  on style). Basis for this design.
- voice-calibrator: metrics plus an automated validation gate.
- Brand voice guides (voice constant, tone varies) and stylometry
  (small mechanical habits identify writers better than adjectives).
