# jam-session

A Claude Code mod that catches long, rambling prompts (the kind you get from dictating with `/voice`) and offers to arrange them before they're sent.

When you press Enter on a prompt over 60 words, it asks: *"That's a 142-word riff. Arrange it into a prompt?"* If you say yes, a small model (Haiku by default) finds contradictions, filler and gaps, asks you at most two quick questions (each with a **The agent will know** option, for things your coding agent can work out from the codebase or the conversation), and rewrites it as a clear prompt for the agent: always a goal line first, then only the sections your riff has something real for (**Context**, **Requirements**, **Done when**). A quick fix stays one sentence; a big ask gets the full brief. The result lands in your prompt box to review. Press Enter to send it, or **Undo** to get your own words back.

While it's on, the line above the prompt box shows a live word count as you type, and the count lights up once you're past the limit.

## Commands

- `/jamsession`: turn it on or off (it starts off, and remembers)
- `/jamsession auto` (or **↻ Always arrange** on the pop-up): skip the "Arrange it?" pop-up and arrange every long riff (questions still come)
- `/jamsession words 80`: only catch prompts over 80 words
- `/jamsession model sonnet`: arrange with Sonnet instead of Haiku

Each arrangement makes two small model calls, which show up in `/cost`. If a call fails or takes over 20 seconds, your original prompt goes back in the box untouched.
