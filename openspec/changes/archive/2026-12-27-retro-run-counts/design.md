# Design

## Decisions

- **The eval records are the source.** Every model job stores one already, with its thread, prompt version, model and result. No second count is kept that could disagree with them.
- **An end is read from what exists.** A workflow thread writes `outcome.json` when it concludes, a discovery thread `discovery.json`, and the harness's work on its own code its outcome in `out/self/`. A proposal that waits for a person is open, since the answer is the most telling thing about its runs.
- **Two days stand in for a missing end.** A crash, a stopped loop or scenarios written ahead and never used leave no last document. Without a limit those runs would never count. Threads take hours, so two days does not take a running one for ended.
- **Young again by prompt and model, not by tuning.** The version before the first `+` is the code's prompt; what follows it is a tuning or a section for some inputs. Scenario tunings come every 60 runs and would otherwise restart the count each time. A repair's plan and its tasks are prompts of one kind with models of their own, so a prompt is compared with its own last run only.
- **Runs that were cut short are left out, wrong and late answers are not.** A usage limit or a machine failure says nothing about the job; an invalid answer or one that ran out of time does.
- **No existing tool.** What decides here is the harness's own idea of an end. Tools that count or price model calls don't know it.

## What proves it

Tests with made-up records prove the counting, the order of retros, the reading of ends and the command's lines. The real store is on the owner's machine; the command only reads it.
