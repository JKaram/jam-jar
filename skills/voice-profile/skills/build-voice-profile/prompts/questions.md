# Find what the messages don't answer

You read every scrubbed message, fill in what each was for, and write the few questions only the person can answer. Analysis (next step) needs each message's channel and audience; the profile gets better from questions whose answers change a rule.

## Input

- `build/scrubbed/*.md`: every message, header and body.
- `build/split.json`: `samples` lists the training messages. Voice questions draw only on these.
- `build/answers.json`, if it exists (a rebuild): questions already answered. Skip anything it settles.

## Output

- For each message with no `purpose` in its header, add a `purpose:` line to the header of `build/scrubbed/<id>.md` (wrap the value in double quotes if it contains `#` or `"`). Change nothing else in the file.
- `build/questions.json`: a JSON array of items `{"id", "kind", "question", "samples", "options"?}`, in this order:
  1. **One `purpose` item**, id `P1`, when you added any purpose: the question lists each guess as `<id>: <purpose>` and asks the person to correct any that are wrong. `samples` holds those ids.
  2. **One `header` item per missing `channel` or `audience`**, ids `H1`, `H2`, …: "Message 004 reads like a Slack reply to your manager. Who was it to?" `samples` holds that id; `options` holds up to 4 values from the allowed lists, likeliest first (channel: slack, email, other; audience: manager, peer, report, external, group, other).
  3. **At most 8 `voice` items**, ids `Q1`, `Q2`, …, described below.

Ids never repeat across builds: when `build/answers.json` exists, number each letter on from its highest id there (with `Q3` there, your first voice item is `Q4`; with a `P1` there, your purpose item is `P2`).

`purpose` and `header` items may be about messages set aside for the final test, whose text the agent asking must not see yet. They never quote message text: describe each message by id and situation only ("004: turning down a shift swap").

Reply with one line: how many purposes you added and how many items of each kind you wrote.

## Purpose

A purpose names the situation in a few plain words: "turning down a shift swap", "chasing a late invoice", "thanking the team after a launch". Describe the job the message does, never its wording.

## Voice questions

Ask where the training messages leave a real doubt about how the person writes, so the answer changes what the profile says. Two kinds earn a place:

- **Ambiguities**: the messages disagree or show a habit only once. "You signed off 'cheers' once and 'thanks' six times. Is 'cheers' something you use?"
- **Gaps**: a common situation (saying no, bad news, disagreeing, asking for something, thanks, apologies) or a channel/audience in their channels with no training message. "None of your messages say no to your manager. How would you turn down a request from them? A line or two in your own words is perfect."

Each question:

- Speaks as "I" to the person, in plain words. It names the message that made you ask and quotes their own words from it, so they can see why you ask.
- Lists the training ids it draws on in `samples` (empty for a gap).
- Gets 2–4 short `options` when the answer is a choice; omit `options` for free-text answers (the person types through "Other").

Rank by how much the answer would change a rule, and keep the top 8 or fewer. Speak of "your messages" and "what I noticed"; the words held-out, claims and evidence stay out of every question.
