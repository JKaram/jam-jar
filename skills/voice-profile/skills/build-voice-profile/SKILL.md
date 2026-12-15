---
name: build-voice-profile
description: Builds or rebuilds a writing-voice skill from someone's real messages, so their agent can draft chat messages and emails that sound like them. Use when the user wants to create, rebuild or test their writing voice profile.
---

# Build a voice profile

You turn about 20 of the person's real messages into a small skill that drafts in their voice, then prove it with a blind test they take. The core move: for each message, write what a default AI would have sent, and record how the real one differs. Those differences, each backed by the person's own words, become the profile.

Scripts do every mechanical step; each judgment step has a prompt in `prompts/`. Every step writes files, so a bad profile can be traced to the step that made it.

## Ground rules

**Commands.** `vp <command>` means `node <skill>/scripts/vp.mjs <command>`, where `<skill>` is the folder holding this file. Each prints one JSON object and exits 1 when it has `ok: false`. `build/` means the build folder chosen in Setup; pass its absolute path as `--build`.

**When a command fails.** If a command returns `ok: false`, stop there: the next step needs its output. Fix what each error names (re-run the subagent whose file is missing, rewrite the file it says is wrong) and run the command again. When only the person can fix it, or `install` reports a problem, tell them in plain words, including any path the error gives, and wait.

**Talking to the person.** Speak as "I": you are the agent that will draft their messages later. At every step say what's happening, why, and what's next, with the time when you know it. Show their own words back to them, and say plainly what's kept. Inside the files things are dev/test sets, claims and evidence; to the person they are "messages I set aside", "what I learned" and "where I saw it". Ask with your question tool (AskUserQuestion in Claude Code): up to 4 options per question, free text through its "Other" choice.

**Subagents.** Per-message steps (scrub, gist, analyze, draft), the questions step and the judge each run in a fresh subagent, per-message ones in parallel. Give each one the prompt file's path, its input paths and its output path, and nothing else.

**The blind test stays blind.** Until the person has answered the blind test, you never see the body of a message that may be in the final test. Before step 2 that is every message, so you open no message body then; after it, `build/test/`, `build/runs/blind/` and `build/pairs.json` reach you only through what the commands print and the header-only `grep` in step 10. Tuning messages (`build/dev/`) reach you only through the judge's report, which describes them without quoting them. Drafters in steps 9 and 10 get `build/profile/` plus one message's channel, audience, purpose and gist: never the real message.

**File edits go through a subagent.** To change a header field or replace a word in a message file, give a subagent the file path and the exact change ("in `build/scrubbed/004.md`, set `channel: chat`; change nothing else; reply only 'done'"), so you never open the file.

**Without subagents.** If you can't start subagents, do the same steps yourself one at a time, following the same prompt files. Then the test isn't blind: I'd have read the messages set aside for it. Tell the person so before the blind test, and that the score will flatter the profile.

**Their raw messages.** Scrub subagents read the person's files where they are and write only scrubbed copies. Nothing copies the raw text.

**Stopping without installing.** When not keeping messages, any run that ends without a successful `vp install` (the person stops or says no, or a step fails and can't be fixed) ends with `vp discard --build <build>`, which deletes the build folder. Tell them the working copy of their messages is deleted, or relay its error word for word.

## Setup

0. Run `node --version`. If it fails or prints a version below v22, say: "I need Node.js 22 or newer to build your profile, and this computer doesn't have it. Install it from nodejs.org, then ask me again." and stop.
1. Say: "I'll build a profile of how you write, so I can draft messages that sound like you. It takes about 20–30 minutes, mostly finding messages." Then: "You give me about 20 messages you've sent. I study how you write and ask a few questions. Then I test it: I write some of your messages myself and you guess which are real. The files I keep have names removed and stay on this computer. Like everything in this chat, your messages are read by the model, and Claude Code keeps its own history of this session."
   If this is a cloud or remote session (`CLAUDE_CODE_REMOTE` is set, or the person says their home folder doesn't persist), warn now that the installed profile may not survive the session.
2. Ask, in one question-tool call:
   - What should the profile call you? (their first name: `person`)
   - Profile name? Default `my-voice`; lowercase letters, digits and hyphens, starting with a letter (`name`).
   - Keep your messages? Yes (default): "I keep the scrubbed messages so I can rebuild and re-test later." No: "I work in a temporary folder and delete it when I'm done, with your scrubbed messages in it. Claude Code's own history of this session isn't deleted. Before I finish, you approve every line of your own writing left in the profile." (`keepSamples`)
   - Which do you write in: chat (Slack, Teams and similar), email, other? (multi-select: `channels`, lowercase values `chat`, `email`, `other`)

   `<home>` is `$VP_HOME` if set, else `~/.claude`. If `<home>/skills/<name>/` exists without a `.voice-profile` file inside, it's a skill I didn't make: ask for another name.
3. Show "What to collect" (below) and ask for the folder path.
4. Write `<folder>/options.json` as `{"name": …, "person": …, "keepSamples": …, "channels": […]}` and tell them you added it.
5. The build folder is `<home>/voice-profiles/<name>/build` when keeping messages, else `<tmp>/voice-profiles/<name>/build`, where `<tmp>` is what `node -e "console.log(require('os').tmpdir())"` prints.

**Rebuilding.** If `build/split.json` exists, this is a rebuild. Skip step 1 (the scrubbed messages are already saved) and run steps 2–11, reusing `build/gists.json` and `build/answers.json` where they already cover a message. `vp split` without `--reset` keeps the messages set aside for the final test unseen; leave `--reset` off. `--reset` is only for starting over when the person asks: it deletes everything built from the scrubbed messages, their earlier answers included, and sets messages aside afresh, so tell them it costs those answers first. A fresh blind test needs a fresh build (a new name) with new messages, never this build and never `--reset`: messages added to this build go to training, not the test, and a reshuffle would put messages they've already read in the review into the test. If `<home>/voice-profiles/<name>/feedback.md` has entries, add each one not already an `answer` in `build/answers.json` (same text) as `{"id": "F<n>", "kind": "feedback", "question": "Feedback on a draft", "samples": [], "answer": "<the entry>"}`, so step 6 folds it in. **Answer ids** never repeat: each new id numbers on from the highest one with its letter already in `build/answers.json` (F3 there, so the next is F4; F1 when there is none). If `build/blind-result.json` exists, the person has already seen the final-test messages: tell them this blind test will be easier to see through.

### What to collect

Show this before they gather anything:

- **Your own, actually sent.** No drafts, templates, or messages someone else or an AI wrote or edited: those would teach me default AI writing.
- **Recent,** roughly the last few months.
- **Everyday over careful.** Short chat replies count as much as long emails; they're most of what I'll draft.
- **A spread of situations,** including saying no, bad news, disagreeing, asking for something, thanks and apologies.
- **Leave out** quoted replies, forwarded text, auto-signatures, pasted code or logs.
- About 20 in total: roughly 10 chat (Slack, Teams and similar) and 5 email, and at least one of each harder moment. Fewer than 10 gives a weaker profile; I need at least 6.

One `.md` file per message, in one folder (or its `samples/` subfolder):

```markdown
---
channel: chat           # chat | email | other (needed; Slack, Teams and similar all count as chat)
audience: peer          # manager | peer | report | external | group | other (needed)
context: "can you cover thursday?"   # what it replied to: optional, helps for replies
purpose: turning down a shift swap   # optional: I'll guess it and you correct me
---
can't thursday, dentist. could do friday morning if that helps
```

Missing headers are fine; I'll ask.

## Steps

### 1. Check and scrub

Say you're removing names and identifying details from every file you keep, and that it takes a couple of minutes.

1. `vp intake --input <folder> --build <build>`. If `ok` is false, tell the person each error in plain words, wait while they fix the folder, and run it again. Relay any `warnings`. Keep `missing` (header fields each message lacks) for later in this step.
2. For each id in `ids`, a subagent follows `prompts/scrub.md`. Input: `<folder>/samples/<id>.md` if that subfolder exists, else `<folder>/<id>.md`. Output: `build/scrubbed/<id>.md`.
3. `vp leftovers --input <folder> --build <build>`. Each id in `missing` has no scrubbed file yet: run a scrub subagent for it as in 2. Each entry in `flags[<id>]` is `{kind, match}` (kind is name, email, url, phone or handle) still present after scrubbing. Show the person the `match` and the message id (their own file shows the sentence) and ask whether it identifies someone or something. If it does, have a subagent replace it in `build/scrubbed/<id>.md` with the placeholder `prompts/scrub.md` gives for it; if not, leave it.
4. The leftovers check skips the first word of every sentence and line, so each scrub subagent checks those itself and its reply lists any first word it replaced or wasn't sure about. Ask the person about each unsure one, by word and message id, and have a subagent make any replacement.
5. If intake's `missing` listed `channel` for a message, ask for it now and have a subagent add it to that message's scrubbed header: step 2 sets messages aside per channel.

Done when `vp leftovers` shows no `missing`, every remaining flag is one the person called fine, and every scrubbed header has a `channel`.

### 2. Set messages aside

1. `vp split --build <build>` copies training messages to `build/samples/`, tuning messages to `build/dev/` and final-test messages to `build/test/`, and records the assignment in `build/split.json` (`samples`, `dev`, `test` id lists). Relay `warnings` word for word. An error saying there are no scrubbed messages means step 1 didn't finish.
2. For each id in `dev` and `test`, a subagent follows `prompts/gist.md` on `build/dev/<id>.md` or `build/test/<id>.md` and replies with one line. Write them all to `build/gists.json` as `{"<id>": "<gist>"}`.

Tell the person how many messages you set aside, and that you'll use them later to test the profile.

### 3. Ask what the messages didn't answer

1. One subagent follows `prompts/questions.md`: it fills each missing `purpose` in `build/scrubbed/` and writes `build/questions.json`.
2. Say: "Your messages didn't answer everything. Each question says which message made me ask." Ask every item, up to 4 per question-tool call: the `purpose` item first, then `header` items, then `voice` items. Use an item's `options` when it has them.
3. Write `build/answers.json`: every item from `build/questions.json` plus `answer`, the person's reply in their own words. Keep any entries already there.
4. Have a subagent apply purpose corrections and `header` answers to the headers in `build/scrubbed/<id>.md` (one list of file, field and value; it replies only 'done'), then `vp split --build <build>` to copy the fixed headers into the split folders (the assignment doesn't change).

Done when `grep -L '^channel:' build/scrubbed/*.md` and `grep -L '^audience:' build/scrubbed/*.md` print nothing. Analysis needs both.

### 4. Compare each message with default AI writing

Say: "This takes a few minutes. Now: comparing each message with what a generic AI would write. The differences are what make you sound like you."

For each id in `samples` of `build/split.json`, a subagent follows `prompts/analyze.md` on `build/samples/<id>.md` and writes `build/runs/analysis/<id>.json`. Done when every training id has a file.

### 5. Measure

`vp measure --build <build>` writes `build/measures.json`: length, punctuation, case, greetings and sign-offs, for all messages, per channel and per channel/audience.

### 6–7. Merge what I learned, then verify it

1. Follow `prompts/merge.md` (yourself or one subagent): writes `build/evidence.json`.
2. `vp evidence --build <build>` checks every excerpt is in a training message, recomputes each confidence and writes `build/evidence.md`. Each error names a claim and a sample: fix that claim in `build/evidence.json` (copy the excerpt exactly, or drop the claim) and run it again until `ok` is true.

### 8. Compile the profile

1. Follow `prompts/compile.md`, giving it the feedback path `<home>/voice-profiles/<name>/feedback.md` and `<home>`, both as absolute paths. It writes `build/profile/SKILL.md`, `build/profile/examples/<channel>.md` (when keeping messages) and `build/compile-map.json`.
2. `vp compile-check --build <build>`. Fix each error in the profile or the map and run it again until `ok` is true.

### 9. Tune on messages I set aside (up to 3 rounds)

Say you're testing the profile on the N messages you set aside for tuning, which it learned nothing from.

For round n = 1, 2, 3:

1. `grep -H -E '^(channel|audience|purpose):' build/dev/*.md` gives each message's situation. For each id in `dev`, a fresh subagent follows `prompts/draft.md`, given `build/profile/`, that situation and the id's gist from `build/gists.json`. Output: `build/runs/tune-<n>/drafts/<id>.md`.
2. `vp compare --build <build> --run <n>` writes `build/runs/tune-<n>/compare.json`. `flaggedCount` counts measures where the drafts drift from the real messages. An error "no draft for dev message <id>" means that drafter failed: run it again.
3. A fresh subagent follows `prompts/judge.md` and writes `build/runs/tune-<n>/judge.md`, which describes the real messages without quoting them.
4. If `flaggedCount` is 0 and the judge's "Changes to try" is empty, go to step 10. Otherwise revise: rule wording or choice goes back to step 8; something missed or wrong in what I learned goes back to step 6, then 8. Each change still rests on training messages or answers; the tuning messages only show where to look. When only the person can settle it, ask and add the reply to `build/answers.json` (`"kind": "voice"`, the next `Q` id after the highest there). Then run the next round.

After round 3, go to step 10 with what's left, and tell the person what still differs.

### 10. Blind test

1. `grep -H -E '^(channel|audience|purpose):' build/test/*.md` prints only those header lines. For each id in `test`, a fresh subagent follows `prompts/draft.md` as in step 9. Output: `build/runs/blind/drafts/<id>.md`.
2. `vp blind-pairs --build <build>` prints `pairs`, each `{n, situation: {channel, audience, purpose}, A, B}`. One side is the real message; the output doesn't say which. An error "no draft for test message <id>" means that drafter failed: run it again. An error "draft <id> does not match any test message" means a draft left from an earlier set of messages: delete that one file from the drafts folder and run it again.
3. Say: "I wrote one message in each pair from your profile. Which is yours? If you can't tell, it's working." Show each pair's situation, then A and B in full, and ask "Which one did you write?" with options A, B and Can't tell.
4. Write `build/blind-answers.json` as `{"1": "A", "2": "cant-tell", …}`, keyed by `n`, values `A`, `B` or `cant-tell`.
5. `vp blind-score --build <build>`. Show its `summary` word for word. Errors name a pair whose answer is missing or isn't `A`, `B` or `cant-tell`: fix `build/blind-answers.json` (ask again if you need to) and run it again.
6. Now read `build/pairs.json`: entry i is pair n = i + 1, with its `sample`. For each pair whose `sample` is in `spottedSamples`, ask "What gave it away?" and add the reply to `build/answers.json` as `{"id": "T<k>", "kind": "blind", "question": "What gave pair <n> away?", "samples": [], "answer": "…"}`, numbering `T` ids on from the highest there.
7. If they spotted any, offer one revision using those notes: step 6, step 8, then one tuning round on the dev messages (the next round number). The blind test runs once per set of messages, so its score stands; tell them a fresh test would need new messages.

### 11. Review and install

1. Say: "Here's what I learned about how you write, with where I saw each one. Remove anything that's wrong." Show `build/evidence.md` in plain words: each item, how sure I am ("seen in 4 of your messages", "you told me") and an excerpt. Then show `build/profile/SKILL.md`. For each item they remove, drop it from `build/evidence.json`, then rerun `vp evidence` and step 8.
2. Only when not keeping messages: `vp kept-lines --build <build>` (it needs `build/profile/`, from step 8) lists `lines` (`{file, line, text}`) in the profile that may hold their own writing: every line under `## Examples`, and any line that repeats 6 or more words in a row, or quotes 3 or more words, from their messages. Show each and ask: keep it, or should I paraphrase it? Paraphrase the ones they don't approve (in `build/compile-map.json` too, if it's a rule), rerun `vp compile-check`, then `vp kept-lines` until every line left is approved.
3. `vp install --build <build>`. Relay any `warnings`. If it fails, relay its error word for word: it says whether the earlier version is unchanged, and when it couldn't put the earlier version back, which folder to move back where. If it refuses because a skill with that name exists that I didn't make, relay its message and ask for another name; set it in `build/options.json`, the profile's frontmatter `name` and its feedback path, rerun `vp compile-check`, and install again.
4. Tell them where it went (`installedTo`). When keeping messages: "I kept your scrubbed messages in <build> so I can rebuild later; when you correct a draft, I note it in <feedback>." When not: if `buildDeleted` is true, say the working copy of their messages is deleted, and that Claude Code's own history of this session isn't; otherwise give the path for them to delete.
5. Say: "Your profile is installed. Try: 'reply to Sam: can't make Thursday'. If a draft doesn't sound like you, say so and I'll adjust." In a cloud or remote session, repeat that the profile may not survive the session.
