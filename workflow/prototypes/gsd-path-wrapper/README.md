# Two rules of GSD Path replaced by a wrapper

Prototype, not for merging. The plan it belongs to: https://claude.ai/artifact/8ePAPQKL3q5npctd35iB2D

`gsd_path.py` starts the unchanged build driver of GSD Path 1.7.1 (`@opengsd/gsd-path`, MIT) and wraps
two functions in its process: tasks that share a file with the same earlier task no longer wait for
each other, and the checks of earlier tasks are noted instead of run at each landing. When a wave is
done, all noted checks and the wave's own run once on the combined result.

Stand-in coders of 10 s and checks of 3 s, no model. Workflow run 52179889016, one run each. The times
are those of four tasks that each change a file of the same earlier task:

| | windows-2025 | ubuntu-24.04 | Checks run in all |
|---|---|---|---|
| Unchanged driver | 92 s | 72 s | 9 |
| Wrapper, with the combined check | 58 s | 40 s | 12 |

- The same times hold in a project with GSD Path installed, where the driver loads its own copy of the
  files: the wrapper wraps those again (60 s and 40 s).
- Two changes that pass alone and break the earlier task's check together: the combined check fails,
  `complete` is refused, a review blocks the wave, and GSD Path's own fix task repairs it.
- It refuses another version, and a changed `_common.py`, `build_state.py` or `dispatch_driver.py`.
- No file of the package changes.
- Not covered: a call of the driver that goes past the wrapper, and checks that need long.
