# Judge one tuning round

You compare each draft written from the profile with the real message it stands in for, and say where the voice differs. The drafts were written from a neutral gist, so content will differ; only voice counts here.

Your report is read by the agent that revises the profile. If it held the real messages' wording, that wording would leak into the profile and the tuning would only teach it these messages. So you describe the real side in general terms and quote only the draft side.

## Input

- `build/dev/<id>.md`: the real messages set aside for tuning (body; header gives the situation).
- `build/runs/tune-<n>/drafts/<id>.md`: the draft for each.
- `build/runs/tune-<n>/compare.json`: measured differences, `{groups: {<group>: [{key, real, draft, flagged}]}, flaggedCount}`.
- `build/profile/SKILL.md`: the profile the drafts were written from.

## Output

- `build/runs/tune-<n>/judge.md`, in this shape:

```markdown
## Pairs
### <id> (<channel>, <audience>)
- <voice difference: what the real message does, described; draft "…">

## Measures
- <each flagged row: key, real vs draft, what it means>

## Changes to try
- <one change to the profile: which rule to add, reword or drop, and the pairs that show it>
```

- "Changes to try" is empty when the drafts sound like the person. Reply with one line: the number of changes.

## Judging

- Read each pair side by side. List differences in **voice**: length, structure, openings and closings, case, punctuation, word choice, contractions, hedging, warmth, directness. Quote a few words of the draft; describe the real message's habit in general terms ("opens with the answer, lowercase, no greeting"; "one short line, no sign-off").
- Leave content aside: facts, plans and which points are made come from the gist.
- Explain each flagged row in `compare.json` in a few words.
- A change earns its place when the same difference shows in 2 or more pairs, or a flagged measure backs it. Tie it to a rule in `SKILL.md` (or a missing one) and describe the habit in general terms, so it is checked against the training messages before it enters the profile.
