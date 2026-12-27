# GSD Path's build on Windows and Linux

Prototype, not for merging. It times the build driver of GSD Path 1.7.1 (`@opengsd/gsd-path`, MIT)
with stand-in coders. No model is called. The plan it belongs to:
https://claude.ai/artifact/8ePAPQKL3q5npctd35iB2D

Every coder works 10 s. Times from GitHub's runners, workflow run 52126771265, one run each:

| Case | windows-2025 | ubuntu-24.04 | Checks run |
|---|---|---|---|
| 8 tasks without shared files | 61 s | 37 s | 8 |
| 1 task, then 4 that share a file of it | 21 + 91 s | 16 + 73 s | 9 |
| The same with two rules patched | 20 + 35 s | 16 + 25 s | 5 |
| One coder killed, then recovered | landed on the next try | landed on the next try | |

- The patch lets tasks that share a file of the same earlier task run side by side, and no longer
  repeats earlier checks at each landing. One run of all checks at the wave's end has to replace
  them; that run is not part of this prototype.
- A killed coder stays blocked until its folder is retired by two helper commands. The harness
  has to do that itself.
- Not shown: real coders, real checks, our own review rounds on Windows.
