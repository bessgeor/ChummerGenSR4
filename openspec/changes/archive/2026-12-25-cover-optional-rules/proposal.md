# Cover the controls behind optional rules

## Why

The discovery calls 39 of the actions that no case makes yet infeasible. Nearly all of them belong to controls that a rule of the settings shows and the default settings turn off, that only an A.I. has, or that are on the initiation page of a character being built. No fixture has any of these, so the coverage goal is out of reach without almost every other action.

## What Changes

- A folder `parity/fixtures/settings/` holds settings files that fixtures name. Each run stages them for both apps. Its first file, `optional-rules.xml`, turns on eight rules.
- Seven new fixtures name that file, all created from nothing in the released app: a mage and a technomancer built with Karma, an A.I., and career characters of each kind and of a rigger.
- The discovery's contexts also say each fixture's metatype, whether its form shows the initiation or submersion page, and which rules its settings turn on.

## Capabilities

### New Capabilities

### Modified Capabilities

- `visual-parity-capture`: runs stage the settings files of the fixtures.
- `interaction-discovery`: the facts of a fixture hold its metatype, initiation and rules.

## Impact

- `RunStager.cs`, `character-facts.ts`, `discovery-context.ts`, `parity/cases/characters.json`, `AGENTS.md`.
- The staged app changes, so the original side of every case is captured once more.
