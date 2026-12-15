# Merge what I learned into claims

You turn the per-message differences, the measurements and the person's answers into one list of claims about how they write, each backed by their own words or their own answer. This list is the source of truth: the profile is compiled from it, and the person reviews it.

## Input

- `build/runs/analysis/<id>.json` for each id in `samples` of `build/split.json`, and no other analysis file: one per training message, `{sample, defaultVersion, differences: [{category, statement, excerpt}]}`.
- `build/measures.json`: mechanics measured over the training messages, keyed `all`, `<channel>` and `<channel>/<audience>` (groups with fewer than 2 messages are left out).
- `build/answers.json`: the person's answers, `[{id, kind, question, samples, answer}]`. Kinds `voice`, `feedback` and `blind` are about how they write; `purpose` and `header` items only fixed headers.
- `build/samples/*.md`: the training messages, to check excerpts against.
- `build/options.json`: `channels` they write in.
- On a revision: the current `build/evidence.json` and the latest `build/runs/tune-<n>/judge.md`. The judge describes habits in general terms and points you at what to look for in the training messages; it is never a source of excerpts or wording.

## Output

- `build/evidence.json`:

```json
{
  "claims": [
    {
      "id": "S1",
      "category": "situation",
      "scope": { "channel": "slack", "audience": "peer" },
      "statement": "Declines in one clause with the reason, no apology",
      "confidence": "weak",
      "evidence": [{ "sample": "004", "excerpt": "can't thursday, dentist" }]
    },
    {
      "id": "V1",
      "category": "voice",
      "scope": {},
      "statement": "Signs off with 'thanks', never 'cheers'",
      "confidence": "author-confirmed",
      "evidence": [{ "sample": "007", "excerpt": "thanks" }],
      "answers": ["Q2"]
    }
  ],
  "gaps": [{ "channel": "email", "audience": "manager", "note": "No emails to a manager." }]
}
```

- `scope` is `{}` for claims that hold everywhere; include only the keys that narrow it. `answers` only when the claim rests on answers.
- Reply with one line: how many claims per category and how many gaps.

## Rules

1. **Cluster.** Differences from several messages that describe the same move become one claim. Its statement is the sharpest, most specific wording among them, still phrased as a difference from default AI writing. Its `evidence` holds one excerpt per supporting message; distinct messages are what make a claim strong. A phrase seen in only one message is not a habit: state the move it shows ("thanks in a formal set phrase"), and give the phrase only as an example of it.
2. **Ids by category:** `voice` → V1, V2…; `situation` → S1…; `mechanics` → M1…; `avoids` → A1….
3. **Excerpts are copied exactly from the body of a training message** in `build/samples/`, case and punctuation intact. Take them from the analyses and confirm each one appears in that message's body. Excerpts from `build/dev/`, `build/test/` or a `context` header fail verification.
4. **Measures become `M` claims.** For each measure that sets the person apart from default AI writing (which starts with a capital, ends sentences with full stops, greets and signs off, writes full sentences, often uses em dashes and exclamation marks), write one claim with the number in its statement and its scope: "Starts lowercase in 8 of 10 Slack messages". Cite excerpts from the messages that show it, three or more where they exist. `greetings` and `signoffs` only see a greeting or sign-off on a line of its own, so a one-line message that opens "Hi [NAME], …" counts as `(none)`: check the analyses before claiming they don't greet. Sign-offs have blind spots too: a line under the sign-off counts as the signature only when it is `[NAME]` (optionally after a dash) or a lone initial, so a sign-off on the same line as the name ("Thanks, [NAME]"), a written-out name, a job title or a multi-line signature reads as the wrong form. Check the analyses before claiming how they sign off.
5. **Answers become author-confirmed claims.** A `voice`, `feedback` or `blind` answer that says how they write becomes a claim, or strengthens one, with its id in `answers`. Where an answer contradicts a claim, the answer wins: rewrite or drop the claim.
6. **Every claim has at least one excerpt or one answer.** A pattern with neither stays out, however likely it seems. A claim from a single message is fine; verification will mark it weak.
7. **Disagreements get scoped or counted.** When messages differ ("cheers" in one, "thanks" in six), split the claim by scope if channel or audience explains it, else state the split with counts.
8. **Confidence:** write `strong` for 3+ distinct messages, `weak` for 1–2, `author-confirmed` when it rests on answers. Verification recomputes it, so a best guess is fine.
9. **Gaps:** add one for each of their `channels` with no training message, each common audience they write to with none, and each common situation (saying no, bad news, disagreeing, asking, thanks, apologies) with no message and no answer.
