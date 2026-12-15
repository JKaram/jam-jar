# voice-profile

Turns about 20 of your real sent messages into a small skill that drafts chat messages and emails in your voice, then checks it with a blind test you take: you see one of your messages beside a draft written from the profile, and guess which is yours.

## Before you start

- **Node.js 22 or newer.** Check with `node --version`. The builder stops and tells you if it's missing.
- **About 20 messages you actually sent**, one `.md` file each, in one folder: roughly 10 chat (Slack, Teams and similar) and 5 email, recent, everyday ones as well as careful ones, including a few harder moments (saying no, bad news, apologies). Leave out quoted replies, forwarded text and auto-signatures. You need at least 6.

Each file starts with a short header. Missing fields are fine; Claude asks.

```markdown
---
channel: chat           # chat | email | other (Slack, Teams and similar all count as chat)
audience: peer          # manager | peer | report | external | group | other
context: "can you cover thursday?"   # optional: what it replied to
purpose: turning down a shift swap   # optional: Claude guesses it
---
can't thursday, dentist. could do friday morning if that helps
```

The skill's "What to collect" section (`skills/build-voice-profile/SKILL.md`) has the full list.

## Start

Install the plugin (`/plugin install voice-profile@jam-jar`), then ask Claude: "build my voice profile". That runs the `build-voice-profile` skill, which asks for your name, a profile name, whether to keep your messages, and the folder. It takes about 20–30 minutes, mostly finding messages.

When it's done, ask for a draft ("reply to Sam: can't make Thursday"). If a draft doesn't sound like you, say so and it adjusts.

## Your messages

- Every file the builder keeps has names and identifying details removed and stays on your computer.
- Like everything in a Claude Code chat, your messages are read by the model, and Claude Code keeps its own history of the session (under `~/.claude/projects/`). That history can hold your original wording, and nothing here deletes it.
- **Keep your messages (default):** the scrubbed messages stay in `~/.claude/voice-profiles/<name>/build/`, so you can rebuild later. Notes on drafts that didn't sound right go in `~/.claude/voice-profiles/<name>/feedback.md`.
- **Don't keep them:** the builder works in a temporary folder and deletes it, scrubbed messages included, when the profile is installed or the run stops. Before installing, you approve every line of your own writing left in the profile.
- The finished profile is installed as a skill at `~/.claude/skills/<name>/`.

Set `VP_HOME` to use another folder in place of `~/.claude`.

## For developers

Every mechanical step is a subcommand of one zero-dependency Node CLI:

```
node skills/build-voice-profile/scripts/vp.mjs <command> --flag value
```

Results print as JSON on stdout; the exit code is 1 when a result has `ok: false`.

Run the tests with `node --test 'skills/voice-profile/test/**/*.test.mjs'`.
