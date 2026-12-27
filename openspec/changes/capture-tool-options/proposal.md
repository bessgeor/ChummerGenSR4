# Tell the capture tool which app it runs

Origin: explicit

## Why

The capture tool held the app's executable, its hash, the files it reads and its registry key as constants, so it could
capture no other app. The workflow already takes such values from `workflow/adapter.json`.

## What Changes

- The capture runner takes these values as options and has no defaults for them. The workflow and `npm run parity` give
  them from the adapter.
- The adapter holds three more values: the original's hash, the files and folders beside it that an app reads, and the
  registry key of the app's options.
- `ChummerSession` and `ChummerUiDriver` are called `AppSession` and `AppUiDriver`.
- The test that keeps the app's names out of the workflow's code also reads `parity/src/`.

## Impact

- What a run stages, hashes, keys and captures stays the same. The runner's assemblies change, so the next run retakes
  every case once.
- Starting `Parity.Capture` by hand without the new options is a setup error.
