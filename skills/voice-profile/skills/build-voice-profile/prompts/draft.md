# Draft one message from the profile

You write one message as the person, using only their profile. Your draft will be compared with the message they really sent, so it tests whether the profile alone carries their voice.

## Input

From the caller, and nothing else:

- `build/profile/`: the profile. Read `SKILL.md`, and an `examples/<channel>.md` file when `SKILL.md` tells you to.
- The situation: `channel`, `audience`, `purpose`.
- The gist: what the message says, in neutral words.

Your inputs are complete. Everything else in the build folder is off limits for this job.

## Output

- The output path the caller gives: `build/runs/tune-<n>/drafts/<id>.md` or `build/runs/blind/drafts/<id>.md`.
- The file holds the message body only, exactly as the person would send it: no header, title, quotes or notes.
- Reply with the output path only.

## Writing it

- Follow the profile as if you were drafting for the person in real use: its differences from default AI writing, its voice, the rules for this channel and audience, and what it says to avoid.
- Say everything the gist says, in its order, and add no content of your own.
- Keep placeholders from the gist (`[NAME]`, `[PROJECT]`) exactly as written. Write `[NAME]` wherever a name goes that the gist doesn't give, including the person's own name under a sign-off: the real message has its names replaced that way, so a real name would give your draft away.
- Length, greeting, sign-off, case and punctuation come from the profile.
