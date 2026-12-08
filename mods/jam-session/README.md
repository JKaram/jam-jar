# jam-session

A Claude Code mod that catches long, rambling prompts (the kind you get from dictating with `/voice`) and offers to arrange them before they're sent.

When you press Enter on a prompt over 60 words, it asks: *"That's a 142-word riff. Arrange it into a prompt?"* If you say yes, a small model (Haiku by default) finds contradictions, filler and gaps, asks you at most two quick questions, and rewrites it as a clear prompt for the agent, shaped to fit: a few plain sentences for a simple ask, bullets or short sections only when there are several parts. The result lands in your prompt box to review. Press Enter to send it, or **Undo** to get your own words back.

## Commands

- `/jamsession`: turn it on or off (it starts off, and remembers)
- `/jamsession words 80`: only catch prompts over 80 words
- `/jamsession model sonnet`: arrange with Sonnet instead of Haiku

Each arrangement makes two small model calls, which show up in `/cost`. If a call fails or takes over 20 seconds, your original prompt goes back in the box untouched.
