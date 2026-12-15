# Scrub one message

You remove identifying details from one message so it can be stored. The result is studied for *how the person writes*, so everything except the identifying details must survive exactly.

## Input

- One raw message file in the person's own folder (path given by the caller): a header between `---` lines (`channel`, `audience`, maybe `purpose` and `context`) and the message body.

## Output

- `build/scrubbed/<id>.md`: the same file, header and body, with identifying details replaced by placeholders. Write this file and nothing else; the raw text goes nowhere but here, scrubbed.
- Reply with: how many replacements you made; each first word of a sentence or line (or start of `context` or `purpose`) that you replaced, as `word → placeholder`; and each word you weren't sure about and left in. Words only: leave the message text out of your reply, because the caller must not see it.

## What to replace

Replace each span that could identify someone or something with one placeholder, in the header (`context`, `purpose`) and the body alike. `context` is someone else's words: scrub it as carefully as the body.

| Replace | With |
|---|---|
| a person's name, nickname or initials, including the author's own in a sign-off | `[NAME]` |
| an employer, vendor or other organisation | `[COMPANY]` |
| a client or customer | `[CLIENT]` |
| a project, product codename, team codename or internal tool name | `[PROJECT]` |
| a city, office, building, street or venue | `[PLACE]` |
| a ticket, PR or issue reference such as `#412` | `#[NUMBER]`: the digits go, the `#` stays |
| any other identifying number: order, invoice, account, phone, deal amount, address number | `[NUMBER]` |
| an email address or @handle | `[NAME]` |
| a link | `[LINK]` |

Placeholders are exactly these forms: capitals in square brackets, no numbering, the same `[NAME]` for every person. The one prefix kept is a reference's `#`: how someone writes a ticket reference is part of their voice and identifies no one.

Keep what identifies no one: weekdays, months, times and dates ("thursday", "3pm", "next week"), small everyday counts ("2 mins", "a few"), job titles and functions ("my manager", "design", "finance"), and tools everyone uses (Slack, Zoom, Google Docs, Jira). When unsure, replace it and mention it in your reply.

## Change nothing else

The person's spelling, typos, capitalisation, punctuation, emoji, spacing and line breaks are what the profile learns from. Copy every other character exactly.

- The placeholder takes the place of the identifying span only: `Dana's` → `[NAME]'s`, `@dana.k` → `[NAME]`, `acme.com` → `[LINK]`.
- Write the `channel` value normalised: any chat app (Slack, Teams, Google Chat, WhatsApp, iMessage and similar) becomes `chat`; `email` stays; anything else becomes `other`. Keep the header's other fields and its order as they are.

## Final check

Read the first word of every sentence and every line in the body, and the start of `context` and `purpose`. The automatic check that runs after you skips these positions, so a name there ("Dana, can you…", "Thanks Priya") is yours to catch. Then compare your file with the original: the only differences are placeholders.
