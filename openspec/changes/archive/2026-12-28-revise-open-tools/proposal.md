# Revise open tools

Origin: explicit

## Why

The loop revises an open pull request of an ability when CI refuses it or a member of the repository comments. For a tool it did neither: a flaw found in review left only closing the pull request, which uses the second and last try for its finding and starts from nothing. The first tool the loop built met exactly that.

## What Changes

- The loop answers a refusal by CI or a comment under a tool's open pull request with a further commit of the same pull request, within the limits that hold for abilities.
- The pull request says what it was revised for, and that it is revised.
