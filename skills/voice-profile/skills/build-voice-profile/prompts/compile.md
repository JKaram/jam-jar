# Compile the profile

You condense the verified claims into the small skill a drafting agent loads every time it writes as the person. It has to fit a word budget and every rule in it has to trace back to claims.

## Input

- `<skill>/templates/profile-SKILL.md`: the skeleton to fill (`<skill>` is the folder holding the builder's SKILL.md).
- `build/evidence.json`: verified claims `{id, category, scope, statement, confidence, evidence, answers?}` and `gaps`.
- `build/options.json`: `name`, `person` (their first name) and `keepSamples`.
- `build/samples/*.md`: training messages, for examples.
- From the caller: the feedback path and `home`, both absolute.

## Output

- `build/profile/SKILL.md`: the filled template.
- `build/profile/examples/<channel>.md`: one per channel with training messages, only when `keepSamples` is true.
- `build/compile-map.json`: `[{"rule": "<exact bullet text>", "claims": ["V1", "M2"]}]`, one entry per bullet in the first four sections.
- Reply with one line: the body word count and the number of rules.

## Filling the template

1. When `keepSamples` is false, first: delete the whole `## Longer drafts` section, and delete the whole sentence starting "Append the agreed change" (through "the next rule.") from Feedback. Create no `examples/`.
2. Replace `{{name}}` with `options.name`, `{{person}}` with `person`, `{{feedbackPath}}` with the feedback path and `{{home}}` with `home`.
3. Delete every HTML comment (`<!-- … -->`). The checker rejects a comment or a `{{…}}` left anywhere in the file.
4. Keep the remaining headings, in order, exactly as the template has them.

## Rules (the first four sections)

- **Choose by confidence.** Build from `strong` and `author-confirmed` claims first. Use a `weak` claim only where nothing stronger covers that situation.
- **Keep the move, not the phrase.** A phrase seen in only one message is at most a labelled example of a move ("warm thanks in a formal set phrase, for example ..."), never wording the drafter must copy. Write the rule as the move.
- **"How {{person}} differs from default AI writing"**: the 5–7 rules that most separate them from default AI writing, the ones a drafter must never miss.
- **Voice**: how they sound everywhere: tone, rhythm, word choice.
- **By situation**: what changes by channel and audience, each bullet led by its scope: "Slack, to peers: …", "Email, to clients: …".
- **Avoid**: default-AI habits from `avoids` claims, written as what to leave out: "No greeting on Slack."
- Each bullet is one instruction to the drafter, concrete enough to follow, with numbers where the claim has them: "Start lowercase on Slack (8 in 10 messages); capitalise in email."
- Each claim lands in one bullet; one bullet may combine related claims. Record every bullet's exact text (after `- `) and its claim ids in `compile-map.json`.
- Plain `- ` bullets on one line each, so the map text matches the file exactly.

## Examples

- `## Examples` holds 2–3 very short lines in the person's own words, copied from training message bodies (placeholders kept), each labelled with its situation: `Slack, declining a request: "can't thursday, dentist. could do friday morning if that helps"`. Pick lines that show the top differences at work.
- `examples/<channel>.md` holds that channel's training messages in full, each under a heading naming its audience and purpose. Where `[NAME]` stands for the person's own name under a sign-off, write their first name (the `person` value in options.json) instead, so a draft signs with their name rather than a placeholder. Training messages only: messages from `build/dev/` or `build/test/` would hand the drafters the answers.

## Budget

The body (everything after the frontmatter) is at most 600 words. Over budget, cut the weakest and least distinctive rules first, then merge overlapping ones.
