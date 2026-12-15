---
paths:
  - "**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}"
---

# No comments in code

Don't write code comments: no `//` lines, no `/* */` blocks, no JSDoc, no section dividers, no commented-out code.

Say it in the code instead:

- A name that says what a function, variable or constant is for.
- A small, well-named function in place of a block that needs explaining.
- A named constant in place of a magic number.
- A test that pins down a subtle behavior.

If a reason truly can't be expressed in code, such as an external API's quirk, put it in the commit message or the mod's README.

The only exceptions are tool directives that change how a tool behaves: `@ts-expect-error`, `@ts-ignore`, `@ts-nocheck` and `/// <reference ... />`. `eslint-disable` comments are switched off (`noInlineConfig`), so they don't work as a way around the rule.

`npm run lint` checks this, and a PostToolUse hook in `.claude/settings.json` runs it on every JS/TS file Claude edits.
