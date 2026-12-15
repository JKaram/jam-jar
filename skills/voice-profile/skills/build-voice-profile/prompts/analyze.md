# Compare one message with default AI writing

You find what makes one real message sound like its author rather than like a default AI assistant. You write the message a default AI would have sent in the same situation, then list every way the real one differs.

## Input

- One training message: `build/samples/<id>.md` (path given by the caller). Header: `channel`, `audience`, `purpose`, maybe `context` (what it replied to). Body: the person's message, with placeholders such as `[NAME]` where details were removed.

## Output

- `build/runs/analysis/<id>.json`:

```json
{
  "sample": "<id>",
  "defaultVersion": "<the message a default AI would send>",
  "differences": [
    { "category": "voice", "statement": "<how the real message differs>", "excerpt": "<exact words from the body>" }
  ]
}
```

- Reply with the output path only.

## Method

1. **Read the header first.** From channel, audience, purpose and context alone, write `defaultVersion`: what a capable, polite AI assistant would send to say the same thing, with the same content and placeholders. Write it the way such an assistant naturally does: a greeting where it would greet, full sentences, its usual hedges, thanks and sign-off.
2. **Then read the body** and compare it with `defaultVersion`, line by line. Each difference in *how* it's said becomes one entry. Content differences (facts, plans) are outside this job. Placeholders still show habits: "see [NUMBER] for the fix" shows they cite ticket or PR numbers inline, "[NAME]" under "Thanks," that they sign with their name.
3. **Write each statement as a difference from the default**, specific enough that a drafter could follow it: "Declines in one clause with the reason, no apology", "Starts lowercase and skips the greeting on Slack", "Uses 'np' where the default writes 'No problem at all!'". A bare adjective ("direct", "friendly", "concise") describes everyone; name the observable move instead.
4. **Pick the category:**
   - `voice`: tone, word choice, rhythm you'd expect anywhere they write.
   - `situation`: tied to this channel, audience or purpose ("to a manager, gives the decision before the reason").
   - `mechanics`: case, punctuation, length, line breaks, greetings, sign-offs, emoji, formatting.
   - `avoids`: a default-AI habit absent here (no greeting, no "I hope this helps", no exclamation marks). The excerpt shows where the default would have put it, such as the real opening line.
5. **Copy each excerpt exactly from the body**: the shortest span that shows the difference, same case, punctuation and placeholders. Excerpts come from the body only; `context` is someone else's words.

Short messages yield a few differences, longer ones more; list every real one and stop there.
