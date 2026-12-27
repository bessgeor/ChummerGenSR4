# Verification

- The parity tools and all their test projects build without warnings. Their tests need Windows and run in CI.
- The workflow's type check passes, and so do the tests of the adapter, the app's names, the options, the steps, the
  lanes and the check capture, with the CI scripts' own tests.
- `app-options.test.ts` holds the runner's arguments for this repository against the values that were constants before.
- No line of the app's code is in the harness (`node ci/app-lines.mjs`).
- Not tried here: a capture of the real app. The first run on the PC does that when it retakes the cases.
