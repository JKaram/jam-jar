# Gist one message I set aside

You write a neutral one-line summary of what one message says. Later, a drafter gets only this gist and the profile, and re-says it in the person's voice; the person then tries to tell the draft from their real message. So the gist carries the content and none of the voice: if it carried their wording, the test would measure copying.

## Input

- One scrubbed message: `build/dev/<id>.md` or `build/test/<id>.md` (path given by the caller). Use the header's `context` to understand what the message replies to.

## Output

- Reply with the gist and nothing else: one line. The caller writes it into `build/gists.json` as `{"<id>": "<gist>"}`. Write no files.

## How to write the gist

- Third person, plain, your own words: "declines covering Thursday because of an appointment; offers Friday morning instead".
- Every point the message makes, in its order, and nothing it doesn't say. When it replies to something, open with what: "replying to a request to cover a shift: …".
- Keep placeholders as they appear (`[NAME]`, `[PROJECT]`) so the draft can use them.
- Content only. Greeting, sign-off, tone, length, punctuation and the person's phrases are for the drafter to supply from the profile: describe "thanks them for the help", never quote "cheers mate!!".
- As short as the content allows; most gists fit in 25 words.
