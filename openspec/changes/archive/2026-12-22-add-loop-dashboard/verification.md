# Verification

## 6.2 The dashboard on the merged loop driver

### Commands

| Command | Result |
| --- | --- |
| `npm run workflow:typecheck` | Passed (exit 0), the client's type check included. |
| The files of `npm run workflow:test` | Passed: 890 tests, 890 passed, 0 failed, 0 skipped (exit 0). |
| `npm run openspec:validate` | Passed strict validation: 19 passed, 0 failed. |
| `npm run contracts:check` | Passed: generated contracts up to date (14 files). |

### Workflow tests

`workflow/tests/dashboard.test.ts` runs the loop driver itself (`runLoop`, its monitor, the loop graph and the workflow graph) with stand-in captures, triage and conclusion. The dashboard, started before the loop had any file, showed the running capture with its case and lane, `pausing` after its own pause, `paused` once the thread waited, and `converged` with the capture stage's durations after its own resume.

A second test runs a stage of two repairs through a pause, an unpause and a second pause: the repair that had stopped at the pause is shown as running again and the finished one is gone. A third resumes a thread whose repair failed and finds that repair running in its stage. `workflow/tests/write-document.test.ts` replaces a document 300 times while another process reads it about every millisecond; with a single try per rename that test failed in each of 3 runs, and with the retry it passed in each of 25.

### In a browser

- Over copies of recorded workflow and tuning checkpoints, eval records and thread documents, without a loop: no problem was listed; the page showed 3 threads, 11 discrepancies, 22 hypotheses, durations from the eval records, and the 8 tasks of an interrupted thread as pending.
- Over a loop the loop driver ran with stand-in captures on two lanes: both captures were listed with their cases and lanes; Pause loop showed `pausing`, then `paused`; Resume loop let the loop converge. Pause lane on an agent lane wrote the lane's flag to the control file and to the lane's folder, and the next case was captured on the other lane. A lane the profile does not declare was refused, and the refusal stayed on the page. The four graphs were drawn, with the running capture marked in the workflow graph.

The browser check came before the changes to paused and failed tasks, to late answers and to framing; tests cover the first and the last. The marks of `run_thread` in the loop graph's drawing and the start node's label color changed after the browser check; tests cover the first, and nothing has checked the second.

### Unverified

No real loop ran for 6.2. Section 7.1 has what was watched since.

## 7.1 The dashboard on a live loop

On 2026-12-22 `npm run dashboard` watched `loop-20261221T214526Z-bacfde44`, resumed after an earlier failure, on commit a2d32a52, with its `desktop` lane held paused throughout.

- **Running:** the page listed the three open hypothesis tasks as running with their clusters, marked `run_thread` in the loop graph's drawing, and listed no problem. Two of the three had a model job; the third got one only at 07:35:17, when another ended. The page does not tell a task that waits for a place in the model pool from one whose job runs, and its duration includes the wait.
- **Stats:** capture and compare showed 270 tasks with a p80 of 51.8 s, 3 discrepancies and 3 clusters, as counted separately from `activity.jsonl` and `triage.json`. Of three finished hypothesis jobs one was counted; the records of the other two say they abstained.
- **Pause loop:** 07:32:49 UTC `pausing` with the three tasks open; 07:51:07 `paused`, after the last of them finished. **Resume loop:** 07:51:27; the challenge job started within a second. The lane's own pause flag was kept by both.
- **A stopped driver:** the loop then ended because its Codex job was refused for a model the account cannot use. The page showed `interrupted`, no running stage and the challenge as pending.
- `bin/ChummerGenSR4.exe` had SHA-256 `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56` before and after.

Unverified on a live loop: pausing and resuming a lane, because the lane was held paused while the desktop was in use (the stand-in loop of 6.2 covers pausing an agent lane, and tests cover the flags a pause and a resume write), and a capture, a repair, a discovery or a tuning thread while it runs.
