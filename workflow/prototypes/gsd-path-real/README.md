# GSD Path with real Claude coders on Windows

A closed experiment: `run.py` has GSD Path 1.7.1 build a scratch project of four tasks. The real
run failed, so the question whether real coders work through GSD Path on Windows stays open.

| Run (December 28, 2026, one each) | Result |
| --- | --- |
| Stand-in models | All four tasks landed in 76 s. A coder that was stopped and one that was paused both went on from their saved round. |
| Claude Code 2.1.358 | Ended after 32 s, about $0.10. Claude Code refused both coders' file writes; GSD Path reported them as blocked. Nothing landed, no review ran. |

The likely cause, not proven: the test was started inside a Remote Control session, whose child
sessions seem to be held to stricter permissions than `--permission-mode acceptEdits`. Start it from
a console of its own instead of removing the variables that say so.

`block.mts` should also log the permission mode, the refusals and the tokens that Claude Code reports.
