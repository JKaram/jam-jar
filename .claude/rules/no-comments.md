---
paths:
  - "**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}"
---

# No comments in code

Don't write code comments: no `//`, no `/* */`, no JSDoc, no section dividers, no commented-out code.

Say it in the code instead:

- A name that says what a function, variable or constant is for.
- A small, well-named function in place of a block that needs explaining.
- A named constant in place of a magic number.
- A test that pins down a subtle behavior.

A reason the code can't express, such as an external API's quirk, goes in the commit message or the mod's README.

Allowed: tool directives `@ts-expect-error`, `@ts-ignore`, `@ts-nocheck` and `/// <reference ... />`. `eslint-disable` is switched off.
