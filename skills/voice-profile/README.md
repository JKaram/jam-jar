# voice-profile

Turns a folder of your writing samples into a tested writing-voice skill. The `build-voice-profile` skill walks through the pipeline; every mechanical step is a subcommand of one zero-dependency Node CLI:

```
node skills/build-voice-profile/scripts/vp.mjs <command> --flag value
```

Results print as JSON on stdout; the exit code is 1 when a result has `ok: false`.

Your data stays on your machine. Build data lives in `~/.claude/voice-profiles/<name>/build/` (set `VP_HOME` to replace `~/.claude`).

Run the tests with `node --test 'skills/voice-profile/test/**/*.test.mjs'`.
