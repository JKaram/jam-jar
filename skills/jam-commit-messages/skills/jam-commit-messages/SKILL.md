---
name: jam-commit-messages
description: Use when writing or rewriting a git commit message. Produces a short, conventional-commit style message.
---

# Commit messages, the jam-jar way

1. Read the staged diff (`git diff --cached`).
2. Pick a type: `feat`, `fix`, `docs`, `refactor`, `test` or `chore`.
3. Write a subject line under 60 characters, in the imperative mood: `feat: add jam counter`.
4. If the change needs it, add a blank line and a short body that says **why**, not what.
