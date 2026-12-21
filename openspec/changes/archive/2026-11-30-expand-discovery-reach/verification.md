# Verification

## 1.1 Message boxes, radio buttons, per-side staging and failure kinds

### Commands

| Command | Result |
| --- | --- |
| `npm run contracts:generate` | Generated 14 files from the edited `parity-cases`, `parity-execution-coverage` and `parity-capture-timing` schemas. |
| `npm run contracts:check` | Passed: "Generated contracts are up to date (14 files)." |
| `npm run contracts:test` | Passed: 9 tests, 9 passed, 0 failed. |
| `npm run parity:test`, run 1 | Passed (exit 0): `Parity.Tests` 338 passed, 0 failed; `Parity.Hosted.Tests` 39 passed, 0 failed. |
| `npm run parity:test`, run 2 | Failed (exit 1) after the review fixes: `Parity.Tests` 337 passed, 1 failed; the hosted project did not build. `Parity.Tests.DialogSafeCallerTests.A_kept_call_is_awaited_once_its_window_is_active_again_and_its_failure_raised_once`: `Assert.Throws() Failure: Exception type was not an exact match` / `Expected: typeof(System.InvalidOperationException)` / `Actual: typeof(Parity.Capture.Ui.DialogSafeCaller+KeptCallFailedException)`. `ControlActionTests.cs(329,130): error CS1744: Named argument 'displayHelpButton' specifies a parameter for which a positional argument has already been given`. The test now expects the kept-call exception type, and the Help button test uses the help-file overload. |
| `npm run parity:test`, run 3 | Passed (exit 0) on the final runner source: `Parity.Tests` 338 passed, 0 failed; `Parity.Hosted.Tests` 40 passed, 0 failed. |
| `dotnet test parity/tests/Parity.Hosted.Tests --filter "FullyQualifiedName~Click_invokes_a_subclass_of_a_button"` | Passed (exit 0) on the final source, after the button type that test derives was renamed, the only later change to the hosted tests: 1 passed, 0 failed. |
| `dotnet test parity/tests/Parity.Tests`, run 1 | Failed (exit 1) after the scripted driver's missing control became a `not-found` failure: 337 passed, 1 failed. `Parity.Tests.SideExecutorTests.Failed_rich_action_stops_the_side`: `Assert.Equal() Failure: Strings differ` / `Expected: "ActionFailedException: No enabled control 'cmdAddG"···` / `Actual:   "No enabled control 'cmdAddGear' is on screen."`. The expected reason carried the exception's type name, which such a failure's reason does not have. |
| `dotnet test parity/tests/Parity.Tests`, run 2 | Passed (exit 0) on the final source, whose last change touches only this project's tests and fake: 338 passed, 0 failed. |
| `npm run workflow:typecheck` | Passed (exit 0) on the final source. |
| `npm run workflow:test`, run 1 | Passed: 728 tests, 728 passed, 0 failed, 0 skipped (exit 0). |
| `npm run workflow:test`, run 2 | Passed on the final source: 728 tests, 728 passed, 0 failed, 0 skipped (exit 0). |
| `npm run openspec:validate` | Passed strict validation: 19 passed, 0 failed. |
| After rebasing onto `master` with 2.1: `npm run workflow:typecheck`, `npm run workflow:test`, `npm run openspec:validate`, `npm run contracts:check`, `npm run contracts:test`, `dotnet test parity/tests/Parity.Tests` | All passed (exit 0): workflow tests 746 passed, 0 failed, 0 skipped; validation 19 passed, 0 failed; generated contracts up to date (14 files); contract tests 9 passed; `Parity.Tests` 338 passed, 0 failed. |

The rebase left `parity/src`, `parity/tests`, `parity/cases` and `contracts/` unchanged, so the hosted tests and the live runs below were not repeated after it.

The description of the `window-gone` kind was then widened to what it covers, and a code comment now says where the radio button fallback fails. Both change comments and schema descriptions only, so the hosted tests and the live runs were not repeated.

| Command after that change | Result |
| --- | --- |
| `npm run contracts:generate`, `npm run contracts:check`, `npm run contracts:test` | Passed: generated contracts up to date (14 files); 9 tests passed, 0 failed. |
| `dotnet test parity/tests/Parity.Tests`; `dotnet build parity/tests/Parity.Hosted.Tests` | Passed: 338 passed, 0 failed; the hosted project built with 0 warnings and 0 errors. |
| `npm run workflow:typecheck`, `npm run openspec:validate` | Passed (exit 0); validation 19 passed, 0 failed. |
| `npm run workflow:test`, run A | Failed (exit 1): 659 tests ran, 589 passed, 70 failed. |
| `npm run workflow:test`, run B | Failed (exit 1): 618 tests ran, 494 passed, 124 failed. |
| `node --import tsx --test --test-concurrency=2 "workflow/tests/**/*.test.ts"`, run C | Failed (exit 1): 746 tests ran, 731 passed, 15 failed. |
| `node --import tsx --test --test-concurrency=1 "workflow/tests/**/*.test.ts"`, run D | Passed (exit 0): 746 tests, 746 passed, 0 failed, 0 skipped. |
| `npm run workflow:test` limited to two processor cores, run E | Passed (exit 0): 746 tests, 746 passed, 0 failed, 0 skipped. |

The machine had about 3 to 4.5 GB of commit memory left during these runs. The failures of runs A to C include `fatal: not enough memory for initialization`, `spawnSync git UNKNOWN` and `Fatal process out of memory: Zone`. `npm run workflow:test` runs as many test files side by side as the processor count allows; runs D and E run the same files one at a time.

<details>
<summary>Failing tests of run A, with their errors (temporary folders shown as <code>&lt;tmp&gt;</code>)</summary>

```
26 no check capture runs when no cluster has predictions; diagnosis.json is still written — Command failed: git -C <tmp>/workflow-snapshot-QVPWqa init -q
27 a failed cluster makes the exit status 2 and is reported with its failure — Command failed: git -C <tmp>/workflow-snapshot-wwFl0Q init -q
65 the compiled-source identity of the working tree equals the snapshot's; a data or language file does not change it, a source file does — git rev-parse HEAD failed: spawnSync git UNKNOWN
76 a timeout of a diagnosis job ends the run with 3 and is recorded as timeout — Command failed: git -C <tmp>/workflow-snapshot-MjvuoX config user.name Test
95 two hypotheses run side by side, each is challenged and judged; one confirmed makes the cluster confirmed — Expected values to be strictly equal: 3 !== 1
97 the repair starts from the confirmed hypothesis when the first was refuted — Expected values to be strictly equal: 3 !== 1
100 a failed hypothesis fails its cluster: the other hypothesis is not challenged — Expected values to be strictly equal: 3 !== 2
101 a run killed during a hypothesis's challenge resumes it alone, and the labels stay per hypothesis — Command failed: git -C <tmp>/workflow-snapshot-jojOcg init -q
102 a record a killed run stored before its hypothesis was checkpointed gets the label of the hypothesis it names — Command failed: git -C <tmp>/workflow-snapshot-u4oLpV add -A
103 a thread stored with one hypothesis per cluster is read and resumed as one hypothesis — spawnSync git UNKNOWN
106 a proven scenario is admitted with its proofs, its records are labelled and coverage grows only by what its trees showed — git ls-files -z --cached --others --exclude-standard -- Chummer Core bin/data bin/lang failed: Command failed: git -C <tmp>/discovery-repo-RcQJlm ls-files -z --cached --others --exclude-standard --...
107 two plans with the same fixture case and actions run side by side and the second is a duplicate — Command failed: git -C <tmp>/discovery-repo-5I8xyQ config user.name Test
109 an abstention is labelled and changes nothing — Command failed: git -C <tmp>/discovery-repo-7rcbio config user.email test@example.com
110 a rank answer that leaves a target out fails the rank job and no scenario job runs — Command failed: git -C <tmp>/discovery-repo-jSq5V5 init -q
141 start runs a new thread to its conclusion and refuses an ID that already has a thread — git ls-files -z --cached --others --exclude-standard -- Chummer Core bin/data bin/lang failed: Command failed: git -C <tmp>/discovery-repo-tq0TKX ls-files -z --cached --others --exclude-standard --...
157 npm start --unattended refuses before any step without certificates, runs with them, and checks again on resume — Expected values to be strictly equal: 3 !== 1
159 a frozen dataset holds one item per context with copies, observations and the partition of its cluster — Expected values to be strictly equal: 3 !== 1
161 gold comes from the earliest covering benchmark item, else from a correct review verdict — Command failed: git -C <tmp>/workflow-snapshot-3cKTlt config user.name Test
166 frozen scenario and rank items carry copies of their contexts and gold from the thread's labels — Discovery thread disc-20261003T120000Z-18684f75: baseline wf-baseline, 1 targets at most, canonical cache off (--live-canonical). Resume it after an interruption with: npm run discover -- --resume ...
167 a scenario that did not execute gives its rank no gold about its target — spawnSync git UNKNOWN
168 a context that is not JSON stops the freeze with a setup error naming it — Command failed: git -C <tmp>/discovery-repo-9ymbA2 init -q
169 only labelled, succeeded workflow records are frozen, and nothing to freeze is a setup error — Command failed: git -C <tmp>/discovery-repo-xRdapB init -q
175 the grader grades every answer in a scratch copy of its context and stores the score and its own record — Expected values to be strictly equal: 3 !== 1
176 a score outside 0 to 1 is invalid output: recorded, no label, exit status 2 — Command failed: git -C <tmp>/workflow-snapshot-oouMJZ add -A
177 a usage limit waits and grades again; infra and a changed context are setup errors — Expected values to be strictly equal: 3 !== 1
178 a record whose context is gone is logged and left ungraded, and the others are graded — Command failed: git -C <tmp>/workflow-snapshot-NFFm2F init -q
179 a challenge that names no hypothesis is not graded — Command failed: git -C <tmp>/workflow-snapshot-3GpkW9 init -q
188 benchmark add writes a replayable item from git and the thread's triage — Command failed: git -C <tmp>/workflow-benchmark-qUQhff commit -q -m base --date 2026-09-01T00:00:00Z fatal: not enough memory for initialization
190 benchmark add refuses an unknown cluster, commit or mechanism, a merge and an empty patch, and writes nothing — The input did not match the regular expression /changes nothing under Chummer/. Input: 'SetupError: git rev-list --parents -n 1 83b327f79f5b465935781f9635e844f4654449b4 failed: Command failed: git ...
192 hindsight grades the answers before the earliest fix of their cluster, and nothing after it — Command failed: git -C <tmp>/workflow-benchmark-yAeoVy commit -q -am docs only fatal: not enough memory for initialization
193 hindsight leaves an answer ungraded when its snapshot is not the fix's parent in the files the fix touches — Command failed: git -C <tmp>/workflow-snapshot-MTH3Ap add -A
194 a challenge record names the hypothesis it challenged; a record without one has none — Command failed: git -C <tmp>/workflow-snapshot-O3vh1l init -q
198 an eval run scores every sample of the partition, records each job and writes a summary — Expected values to be strictly equal: 3 !== 1
199 a context frozen from a thread with fix changes is run without its priors, so the run measures the prompt version it records — Command failed: git -C <tmp>/workflow-snapshot-EW6smG commit -q -m initial
222 a thread with fix changes ranks the repository's archived fixes into the hypothesis and records its prompt version — Cannot read properties of undefined (reading 'prompt')
223 with fix changes the fix commit holds the archived fix change beside Chummer/, and the working tree stays as it was — Expected values to be strictly equal: 3 !== 1
224 without fix changes the fix commit holds Chummer/ only — spawnSync git UNKNOWN
225 a promotion resumed after its commit takes the commit and archives nothing again — Command failed: git -C <tmp>/workflow-snapshot-J0gYo6 init -q
226 a passed attempt without its draft cannot be promoted with fix changes — Setup error: git rev-parse --absolute-git-dir failed: Command failed: git <options> rev-parse --absolute-git-dir
227 each commit is rebased onto the branch's tip and merged with a merge commit, and the checked-out branch is fast-forwarded — git --git-dir=<tmp>/workflow-integration-vNTJKX/.git worktree add --quiet --force --detach <tmp>/workflow-diagnosis-ZVBQYG/commit e68434f955e0db8ab859d830bcebd9209530aaf6 failed: fatal: not enough ...
228 a commit that does not rebase cleanly is not merged, nor any after it — git --git-dir=<tmp>/workflow-integration-36Mvom/.git worktree list --porcelain failed: fatal: not enough memory for initialization
229 a rebase that fails without a conflict is an error, not a conflict, and leaves no rebase behind — The validation function is expected to return "true". Received false Caught error: SetupError: git --git-dir=<tmp>/workflow-integration-MRiEwJ/.git worktree add --quiet --force --detach <tmp>/workf...
304 apps that run from a folder are stopped and others are left alone — the app under the folder is still running
386 a discovery thread the loop runs gets a line per task, with its target as the scenario's subject, and is recorded with its reason — Command failed: git -C <tmp>/discovery-repo-9QftWz config user.email test@example.com
387 a loop's tuning gets a line per task of the tuning graph, and loop.json lists the threads and the tuning in order with their reasons — Expected values to be strictly equal: 3 !== 1
434 a cluster rejected at its narrow check gets a second attempt that sees the first, and is fixed by it — Expected values to be strictly equal: 3 !== 1
435 a cluster whose widening was rejected gets a next attempt, and both widenings are kept — Command failed: git -C <tmp>/workflow-snapshot-Qzypuv init -q
436 a next attempt stops with a setup error when an earlier attempt's archive lost its patch — spawnSync git UNKNOWN
437 a second attempt is widened on the source promoted in the first round — spawnSync git UNKNOWN
438 an execution failure, the attempt limit and the spent budget end a cluster's attempts — spawnSync git UNKNOWN
439 a next attempt refused at the run budget keeps the rejection it followed — Expected values to be strictly equal: 3 !== 1
456 a loop paused while hypothesis jobs run: the jobs finish and are recorded, the next node is interrupted, and the challenges start after the unpause — Setup error: git --git-dir=<tmp>/workflow-snapshot-IOYwGA/.git rev-parse HEAD failed: fatal: not enough memory for initialization 3 !== 1
458 a thread run without a loop records no pause and its elapsed time is the whole time — Command failed: git -C <tmp>/workflow-snapshot-B3LUIU add -A
489 after diagnosis, each confirmed cluster gets one attempt, side by side, and repair.json and the report list them — Command failed: git -C <tmp>/workflow-snapshot-6B8cRB init -q
490 refuted clusters get no attempt — Command failed: git -C <tmp>/workflow-snapshot-nh4DlU init -q
491 --no-repair and --only end the run before repair — Command failed: git -C <tmp>/workflow-snapshot-ACLN2C add -A
492 a rejected attempt leaves the exit status to the compare; a failed repair job or a lost narrow check makes it 2 — Command failed: git -C <tmp>/workflow-snapshot-DNvLOU init -q
493 a usage limit in a repair job waits and the attempt runs again — Command failed: git -C <tmp>/workflow-snapshot-ygXhZr init -q
494 a run killed during a narrow check resumes with a new attempt and does not diagnose again — Command failed: git -C <tmp>/workflow-snapshot-owPJfP init -q
506 independent subtasks run together, a blocked one starts on their changes, and the joined patch is built, checked, archived and drafted — spawnSync git UNKNOWN
507 a subtask that changed a file of another it does not wait for rejects the attempt at stage patch before a build — spawnSync git UNKNOWN
52 workflow/tests/repair-service.test.ts — test failed
54 workflow/tests/review-page.test.ts — test failed
56 workflow/tests/steps.test.ts — test failed
600 a run of a configuration stores it, prompts and records with its version, and resumes with it — Command failed: git -C <tmp>/workflow-snapshot-4wqgJu commit -q -m initial
69 workflow/tests/tuning-propose.test.ts — test failed
70 workflow/tests/tuning-worktree.test.ts — test failed
71 workflow/tests/validation.test.ts — test failed
74 workflow/tests/widening-graph.test.ts — test failed
75 workflow/tests/widening-tries.test.ts — test failed
```

</details>

<details>
<summary>Failing tests of run B, with their errors (temporary folders shown as <code>&lt;tmp&gt;</code>)</summary>

```
24 two clusters are checked in one capture with the union of cases and captures; records get the label — Expected values to be strictly equal: 3 !== 1
25 a check run with execution failures leaves predictions not observed, is reported apart and gives status 2 — Expected values to be strictly equal: 3 !== 2
27 a failed cluster makes the exit status 2 and is reported with its failure — Command failed: git -C <tmp>/workflow-snapshot-1LvTnz init -q
32 a reader with a second saver reads a checkpoint database while a graph writes it, without an error and with every write committed — The reader exited with 2147483651 first: [] # # Fatal process out of memory: Zone # ----- Native stack trace -----
65 the compiled-source identity of the working tree equals the snapshot's; a data or language file does not change it, a source file does — git ls-files -z --cached --others --exclude-standard -- Chummer Core bin/data bin/lang failed: Command failed: git -C <tmp>/workflow-snapshot-AD7okS ls-files -z --cached --others --exclude-standard...
66 the class library under Core/ is compiled source: the snapshot copies it and an edit changes the compiled identity — git ls-files -z --cached --others --exclude-standard -- Chummer Core bin/data bin/lang failed: Command failed: git -C <tmp>/workflow-snapshot-eCmvpx ls-files -z --cached --others --exclude-standard...
72 hypotheses fan out per cluster, and challenges start once every hypothesis finished — Expected values to be strictly equal: 3 !== 1
73 an abstaining cluster gets no challenge — Expected values to be strictly equal: 3 !== 1
74 an answer that fails validation fails its cluster as invalid_output and is recorded; the other cluster goes on — Invalid configurable value for key "thread_id": empty string is not permitted as an in-memory storage key.
75 a challenger that does not disagree on a shared capture is invalid_output — Invalid configurable value for key "thread_id": empty string is not permitted as an in-memory storage key.
76 a timeout of a diagnosis job ends the run with 3 and is recorded as timeout — Command failed: git -C <tmp>/workflow-snapshot-BVlS3x config user.email test@example.com
77 an infra failure ends the run with 3; the resumed thread runs that job again with a new record — Command failed: git -C <tmp>/workflow-snapshot-IBD0Fr config user.name Test
78 a usage limit waits 1, 2 and 5 minutes, retries the job, and is never charged to the budget — Expected values to be strictly equal: 3 !== 1
95 two hypotheses run side by side, each is challenged and judged; one confirmed makes the cluster confirmed — Expected values to be strictly equal: 3 !== 1
97 the repair starts from the confirmed hypothesis when the first was refuted — Expected values to be strictly equal: 3 !== 1
98 an abstaining hypothesis gets no challenge and no label; the other decides the cluster — Command failed: git -C <tmp>/workflow-snapshot-2CyvSh commit -q -m initial
99 a cluster whose every hypothesis abstained is abstained and not checked — Expected values to be strictly equal: 3 !== 1
100 a failed hypothesis fails its cluster: the other hypothesis is not challenged — Command failed: git -C <tmp>/workflow-snapshot-vwxt86 config user.name Test
101 a run killed during a hypothesis's challenge resumes it alone, and the labels stay per hypothesis — Expected values to be strictly equal: 3 !== 1
102 a record a killed run stored before its hypothesis was checkpointed gets the label of the hypothesis it names — Command failed: git -C <tmp>/workflow-snapshot-R8JU4G init -q
103 a thread stored with one hypothesis per cluster is read and resumed as one hypothesis — Command failed: git -C <tmp>/workflow-snapshot-wCf3fq init -q
106 a proven scenario is admitted with its proofs, its records are labelled and coverage grows only by what its trees showed — Discovery thread disc-20261003T120000Z-751ece8c: baseline wf-baseline, 1 targets at most, canonical cache off (--live-canonical). Resume it after an interruption with: npm run discover -- --resume ...
110 a rank answer that leaves a target out fails the rank job and no scenario job runs — git ls-files -z --cached --others --exclude-standard -- Chummer Core bin/data bin/lang failed: Command failed: git -C <tmp>/discovery-repo-ZJbqyl ls-files -z --cached --others --exclude-standard --...
111 an infeasible target is not selected — Expected values to be strictly equal: 3 !== 0
112 a usage limit is waited out and the job runs again with both attempts recorded — Expected values to be strictly equal: 3 !== 0
141 start runs a new thread to its conclusion and refuses an ID that already has a thread — git ls-files -z --cached --others --exclude-standard -- Chummer Core bin/data bin/lang failed: Command failed: git -C <tmp>/discovery-repo-4v57IC ls-files -z --cached --others --exclude-standard --...
142 resume continues an unfinished thread without running its finished jobs again and refuses a finished or absent thread — Command failed: git -C <tmp>/discovery-repo-qdEtT8 init -q
143 read returns a finished thread's conclusion without running anything and refuses an absent thread — git ls-files -z --cached --others --exclude-standard -- Chummer Core bin/data bin/lang failed: Command failed: git -C <tmp>/discovery-repo-N1ibE4 ls-files -z --cached --others --exclude-standard --...
157 npm start --unattended refuses before any step without certificates, runs with them, and checks again on resume — Command failed: git -C <tmp>/workflow-snapshot-Km2Z3v config user.email test@example.com
159 a frozen dataset holds one item per context with copies, observations and the partition of its cluster — spawnSync git UNKNOWN
161 gold comes from the earliest covering benchmark item, else from a correct review verdict — spawnSync git UNKNOWN
162 a benchmark item gives gold only to records whose snapshot is its base — Command failed: git -C <tmp>/workflow-snapshot-RR9DFP init -q
163 versions are added, never changed, and a changed copy is refused on load — Expected values to be strictly equal: 3 !== 1
164 a freeze announces the version it chose under a lock, so no other freeze of the name takes that version meanwhile — Command failed: git -C <tmp>/workflow-snapshot-U0gVyJ commit -q -m initial
165 records without their context are left out, and nothing to freeze is a setup error — Command failed: git -C <tmp>/workflow-snapshot-7mAIsD init -q
166 frozen scenario and rank items carry copies of their contexts and gold from the thread's labels — Command failed: git -C <tmp>/discovery-repo-rtjGNd config user.name Test
167 a scenario that did not execute gives its rank no gold about its target — Command failed: git -C <tmp>/discovery-repo-GSgsJY config user.email test@example.com
169 only labelled, succeeded workflow records are frozen, and nothing to freeze is a setup error — Expected values to be strictly equal: 3 !== 2
173 an eval run on a scenario dataset scores valid and reached and records its samples as eval-run records — Discovery thread disc-20261003T120000Z-7998758f: baseline wf-baseline, 1 targets at most, canonical cache off (--live-canonical). Resume it after an interruption with: npm run discover -- --resume ...
175 the grader grades every answer in a scratch copy of its context and stores the score and its own record — Command failed: git -C <tmp>/workflow-snapshot-uUEvdf config user.name Test
177 a usage limit waits and grades again; infra and a changed context are setup errors — Expected values to be strictly equal: 3 !== 1
178 a record whose context is gone is logged and left ungraded, and the others are graded — Command failed: git -C <tmp>/workflow-snapshot-n1rLqO init -q
179 a challenge that names no hypothesis is not graded — Expected values to be strictly equal: 3 !== 1
188 benchmark add writes a replayable item from git and the thread's triage — Command failed: git -C <tmp>/workflow-benchmark-qnBnK5 config user.email test@example.com fatal: not enough memory for initialization
189 a patch does not depend on the machine's diff configuration — Command failed: git -C <tmp>/workflow-benchmark-DEjWH4 commit -q -am regression --date 2026-09-02T00:00:00Z fatal: not enough memory for initialization
190 benchmark add refuses an unknown cluster, commit or mechanism, a merge and an empty patch, and writes nothing — The input did not match the regular expression /changes nothing under Chummer/. Input: 'SetupError: git diff --no-color --no-ext-diff --no-renames --src-prefix=a/ --dst-prefix=b/ --diff-algorithm=m...
191 benchmark check names an item whose patch git no longer gives or whose commit is missing — Command failed: git -C <tmp>/workflow-benchmark-lpsjre commit -q -m base --date 2026-09-01T00:00:00Z fatal: not enough memory for initialization
198 an eval run scores every sample of the partition, records each job and writes a summary — Command failed: git -C <tmp>/workflow-snapshot-o8RV3b add -A
199 a context frozen from a thread with fix changes is run without its priors, so the run measures the prompt version it records — Command failed: git -C <tmp>/workflow-snapshot-0N7g89 init -q
200 a stopped run resumes only its missing samples with the settings it started with — Expected values to be strictly equal: 3 !== 1
201 a resumed run keeps the records of its earlier attempts, an infra failure included — Command failed: git -C <tmp>/workflow-snapshot-ySgCZu init -q
202 a scratch copy that cannot be removed fails the sample after its record is stored — Command failed: git -C <tmp>/workflow-snapshot-Klkbh1 init -q
203 a run whose sample names an item the dataset lacks fails with a setup error — Expected values to be strictly equal: 3 !== 1
204 a challenge run scores the challenger's verdict on each item's hypothesis — Command failed: git -C <tmp>/workflow-snapshot-U1JuDw config user.email test@example.com
211 the CLI's archived validation fails on an archived fix change with an open task and names the change — openspec archive fix-d-00000000000000aa-1a2b3c4d -y --skip-specs failed (exit 3221226505): Command failed: C:/Program Files/nodejs/node.exe node_modules/@fission-ai/openspec/bin/openspec.js archive...
222 a thread with fix changes ranks the repository's archived fixes into the hypothesis and records its prompt version — Command failed: git -C <tmp>/workflow-snapshot-yqLQ2X config user.email test@example.com
223 with fix changes the fix commit holds the archived fix change beside Chummer/, and the working tree stays as it was — Expected values to be strictly equal: 3 !== 1
224 without fix changes the fix commit holds Chummer/ only — Expected values to be strictly equal: 3 !== 1
225 a promotion resumed after its commit takes the commit and archives nothing again — Command failed: git -C <tmp>/workflow-snapshot-oQCT16 config user.email test@example.com
226 a passed attempt without its draft cannot be promoted with fix changes — Command failed: git -C <tmp>/workflow-snapshot-AY3jkP config user.email test@example.com
227 each commit is rebased onto the branch's tip and merged with a merge commit, and the checked-out branch is fast-forwarded — git --git-dir=<tmp>/workflow-integration-tArzaL/.git worktree add --quiet --force --detach <tmp>/workflow-diagnosis-ck3Qi4/commit 40886ae2cf411b3afaab479ba0a4dcae9449021f failed: fatal: not enough ...
228 a commit that does not rebase cleanly is not merged, nor any after it — Command failed: git -C <tmp>/workflow-integration-u9iq0V commit -q -m initial fatal: not enough memory for initialization
229 a rebase that fails without a conflict is an error, not a conflict, and leaves no rebase behind — spawnSync git UNKNOWN
230 a branch no worktree has checked out is moved by compare-and-swap, and one that moved meanwhile is a setup error — git -C <tmp>/workflow-diagnosis-1odYG5/commit commit --quiet --no-verify -F - failed: fatal: not enough memory for initialization
231 a fast-forward git refuses for local changes is a setup error naming the integration branch, and the branch stays — Command failed: git -C <tmp>/workflow-integration-Na94rv commit -q -m initial fatal: not enough memory for initialization
232 the checked-out branch's files are written with the repository's line-ending settings when it is fast-forwarded — Command failed: git -C <tmp>/workflow-integration-ErDIJb add -A fatal: not enough memory for initialization
233 headBranch names the checked-out branch, or none when HEAD is detached — Command failed: git -C <tmp>/workflow-integration-hej0bx config user.email test@example.com fatal: not enough memory for initialization
234 a worktree is found by its folder whether the folder is named by its long or its 8.3 short name — spawnSync git UNKNOWN
235 a worktree git refuses to remove and that stays registered is an error with git's message, and one whose folder could be deleted is not — Command failed: git -C <tmp>/workflow-integration-XXU7Bz config user.name Test fatal: not enough memory for initialization
236 fixes made on a source that held uncommitted edits are not merged into a branch that lacks the edits, and are once it has them — git -C <tmp>/workflow-diagnosis-nEAsLZ/commit diff --cached --name-only failed: fatal: not enough memory for initialization
237 a fix whose change the branch has already gets a merge commit of its own, and is not merged twice — Command failed: git -C <tmp>/workflow-integration-yaK3N3 init -q -b main fatal: not enough memory for initialization
238 a resumed merge checks the source edits against the last fix merged before, which may have changed an edited file itself — git -C <tmp>/workflow-diagnosis-VO3Key/commit add --all failed: fatal: not enough memory for initialization
239 a fix the branch holds in its history already still gets a merge commit with two parents that records it — Command failed: git -C <tmp>/workflow-integration-sv1jhg init -q -b main fatal: not enough memory for initialization
240 a source that captured a checkout git converts holds no edit, and its fixes are merged as the branch's own commits hold their files — Command failed: git -C <tmp>/workflow-integration-SBFYoh commit -q -m designer fatal: not enough memory for initialization
241 a converted source's real edit still keeps its fixes from a branch that lacks it — Command failed: git -C <tmp>/workflow-integration-p4ZMKl init -q -b main fatal: not enough memory for initialization
242 a source's edits are read against the commit it was captured on, so a file the branch changed meanwhile is no edit — Command failed: git -C <tmp>/workflow-integration-aQIng9 init -q -b main fatal: not enough memory for initialization
243 a converted fix follows a file the branch renamed while the thread ran — spawnSync git UNKNOWN
244 a converted fix that conflicts leaves its branch at the fix commit — git --git-dir=<tmp>/workflow-integration-e5mino/.git worktree prune failed: fatal: not enough memory for initialization
245 replayed files are named literally, staged whatever core.safecrlf says, and keep the fix's file modes — Command failed: git -C <tmp>/workflow-integration-stHHZL init -q -b main fatal: not enough memory for initialization
27 workflow/tests/graph-ended.test.ts — test failed
30 workflow/tests/inventory-call-graph.test.ts — test failed
31 workflow/tests/inventory-command.test.ts — test failed
33 workflow/tests/inventory-scope.test.ts — test failed
35 workflow/tests/inventory-source.test.ts — test failed
38 workflow/tests/loop-activity.test.ts — test failed
396 a cluster rejected at its narrow check gets a second attempt that sees the first, and is fixed by it — Expected values to be strictly equal: 3 !== 1
397 a cluster whose widening was rejected gets a next attempt, and both widenings are kept — Command failed: git -C <tmp>/workflow-snapshot-PN9xWf init -q
398 a next attempt stops with a setup error when an earlier attempt's archive lost its patch — Command failed: git -C <tmp>/workflow-snapshot-MtCrqk init -q
399 a second attempt is widened on the source promoted in the first round — Command failed: git -C <tmp>/workflow-snapshot-fzuwL5 init -q
400 an execution failure, the attempt limit and the spent budget end a cluster's attempts — Command failed: git -C <tmp>/workflow-snapshot-vwCVbe init -q
42 workflow/tests/loop-lane-pause.test.ts — test failed
43 workflow/tests/loop-pause-command.test.ts — test failed
44 workflow/tests/loop-pause-workflow.test.ts — test failed
445 after diagnosis, each confirmed cluster gets one attempt, side by side, and repair.json and the report list them — Expected values to be strictly equal: 3 !== 1
446 refuted clusters get no attempt — Command failed: git -C <tmp>/workflow-snapshot-x7Hobf init -q
447 --no-repair and --only end the run before repair — Command failed: git -C <tmp>/workflow-snapshot-BQPeha init -q
448 a rejected attempt leaves the exit status to the compare; a failed repair job or a lost narrow check makes it 2 — Command failed: git -C <tmp>/workflow-snapshot-mcTuNO init -q
449 a usage limit in a repair job waits and the attempt runs again — Command failed: git -C <tmp>/workflow-snapshot-QBRYAO init -q
452 the workspace is a copy of the context and a worktree on the attempt's branch in a scratch folder — git --git-dir=<tmp>/workflow-repair-repository-Awc0Tf/.git worktree prune failed: Command failed: git <options> --git-dir=<tmp>/workflow-repair-repository-Awc0Tf/.git worktree prune
453 the patch lists added, modified and deleted files with a diff that parses like a benchmark patch — Command failed: git -C <tmp>/workflow-repair-repository-qgoBr3 init -q
454 an unchanged worktree makes no commit and an empty patch, ignored files are no change, and a NUL byte marks a file as binary — git -C <tmp>/workflow-repair-worktree-85jZUt/source add --all failed: fatal: not enough memory for initialization
462 independent subtasks run together, a blocked one starts on their changes, and the joined patch is built, checked, archived and drafted — Command failed: git -C <tmp>/workflow-snapshot-6PvN2I init -q
463 a subtask that changed a file of another it does not wait for rejects the attempt at stage patch before a build — Command failed: git -C <tmp>/workflow-snapshot-4Zckxh init -q
464 independent subtasks that add a file and a file inside the same path reject the attempt at stage patch before a build — git --git-dir=<tmp>/workflow-snapshot-40AwzC/.git write-tree failed: fatal: not enough memory for initialization
479 prepare starts a repair for each confirmed cluster only — Command failed: git -C <tmp>/workflow-snapshot-BfFFyS commit -q -m initial
53 workflow/tests/repair-tries.test.ts — test failed
497 the queue page lists every queued record and the record page shows evidence, answer, check and verdict form — Command failed: git -C <tmp>/workflow-snapshot-YHDU2n init -q
498 the evidence route serves only the crops the manifest lists — Command failed: git -C <tmp>/workflow-snapshot-8PbcFY init -q
499 a verdict needs the page's token and a request from this server, and an oversized form is refused — Command failed: git -C <tmp>/workflow-snapshot-hndHTv init -q
58 workflow/tests/thread-comparison.test.ts — test failed
60 workflow/tests/thread-traces.test.ts — test failed
61 workflow/tests/triage.test.ts — test failed
62 workflow/tests/tuning-auto.test.ts — test failed
63 workflow/tests/tuning-cycle.test.ts — test failed
545 diagnosis prompts and records the hypothesis with its active configuration and the challenge with the code's prompt — Command failed: git -C <tmp>/workflow-snapshot-xi4y18 init -q
550 a run of a configuration stores it, prompts and records with its version, and resumes with it — Command failed: git -C <tmp>/workflow-snapshot-uGTSv9 add -A
551 a run stored without a configuration is read as one of the code's prompt — Command failed: git -C <tmp>/workflow-snapshot-pY7PIn init -q
552 eval run takes the active configuration by default, the code's prompt with none, and a candidate only on development — Command failed: git -C <tmp>/workflow-snapshot-bU3r1m init -q
553 a due automatic tuning freezes the next version of its dataset, activates a better candidate and ends with exit status 0 — Command failed: git -C <tmp>/workflow-snapshot-EXuJCR add -A
571 the holdout opens only to a candidate that beat the active configuration on development, records each exposure first, and is limited — Command failed: git -C <tmp>/workflow-snapshot-mPqmqM init -q
572 a candidate no better on development than the active configuration is refused and the ledger is unchanged — spawnSync git UNKNOWN
68 workflow/tests/tuning-prompts.test.ts — test failed
70 workflow/tests/tuning-worktree.test.ts — test failed
74 workflow/tests/widening-graph.test.ts — test failed
```

</details>

<details>
<summary>Failing tests of run C, with their errors (temporary folders shown as <code>&lt;tmp&gt;</code>)</summary>

```
526 a build still running at the deadline is stopped and rejects the attempt; a stopped run stays a setup error — git --git-dir=<tmp>/workflow-snapshot-ntAfdI/.git write-tree failed: fatal: not enough memory for initialization
531 an existing archive of the same attempt is a setup error — Expected values to be strictly equal: 3 !== 1
532 a spent run budget starts no repair job — Expected values to be strictly equal: 3 !== 1
533 a job that changes its context copy or its worktree's git state, or adds to the scratch folder, ends the run as infra before any commit or build — Command failed: git -C <tmp>/workflow-snapshot-MTXsgt add -A
534 a job that changes nothing, or writes only ignored files, makes no attempt commit and is rejected at stage patch — git --git-dir=<tmp>/workflow-snapshot-RKV0AH/.git commit-tree 5721e42c57202e86f03069999f00caa8abe7024a -p 3d09d32f6ef49db9606ce51dea144ef3eb30b86c -F - failed: fatal: not enough memory for initiali...
536 two attempts side by side work in their own worktrees on their own branches — git --git-dir=<tmp>/workflow-snapshot-0Y2p9l/.git write-tree failed: fatal: not enough memory for initialization
541 a tie in changed lines goes to fewer files, and a full tie to the lower try number — git -C <tmp>/workflow-repair-WVSk1e/source diff --cached --name-only failed: fatal: not enough memory for initialization
544 a spent budget stops the tries that did not start: the attempt passes or is rejected by the try that ran — git --git-dir=<tmp>/workflow-snapshot-ywkJc4/.git worktree list --porcelain failed: fatal: not enough memory for initialization
545 an attempt of one try keeps the attempt's record and branch, and its archive holds try-1/ — git --git-dir=<tmp>/workflow-snapshot-E8ImrR/.git for-each-ref --format=%(objectname) refs/heads/workflow/wf-20261001T120000Z-8703f189/source failed: fatal: not enough memory for initialization
546 an interrupted attempt's stored try records are listed and the next attempt gets the next number — Command failed: git -C <tmp>/workflow-snapshot-WoGb95 config user.name Test
548 a thread stored before attempts had tries repairs from its first confirmed hypothesis alone — Command failed: git -C <tmp>/workflow-snapshot-XHPx7I init -q
549 an earlier attempt whose try lost its patch is a setup error before any try's workspace exists — Command failed: git -C <tmp>/workflow-snapshot-l6NlEG init -q
550 a try is built and checked as soon as its own jobs end, while a sibling's job still runs — spawnSync git UNKNOWN
551 the tries share the attempt's deadline: a try that waited for its place gets what is left, not a fresh deadline — Command failed: git -C <tmp>/workflow-snapshot-dCgyAY init -q
552 a try whose place came after the attempt's deadline does not start, and a try past it is rejected before its build — spawnSync git UNKNOWN
```

</details>

The hosted tests show Windows Forms windows in the test process and send keys (the context menu key, Tab). They need the interactive desktop to themselves; CI builds them and does not run them.

### Evidence named by the task (fixture-tested scope)

The hosted tests (`parity/tests/Parity.Hosted.Tests/ControlActionTests.cs`) drive real .NET Windows Forms controls through the capture runner's own `UiaControlAccess`, `ControlActions`, `DialogSafeCaller` and active-window resolution, and classify each failure with the runner's `FailureClassifier`.

| Evidence | Tests |
| --- | --- |
| Each action and control type pair of the design's table | `SetValue_types_into_a_text_control` (`TextBox`, `MaskedTextBox`, `RichTextBox`, `ComboBox` with `DropDown`), `SetValue_types_into_a_numeric_up_down`; `Click_invokes_a_button`, `Click_invokes_a_subclass_of_a_button`, `Click_toggles_a_check_box`, `Click_selects_a_radio_button_that_is_not_selected`; `SelectItem_selects_an_item` (`ComboBox`, `ListBox`, `ListView`, `TreeView`, each raising its selection event); `ContextMenu_invokes_an_item_of_a_controls_menu_by_its_text_without_accelerators` (`&Sell Item` by `Sell Item`), `ContextMenu_invokes_an_item_of_the_menu_code_gave_the_selected_tree_node`. A `ComboBox` with `DropDownList` refuses `setValue` as `wrong-type` (`Each_failure_has_its_kind`). |
| A Yes/No message box answered with each button | `AnswerMessageBox_presses_the_button_of_its_role` (`Yes` spends the karma of the test handler, `No` does not; the form is the active window again). Also `AnswerMessageBox_presses_OK_of_an_information_box` and `..._with_a_help_button`. |
| An answer with no message box open | `AnswerMessageBox_with_no_message_box_open_fails_as_no_message_box`; `AnswerMessageBox_on_a_dialog_that_is_no_message_box_fails_as_no_message_box`; `AnswerMessageBox_with_a_button_the_box_lacks_fails_as_not_found_and_leaves_it_open`. |
| A radio button | `Click_selects_a_radio_button_that_is_not_selected` (selected afterwards, its `CheckedChanged` and `Click` raised once, the other radio cleared), `Click_on_a_radio_button_that_is_selected_changes_nothing` (`no-change`). Unit tests in `ControlActionsTests.cs`: a radio button already selected is not pressed, one not selected afterwards fails. |
| A clicking case whose sides save to separate copies | `StagingTests.The_sides_of_a_clicking_case_write_to_their_own_copies`: a click-only case staged by `RunStager` and run by `CaseRunner` on both sides with a driver whose click writes the open character; each side's copy holds the fixture plus only its own write, and the repository fixture is unchanged. `A_case_with_any_acting_action_gets_a_copy_per_side` (click, setValue, selectItem, contextMenu, answerMessageBox; a case of only selectTab, waitFor, wait and capture shares one copy). |
| Each failure kind | Hosted `Each_failure_has_its_kind` (`no-change`, `not-found`, `wrong-type`, `no-item`, `no-message-box`, `other` for a clamped number, `no-menu`, `timeout` for a handler past the call timeout), `A_menu_without_the_item_fails_as_no_item`, `A_window_that_closed_fails_as_window_gone`. Unit tests: `SideExecutorTests` (the kind recorded on the failed action, classification of tab, label, missing control, pointer, kept-call and UI Automation failures), `CoverageAuditorTests.Failed_action_is_listed_and_invalid` (`"kind": "timeout"` in `coverage.json`), `ControlActionsTests` (the kind of each fake failure). |
| Case file loading | `CaseFileLoaderTests`: `answerMessageBox` with `Yes` and `OK` maps and describes as `answerMessageBox:<button>`; it requires `button`, takes no `control`, `click` takes no `button`, and a button that is no role fails as an invalid case file. |
| `npm run contracts:check` passes | See the commands. |

`workflow/tests/inventory-manifest.test.ts` also checks that an `answerMessageBox` between two captures counts as an acting action, so a tab change across it proves nothing.

### Live evidence

A narrow check that the changed runner still drives the app (no `[desktop]` task; the evidence above does not depend on it). Command: `npm start -- --case-file parity/cases/rich-scenarios.json --case "build-Diego_v_alpha2_by_bessgeor@add-gear,build-Diego_v_alpha2_by_bessgeor@plugin-menu" --settings-overlay <fixture-books overlay> --no-diagnosis`, run twice: before the review fixes (thread `wf-20261128T232926Z-39f9a007`, runs `20261128T232930Z-e7155e10` and `20261128T233013Z-8790d37a`) and on the final source (thread `wf-20261128T234051Z-03ef3337`, runs `20261128T234056Z-b4ffeb6d` and `20261128T234242Z-2d3f7d57`). Both canonical sides of each run ran live (the runner's assemblies changed, so no cache entry matched; the final run stored them).

- Execution: both cases, both runs, coverage valid, contiguous, 0 failures, 0 startup failures (add-gear 28 actions, plugin-menu 22). The add-gear case clicks `cmdAddGear`, selects in `cboCategory` and `lstGear` of the dialog and clicks `cmdOK`; plugin-menu selects a tree node, invokes `Add as Plugin` from its context menu and clicks `cmdCancel`. Each run's `characters/<case>/` holds a `canonical/` and a `candidate/` copy.
- Visual results, apart from execution: add-gear 2 passed, 3 failed; plugin-menu 2 passed, 1 failed. Every failed row is a size mismatch of the gear selection dialog, 648x441 (canonical) against 648x446 (candidate); the comparer reports 0 discrepancies, completeness complete (add-gear 5 of 5 reported, plugin-menu 3 of 3). Thread exit status 1, outcome `findings_remaining` (4 other findings without pixel analysis).
- SHA-256 of `bin/ChummerGenSR4.exe` before and after each run: `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56`.

### Unverified

- The hosted tests use .NET Windows Forms controls, whose UI Automation providers are their own. The app runs on .NET Framework with the legacy accessibility switches, so its controls are reached through the Win32 and MSAA proxies. In the app, the radio button path (selection item pattern, or invoke with the button's checked state), the expanded combo box search, the `RichEdit` value, and `answerMessageBox` on the app's own message boxes have not run.
- The app's sources declare no radio button and no rich text box, so only the hosted tests reach those two controls, as .NET controls. The invoke path of a radio button without a selection item pattern has never run on a real control. It reads the check state with `BM_GETCHECK`, which an owner-drawn button, such as a Windows Forms radio button whose `FlatStyle` is not `System`, does not keep, so a click on one through that path would fail as `no-change`. A multi-line `setValue` on a rich text box was not tested: only the final paragraph mark is removed from the value read back.

## 2.1 Call graph, reachable classes and unsafe bindings

Fixture-tested scope only: this task has no live run. Nothing below is live capture evidence, and the canonical executable was not launched.

### Commands

- `npm run workflow:typecheck`: exit 0, no output from `tsc`.
- `npm run openspec:validate`: exit 0, `Totals: 19 passed, 0 failed (19 items)`.
- `npm run workflow:test`, four runs:
  - Run 1 failed: `# tests 727`, `# pass 726`, `# fail 1`. The failing test and its output:

    ```
    not ok 314 - the manifest records tuples, observations, proven tab changes and deferrals
      location: 'workflow\\tests\\inventory-manifest.test.ts:1:5619'
      failureType: 'testCodeFailure'
      error: |-
        Expected values to be strictly deep-equal:
        + actual - expected
        ... Skipped lines

          {
            activeClasses: 3,
            classes: 4,
            controls: {
              active: 10,
        ...
            },
        +   reachableClasses: 0,
            tuples: {
              'not-captured': 1,
              'not-run': 1,
              'optional-absent': 0,
              'skipped-optional': 0,

      code: 'ERR_ASSERTION'
      name: 'AssertionError'
    ```

    The manifest's totals gained `reachableClasses`, which the test's expected totals did not list; the expectation was updated.
  - Run 2 passed: `# tests 740`, `# pass 740`, `# fail 0`.
  - Run 3, after the review fixes (constructors, event subscribers, calls on other receivers), passed: `# tests 743`, `# pass 743`, `# fail 0`.
  - Run 4, with `base.Close()`, object initializers, the form's own context menu, the reachable count on the `Inventory:` line and the error for schema version 1 documents, passed: `# tests 745`, `# pass 745`, `# fail 0`.

### Evidence by the task's line (`workflow/tests/inventory-call-graph.test.ts` unless noted)

| Evidence | Test |
|---|---|
| An effect three calls deep | `an effect three calls away from the handler is the binding's effect`: `tsbSave_Click` → `mnuFileSave_Click` → `SaveCharacter` → `SaveCharacterAs`, which shows the designer's `SaveFileDialog`, gives `unsafe: SaveFileDialog` |
| An effect in another class | `an effect in another class is followed by the method's name` (`_objViewModel.Print()` creates a `frmViewer`); `a call resolves to the calling class's own method of that name first, a call on another object to every class's` |
| `Close()` on the form | `closing the main form or a character form is an effect; a dialog closing itself is not` |
| A network call | `an effect in another class …`: `cmdCheckUpdate_Click` reaches `Updater.Download`, which uses `HttpWebRequest` |
| A menu assigned to tree nodes in code | `a menu the code assigns to tree nodes belongs to every tree view of the class, not one the code assigns to a control`; `a menu assigned in code goes to a class's only tree view, and the form's own menu to none` |
| A reachable dialog | `a dialog a provable, safe binding opens is reachable, and the unsafe bindings are deferred with their reason`: `frmExpense` is `reachable` with the entry `frmCareer.cmdKarmaGained.Click`, `frmNotes` through the node menu item `tsQualityNotes`, and their controls count as active |
| A refused deferral | `a reachable class deferred because no case opens it is refused, naming it and a binding that opens it` |
| A binding that opens a deferred class | `frmMain.mnuHelpAbout.Click` (a main menu item, which no action can raise) is `unsafe: opens frmAbout`; `an unsafe binding opens nothing reachable, and a dialog only an unsafe binding opens stays deferred` |
| The inventory of the app's own source | `the app's own source: effects, prompts, opened dialogs, node menus and the committed scope's reachable classes` |

Further tests: constructors (`creating an object runs its constructors, but not the designer's layout method`), event subscribers (`raising an event the app declares runs the methods the code subscribes to it`), the parser (`the code parser reads methods, expression bodies, nested classes and fields, and fails an unbalanced brace`, `a handler the code parser cannot find fails the inventory`), `base.Close()` and object initializers (`base.Close() closes the form, and an object initializer runs the constructor`), baseline documents of schema version 1 (`workflow/tests/discovery-graph.test.ts`: `baseline documents of schema version 1 are a setup error that says to start a new thread`) and known labels (`workflow/tests/discovery-targets.test.ts`: `a reachable class's designer texts are known labels, a deferred class's are not`).

### The app's own source

`npm run inventory -- --out out/inventory/call-graph` (no capture runs, the committed `parity/inventory/scope.json`): exit 0, `Inventory: 69 classes (10 active, 42 reachable), controls observed 0/1982, interactions exercised 0/1053, tuples observed 0/250, unresolved 0`.

The figures below were printed from the two documents it wrote by this command:

```bash
node -e '
const fs = require("fs");
const d = "out/inventory/call-graph/";
const s = JSON.parse(fs.readFileSync(d + "source-inventory.json"));
const m = JSON.parse(fs.readFileSync(d + "coverage-manifest.json"));
console.log(JSON.stringify(s.totals));
console.log(JSON.stringify({ activeClasses: m.totals.activeClasses, reachableClasses: m.totals.reachableClasses, controls: m.totals.controls, interactions: m.totals.interactions }));
console.log("unsafe", m.interactions.filter((i) => i.status === "deferred" && i.reason.startsWith("unsafe: ")).length);
for (const id of ["frmCareer.tsbSave.Click", "frmCareer.mnuFileClose.Click", "frmCareer.cmdKarmaGained.Click"]) {
  const b = s.classes.flatMap((c) => c.interactions).find((i) => i.id === id);
  console.log(id, JSON.stringify({ opens: b.opens, prompts: b.prompts, effects: b.effects, reason: m.interactions.find((i) => i.id === id).reason ?? null }));
}
console.log("deferred", m.classes.filter((c) => c.scope === "deferred").map((c) => c.name).join(", "));
'
```

```
{"classes":69,"controls":2807,"interactions":1295}
{"activeClasses":10,"reachableClasses":42,"controls":{"active":1982,"observed":0,"windowless":425,"deferred":400},"interactions":{"active":1053,"exercised":0,"deferred":242}}
unsafe 93
frmCareer.tsbSave.Click {"opens":[],"prompts":false,"effects":["SaveFileDialog"],"reason":"unsafe: SaveFileDialog"}
frmCareer.mnuFileClose.Click {"opens":[],"prompts":false,"effects":["Close"],"reason":"unsafe: Close"}
frmCareer.cmdKarmaGained.Click {"opens":["frmExpense","frmSelectAttribute","frmSelectItem","frmSelectMentorSpirit","frmSelectNumber","frmSelectSide","frmSelectSkill","frmSelectSkillGroup","frmSelectSpell","frmSelectText","frmSelectWeaponCategory"],"prompts":true,"effects":[],"reason":null}
deferred frmAbout, frmCreateCyberwareSuite, frmCreatePACKSKit, frmDiceHits, frmExport, frmHistory, frmLifestyleNuyen, frmMetatype, frmOptions, frmPrintMultiple, frmSelectBP, frmSelectCyberwareSuite, frmSelectPACKSKit, frmSelectSetting, frmTest, frmUpdate, frmViewer
```

The scope file as it is on `master` fails the check. `git show master:parity/inventory/scope.json > out/inventory/scope-master.json`, then `npm run inventory -- --scope out/inventory/scope-master.json --out out/inventory/old-scope`: exit 3, with a `Setup error:` that begins `The scope file out/inventory/scope-master.json defers classes because no case opens them, but a binding of an active or reachable class opens them: frmSelectAttribute (opened by ContactControl.cmdDelete.Click), frmSelectItem (opened by ContactControl.cmdDelete.Click), …`. In the committed scope file the 42 reachable classes instead give the reason that they are reached from the bindings that open them.

### Unverified

- No capture run read the new manifest: whether the reachable dialogs' controls are observed when a plan opens them is not shown here.

## 2.2 Proofs by control type, menu proofs, handler targets and out of reach

Fixture-tested scope only: this task has no live run. Nothing below is live capture evidence, and the canonical executable was not launched.

### Commands

- `npm run workflow:typecheck`: exit 0, no output from `tsc`.
- `npm run openspec:validate`: exit 0, `Totals: 19 passed, 0 failed (19 items)`.
- `npm run workflow:test`, three runs, and one direct run of the test files:
  - Run 1 failed: `# tests 76`, `# pass 1`, `# fail 75`. The machine had almost no free virtual memory; each failing file is a test file whose process did not start, with `error: 'test failed'`, and the log holds `# fatal error: runtime: cannot allocate memory` (esbuild) and `# fatal error: out of memory allocating heap arena map`.
  - Run 2 failed the same way: 57 `not ok` lines, with `# Fatal process out of memory: Zone`, and was stopped before its totals.
  - `node --import tsx --test --test-concurrency=1 "workflow/tests/**/*.test.ts"`, still short of memory, failed: `# tests 721`, `# pass 627`, `# fail 94`. Every failure is a child process that ran out of memory (`git init` with `fatal: not enough memory for initialization`, lock holder and reader processes exiting with 2147483651, `openspec validate` exiting with 134 after the V8 heap report) or a test whose earlier step failed so; no test of the inventory or of discovery targets failed. The failing tests and their errors are listed below.
  - Run 3, once memory was free, on the same commits, passed: `# tests 753`, `# pass 753`, `# fail 0`.
- After a review showed that one `contextMenu` on a tree view could prove the items of many menus (below): a run of `inventory-manifest.test.ts`, `discovery-targets.test.ts` and `inventory-call-graph.test.ts` with the narrowed rule failed (`# tests 48`, `# pass 46`, `# fail 2`), because the call graph fixture's menu item had no designer text and so no action could name it:
  - `a menu the code assigns to tree nodes belongs to every tree view of the class, not one the code assigns to a control`: `error: 'an item of a node menu can be invoked'`.
  - `a dialog a provable, safe binding opens is reachable, and the unsafe bindings are deferred with their reason`: `Expected values to be strictly deep-equal`, with the expected entry `[ 'frmNotes', [ 'frmCareer.tsQualityNotes.Click' ] ]` missing from the actual value.

  The fixture item got its text (`&Notes`), and the three files passed (`# tests 48`, `# pass 48`, `# fail 0`). Then `npm run workflow:typecheck` (exit 0), `npm run openspec:validate` (`Totals: 19 passed, 0 failed (19 items)`) and `npm run workflow:test` (`# tests 754`, `# pass 754`, `# fail 0`) passed.
- After rebasing onto `master` with 3.1, `npm run workflow:typecheck` failed (`error TS2322`, `TS2741` and `TS2345` in `discovery-targets.test.ts` and `inventory-manifest.test.ts`): their fixtures lacked the inventory fields `dialogResult`, `dropDownStyle` and `closes`. With the fields added, with one `withoutAccelerators` and one `menusOf` for the proofs, the plan validator and the plan vocabulary, and with a drop-down list's `TextChanged` left out of reach (the inventory now records `DropDownStyle`), `npm run workflow:typecheck` (exit 0), `npm run openspec:validate` (`Totals: 19 passed, 0 failed (19 items)`) and `npm run workflow:test` (`# tests 768`, `# pass 768`, `# fail 0`) passed.

<details>
<summary>The 94 failures of the direct run (test, file, first line of its error)</summary>

  - `workflow/tests/check.test.ts` (workflow/tests/check.test.ts): `'test failed'`
  - `a second saver waits for a writer's lock instead of failing` (workflow/tests/checkpoint-database.test.ts): `'The lock holder exited with 2147483651 before it held the lock.'`
  - `a reader with a second saver reads a checkpoint database while a graph writes it, without an error and with every write committed` (workflow/tests/checkpoint-database.test.ts): `The reader exited with 2147483651 first: [] `
  - `workflow/tests/compose-workflow.test.ts` (workflow/tests/compose-workflow.test.ts): `'test failed'`
  - `with fix changes the fix commit holds the archived fix change beside Chummer/, and the working tree stays as it was` (workflow/tests/fix-promotion.test.ts): `openspec validate --archived failed (exit 134): <--- Last few GCs ---> `
  - `without fix changes the fix commit holds Chummer/ only` (workflow/tests/fix-promotion.test.ts): `Expected values to be strictly equal: `
  - `a promotion resumed after its commit takes the commit and archives nothing again` (workflow/tests/fix-promotion.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-kyM8XN init -q'`
  - `a fix that does not rebase onto the moved branch is not merged, nor the fix promoted after it` (workflow/tests/loop-graph.test.ts): `Expected values to be strictly equal: `
  - `a branch that moves while the fixes are merged is a setup error naming the integration branch, and the resumed thread merges onto its new tip` (workflow/tests/loop-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-p17cAL init -q'`
  - `a fast-forward refused for a local edit of a merged file is a setup error, and once the edit is committed the resumed thread merges each fix once` (workflow/tests/loop-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-mAproo init -q'`
  - `a widening worktree that cannot be removed at conclude is a setup error before the merges, and the resumed thread removes it and merges` (workflow/tests/loop-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-PUragu init -q'`
  - `a branch no worktree has checked out when the thread concludes is advanced by a ref update, and the checkout stays as it is` (workflow/tests/loop-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-4Ne0RJ init -q'`
  - `a thread that repairs and widens refuses a detached HEAD before the build and stores nothing; one without widening records it` (workflow/tests/loop-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-YChJTG init -q'`
  - `a loop paused while hypothesis jobs run: the jobs finish and are recorded, the next node is interrupted, and the challenges start after the unpause` (workflow/tests/loop-pause-workflow.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-X81eTG init -q'`
  - `a thread with a 60 min run budget paused for 90 min between two jobs: the second job starts, and only the jobs' model time is charged` (workflow/tests/loop-pause-workflow.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-KDzgja init -q'`
  - `a thread run without a loop records no pause and its elapsed time is the whole time` (workflow/tests/loop-pause-workflow.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-cbMwhR init -q'`
  - `after diagnosis, each confirmed cluster gets one attempt, side by side, and repair.json and the report list them` (workflow/tests/repair-graph.test.ts): `Expected values to be strictly equal: `
  - `a usage limit in a repair job waits and the attempt runs again` (workflow/tests/repair-graph.test.ts): `Expected values to be strictly equal: `
  - `a run killed during a narrow check resumes with a new attempt and does not diagnose again` (workflow/tests/repair-graph.test.ts): `The expression evaluated to a falsy value: `
  - `independent subtasks that add a file and a file inside the same path reject the attempt at stage patch before a build` (workflow/tests/repair-planned.test.ts): `Expected values to be strictly equal: `
  - `a join is written into a worktree with a folder replaced by a file and a file by a folder` (workflow/tests/repair-planned.test.ts): `Command failed: git -C %TEMP%\workflow-join-vSQaiN init -q -b main fatal: not enough memory for initialization`
  - `a subtask that also changed a link or a submodule it did not report is rejected at stage patch, not joined without it` (workflow/tests/repair-planned.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-4n3Df9 init -q'`
  - `a subtask whose changes differ from its answer, that declines or that fails ends the attempt, and no later wave starts` (workflow/tests/repair-planned.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-0xgZo8 init -q'`
  - `a subtask that commits in its worktree itself ends the run as infra, and nothing is joined or built` (workflow/tests/repair-planned.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-kENpOh init -q'`
  - `a plan that declines or breaks the rules rejects the attempt at stage model without a subtask` (workflow/tests/repair-planned.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-pigNt1 init -q'`
  - `a usage limit in a subtask parks the attempt with its records; the next one is numbered after it` (workflow/tests/repair-planned.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-5PEvNQ init -q'`
  - `a subtask the spent budget does not let start leaves the cluster out of budget, with the jobs so far archived and labelled` (workflow/tests/repair-planned.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-YpvRZu init -q'`
  - `a failed subtask is the attempt's end even when the spent budget kept another of its wave from starting` (workflow/tests/repair-planned.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-lqM5Qk init -q'`
  - `an interrupted planned attempt's stored plan and subtask records are listed, and the next attempt is numbered after it` (workflow/tests/repair-planned.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-Yd18ZG init -q'`
  - `the joined answer lists what the joined source changes, and a later subtask is told of every change it starts on` (workflow/tests/repair-planned.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-WhbnxR init -q'`
  - `a deadline that passed after the plan rejects the attempt at stage deadline before a subtask starts` (workflow/tests/repair-planned.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-r5iKwU init -q'`
  - `an interrupted attempt's stored record is listed and the next attempt gets the next number` (workflow/tests/repair-service.test.ts): `'git --git-dir=%TEMP%/workflow-snapshot-KXTwXz/.git worktree add --quiet --force -B workflow/wf-20261001T120000Z-bbce6b43/repair/d-0000000000000100/attempt-2 %TEMP%\workflow-repair-CkK9z6\\source ddb5a39fce19c9dcaf478307`
  - `an existing archive of the same attempt is a setup error` (workflow/tests/repair-service.test.ts): `The validation function is expected to return "true". Received false `
  - `a worktree git cannot remove and that stays registered ends the run after the attempt is archived, and a failing attempt keeps its own error` (workflow/tests/repair-service.test.ts): `The validation function is expected to return "true". Received false `
  - `two passed tries of different sizes: the smaller is selected, and the archive holds both in try-<k>/` (workflow/tests/repair-tries.test.ts): `'git --git-dir=%TEMP%/workflow-snapshot-i2B36H/.git worktree add --quiet --force -B workflow/wf-20261001T120000Z-874b60a3/repair/d-0000000000000100/attempt-1-try-1 %TEMP%\workflow-repair-bqHVA2\\source 72e1515ffbd5d45a85`
  - `a tie in changed lines goes to fewer files, and a full tie to the lower try number` (workflow/tests/repair-tries.test.ts): `'git --git-dir=%TEMP%/workflow-snapshot-MLdLB8/.git worktree add --quiet --force -B workflow/wf-20261001T120000Z-fea64c4f/repair/d-0000000000000100/attempt-1-try-1 %TEMP%\workflow-repair-T4sr3Y\\source 27e05476977ae0bf90`
  - `every try rejected: the attempt is rejected with each try's stage and reason, and a next attempt's prompt shows both patches` (workflow/tests/repair-tries.test.ts): `'git --git-dir=%TEMP%/workflow-snapshot-KzvVx5/.git rev-parse --path-format=absolute --git-common-dir failed: fatal: not enough memory for initialization'`
  - `a usage limit in one try parks the whole attempt; the finished try's job is charged, and the attempt starts again under a new number` (workflow/tests/repair-tries.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-WrK1O9 init -q'`
  - `a spent budget stops the tries that did not start: the attempt passes or is rejected by the try that ran` (workflow/tests/repair-tries.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-E07Xtu config user.email test@example.com'`
  - `an attempt of one try keeps the attempt's record and branch, and its archive holds try-1/` (workflow/tests/repair-tries.test.ts): `'git --git-dir=%TEMP%/workflow-snapshot-hbTWXO/.git worktree prune failed: fatal: not enough memory for initialization'`
  - `an interrupted attempt's stored try records are listed and the next attempt gets the next number` (workflow/tests/repair-tries.test.ts): `'git --git-dir=%TEMP%/workflow-snapshot-2kMEpk/.git worktree prune failed: fatal: not enough memory for initialization'`
  - `a cycle resumed after a holdout stopped before its run was created follows the exposure the ledger holds` (workflow/tests/tuning-cycle.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-QJnEpI init -q'`
  - `a cycle that meets an unstarted exposure on another version of its dataset runs both test runs on that version and with that exposure's agent choice` (workflow/tests/tuning-cycle.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-3cF9oa init -q'`
  - `a cycle without a better candidate ends no_improvement and changes nothing; an abstention ends the proposals` (workflow/tests/tuning-cycle.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-9lAxxJ init -q'`
  - `a run stored without a configuration is read as one of the code's prompt` (workflow/tests/tuning-eval-run.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-CixbBO init -q'`
  - `eval run takes the active configuration by default, the code's prompt with none, and a candidate only on development` (workflow/tests/tuning-eval-run.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-qcK2PP init -q'`
  - `a due automatic tuning freezes the next version of its dataset, activates a better candidate and ends with exit status 0` (workflow/tests/tuning-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-wfE1Dq init -q'`
  - `an automatic tuning without a better candidate ends no_improvement with exit status 0 and activates nothing` (workflow/tests/tuning-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-bZdzQu init -q'`
  - `an automatic tuning whose candidate is worse on the holdout ends rejected with exit status 1 and keeps the ledger's exposure` (workflow/tests/tuning-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-WB7IHP init -q'`
  - `an automatic tuning whose tune job fails ends failed with exit status 2` (workflow/tests/tuning-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-wBHqwL init -q'`
  - `tune auto stopped while its candidate's development run runs resumes that cycle without freezing or counting again` (workflow/tests/tuning-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-1hZVmP init -q'`
  - `tune auto stopped during its holdout run resumes at its holdout node: freeze, baseline and proposals do not run again` (workflow/tests/tuning-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-W7mEyw init -q'`
  - `tune cycle runs as a tuning thread under its cycle ID, from the baseline` (workflow/tests/tuning-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-FvNV07 init -q'`
  - `a tuning whose freeze stopped after it put its version in place continues on that version` (workflow/tests/tuning-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-RYH55b init -q'`
  - `a tuning whose recorded version another command froze meanwhile freezes the next version and does not run on the other's` (workflow/tests/tuning-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-f3ymMU init -q'`
  - `a tuning whose thread concluded before the tuning ended is ended by the next tune auto with its cycle's outcome, without running again` (workflow/tests/tuning-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-5buu9F init -q'`
  - `tune cycle --resume refuses the cycle ID of an automatic tuning that has not recorded its cycle yet` (workflow/tests/tuning-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-3wdm7c init -q'`
  - `a tuning continued after the profile changed keeps the settings it started with` (workflow/tests/tuning-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-hkBc3P init -q'`
  - `a tune auto after a killed one continues the tuning: the locks end with the process that held them` (workflow/tests/tuning-graph.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-f68d49 init -q'`
  - `the holdout opens only to a candidate that beat the active configuration on development, records each exposure first, and is limited` (workflow/tests/tuning-holdout.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-FZ7TJZ init -q'`
  - `a candidate no better on development than the active configuration is refused and the ledger is unchanged` (workflow/tests/tuning-holdout.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-SjBSgO init -q'`
  - `a killed holdout run keeps its exposure and resumes; activation is certified, refuses a worse candidate, and rollback restores the certificate` (workflow/tests/tuning-holdout.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-7VDGZy init -q'`
  - `rollback to an entry without a certificate removes the job kind's certificate` (workflow/tests/tuning-holdout.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-tY9KKZ init -q'`
  - `a held ledger lock stops the holdout, which writes nothing and leaves that lock alone; the lock is released after an exposure and after a refusal` (workflow/tests/tuning-holdout.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-e8FUUx init -q'`
  - `a proposal sees only the development run's samples and stores its candidate with its record` (workflow/tests/tuning-propose.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-nmRKep init -q'`
  - `a proposal equal to the measured configuration is invalid output; an abstention stores nothing` (workflow/tests/tuning-propose.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-lqXYx4 init -q'`
  - `a proposal from a test-partition run is a setup error and runs no job` (workflow/tests/tuning-propose.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-o50Lbz init -q'`
  - `tune add stores a person's configuration once and refuses anything but a configuration` (workflow/tests/tuning-propose.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-eP1CFf init -q'`
  - `an automatic tuning on folders inside the repository activates in a worktree on tuning/<cycle> and merges its files into the branch HEAD names` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-uDghEr init -q -b main fatal: not enough memory for initialization`
  - `a refused activation in a worktree still commits and merges the ledger's exposure, and ends rejected` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-ixs0tK init -q -b main fatal: not enough memory for initialization`
  - `a cycle in a worktree that changes nothing commits and merges nothing` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-A6TW27 init -q -b main fatal: not enough memory for initialization`
  - `a due tuning whose tuning folder has an uncommitted change is a setup error naming the folder that counts and starts nothing` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-D658b0 init -q -b main fatal: not enough memory for initialization`
  - `a due tuning on folders inside the repository with a detached HEAD is a setup error that counts nothing` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-l26AoJ init -q -b main fatal: not enough memory for initialization`
  - `a tuning folder git ignores is a setup error` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-diFRZs init -q -b main fatal: not enough memory for initialization`
  - `a tuning folder that is the repository itself is a setup error` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-VK56es init -q -b main fatal: not enough memory for initialization`
  - `a merge that conflicts is a setup error naming the branch; resumed after the branch is rebased, the tuning merges` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-48B50b init -q -b main fatal: not enough memory for initialization`
  - `a tuning stopped during its holdout run in a worktree resumes there and merges` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-Xo2YCu init -q -b main fatal: not enough memory for initialization`
  - `the tuning commands that change the tuning files in the checkout wait while an automatic tuning works on them in its worktree` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-y2NurT init -q -b main fatal: not enough memory for initialization`
  - `a cycle run by hand that reaches its holdout after an automatic tuning took the tuning files into its worktree is stopped before it writes the ledger` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-NpvCQR init -q -b main fatal: not enough memory for initialization`
  - `a stopped tuning whose worktree was removed meanwhile is a setup error, and writes nothing in its place` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-VtiaF7 init -q -b main fatal: not enough memory for initialization`
  - `a checkout made with core.autocrlf keeps its line endings: its status and fast-forward use the user's git configuration` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-N7Uefz init -q -b main fatal: not enough memory for initialization`
  - `a tuning commit the branch has the changes of already is still merged with a merge commit that carries the trailer, and its branch keeps the commit` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-7B65rf init -q -b main fatal: not enough memory for initialization`
  - `a commit whose message a hook rewrote without the trailer is a setup error, and nothing is merged` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-UXR5Td init -q -b main fatal: not enough memory for initialization`
  - `a merge commit whose message a hook rewrote without the trailer is a setup error, and the branch does not move` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-o1V1Ki init -q -b main fatal: not enough memory for initialization`
  - `a staged rename in the tuning folder is reported with the full paths of both files` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-YO2vWs init -q -b main fatal: not enough memory for initialization`
  - `tracked tuning files that an ignore pattern matches are not refused: git stages changes to tracked files` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-tBeGvp init -q -b main fatal: not enough memory for initialization`
  - `an automatic tuning with both folders outside the repository uses them in place and commits nothing` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-CqByu3 init -q -b main fatal: not enough memory for initialization`
  - `folders that lie outside the repository by name but link to folders inside it are inside: the cycle works in a worktree and merges` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-wGTq3R init -q -b main fatal: not enough memory for initialization`
  - `with only the tuning folder inside the repository, the certificate is written in place and the tuning files are merged` (workflow/tests/tuning-worktree.test.ts): `Command failed: git -C %TEMP%\workflow-tuning-repo-fRcmqG init -q -b main fatal: not enough memory for initialization`
  - `workflow/tests/widening-graph.test.ts` (workflow/tests/widening-graph.test.ts): `'test failed'`
  - `of an attempt with two passed tries only the selected one is widened and promoted, and widening.json and the report name it` (workflow/tests/widening-tries.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-cRL9e5 init -q'`
  - `a widening that rejects the selected try rolls back only that try, and the unselected try is never widened` (workflow/tests/widening-tries.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-3EY6Ot init -q'`
  - `a widening prepared before widenings named their try names it from the archive when it ends` (workflow/tests/widening-tries.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-9Al3Em init -q'`
  - `an archive whose top level is not its selected try's is a setup error for widening` (workflow/tests/widening-tries.test.ts): `'Command failed: git -C %TEMP%\workflow-snapshot-tqpDUZ init -q'`

</details>

### Evidence by the task's line

| Evidence | Test |
|---|---|
| A context menu on a button with its own `Click` | `workflow/tests/inventory-manifest.test.ts`: `a context menu on a button with its own click proves the menu's opening and the item's click, never the button's click` |
| A check box toggle proving `CheckedChanged` | `workflow/tests/inventory-manifest.test.ts`: `a check box toggle proves its click and its checked change, a button click only its click` |
| A label's `Click` and a main menu item out of reach | `workflow/tests/discovery-targets.test.ts`: `a label's click, a main menu item, a nested menu item, a member's and a class's own events are out of reach by event and type` (counted under `Click` with `Label` and `ToolStripMenuItem`, in no target) |
| A target for a karma button | `workflow/tests/discovery-targets.test.ts`: `a karma button's click is a target of its handler, with every control that handler handles and the page that holds them` (`frmCareer#cmdImproveBOD_Click`, two buttons, page `tabAttributes`) |
| A target for a node menu item | `workflow/tests/discovery-targets.test.ts`: `a node menu's item and opening are targets on the pages every tree that opens the menu shares; a designer menu's on its control's page` |

Further tests: `a context menu on a tree proves its node menu's item of that text, and an item no menu of the control holds proves nothing` (accelerator ampersands are left out of the comparison), `a text that items of two of a tree's menus have proves nothing, since the action does not record which menu opened` (which also shows that such an item is provable only where a control's menus name it once), `a drop-down list's text change is out of reach, since it takes no setValue; an editable combo box's is a target`, `a provable binding the registry proved is covered, and its handler's target keeps the rest` and `deferred classes and events are no targets, and exercised bindings are none`.

### The app's own source

`npm run inventory -- --out out/inventory/t22` (no capture runs, the committed `parity/inventory/scope.json`): exit 0, `Inventory: 69 classes (10 active, 42 reachable), controls observed 0/1982, interactions exercised 0/1053, tuples observed 0/250, unresolved 0`.

`computeTargets` over the two documents it wrote, with no registry proofs (a script in the ignored `out/` folder that reads them and prints the figures):

```
targets 698 {"handler":598,"controls":95,"selection":5}
handler bindings 713
outOfReach total 335
by event [{"event":"Click","count":139},{"event":"DoubleClick","count":26},{"event":"DragOver","count":11},{"event":"DropDown","count":6},{"event":"DropDownOpening","count":12},{"event":"KeyDown","count":36},{"event":"KeyUp","count":10},{"event":"MouseDown","count":45},{"event":"Opening","count":38}]
by type [{"type":"ComboBox","count":7},{"type":"ContextMenuStrip","count":38},{"type":"ListBox","count":17},{"type":"ListView","count":5},{"type":"PictureBox","count":7},{"type":"TextBox","count":22},{"type":"ToolStripMenuItem","count":159},{"type":"TreeView","count":73}]
```

(events and types counted fewer than five times are left out of the two lists, not of the total). The karma button target `frmCareer#cmdImproveBOD_Click` holds `frmCareer.cmdImproveBOD.Click` on the page `tabCharacterTabs/tabCommon`; the node menu item target `frmCareer#tsAddArmorGear_Click` holds `frmCareer.tsAddArmorGear.Click` (`A&dd Gear`) on the pages `tabStreetGear/tabArmor`.

Item texts repeat across the menus the code gives tree nodes, and each tree view of a character form gets all of them: 99 of the app's 207 menu bindings (the items named `Notes` among them, and the `Opening` of menus all of whose item texts repeat) can be attributed by no `contextMenu` action and are counted out of reach. A second script over the same inventory counted them (`menu bindings 207 never attributable 99`).

### Unverified

- No capture run proved a context menu or check box binding: the menu and type-dependent proofs are shown on fixture trees and coverage only.
- No discovery thread ran with the new targets; whether plans reach a handler target is not shown here.
- The rank and scenario prompts describe control and tab selection targets. They do not describe handler targets, nor that an action proves a binding only when a capture that shows its control comes before it, with nothing but `wait` and `waitFor` between.

## 3.1 Plan actions, their validation and the prompts

Fixture-tested scope only: this task has no live run. Nothing below is live capture evidence, and the canonical executable was not launched.

### Commands

- `npm run workflow:typecheck`: exit 0, no output from `tsc`.
- `npm run openspec:validate`: exit 0, `Totals: 19 passed, 0 failed (19 items)`.
- The workflow tests, eight runs before the branch was rebased onto `master` with 1.1, and the runs after it below. Runs 1 to 4 and run 7 used `npm run workflow:test`. While they ran, another process on the machine held almost all of its commit memory (3 082 MB free of 117 546 MB), and `git` and test processes failed to start. Runs 5, 6 and 8 ran the same test files two at a time: `node --import tsx --test --test-concurrency=2 "workflow/tests/**/*.test.ts"`.
  - Run 1 failed: `# tests 595`, `# pass 514`, `# fail 81`. Its log has `fatal: not enough memory for initialization` 25 times and `spawnSync git UNKNOWN` 5 times. Some test files ended with exit codes 2147483651, 3221226505, 134 and 1. The first failures:

    ```
    not ok 26 - no check capture runs when no cluster has predictions; diagnosis.json is still written
      location: 'workflow\\tests\\check.test.ts:1:9113'
      error: |-
        Expected values to be strictly equal:

        3 !== 1
    not ok 10 - workflow\\tests\\diagnosis-graph.test.ts
      exitCode: 2147483651
      error: 'test failed'
    ```

    Every failing test of the run:

    ```
    no check capture runs when no cluster has predictions; diagnosis.json is still written
    workflow\\tests\\diagnosis-graph.test.ts
    the repair starts from the confirmed hypothesis when the first was refuted
    an abstaining hypothesis gets no challenge and no label; the other decides the cluster
    a cluster whose every hypothesis abstained is abstained and not checked
    a failed hypothesis fails its cluster: the other hypothesis is not challenged
    a run killed during a hypothesis's challenge resumes it alone, and the labels stay per hypothesis
    a record a killed run stored before its hypothesis was checkpointed gets the label of the hypothesis it names
    two plans with the same fixture case and actions run side by side and the second is a duplicate
    a rank answer that leaves a target out fails the rank job and no scenario job runs
    a usage limit is waited out and the job runs again with both attempts recorded
    start runs a new thread to its conclusion and refuses an ID that already has a thread
    gold comes from the earliest covering benchmark item, else from a correct review verdict
    a benchmark item gives gold only to records whose snapshot is its base
    versions are added, never changed, and a changed copy is refused on load
    a freeze announces the version it chose under a lock, so no other freeze of the name takes that version meanwhile
    a scenario that did not execute gives its rank no gold about its target
    an eval run on a scenario dataset scores valid and reached and records its samples as eval-run records
    a usage limit waits and grades again; infra and a changed context are setup errors
    a record whose context is gone is logged and left ungraded, and the others are graded
    a challenge that names no hypothesis is not graded
    workflow\\tests\\eval-labels.test.ts
    an eval run scores every sample of the partition, records each job and writes a summary
    a stopped run resumes only its missing samples with the settings it started with
    a resumed run keeps the records of its earlier attempts, an infra failure included
    the real CLI creates, validates and archives a fix change in a staging root
    the CLI's archived validation fails on an archived fix change with an open task and names the change
    a thread with fix changes ranks the repository's archived fixes into the hypothesis and records its prompt version
    with fix changes the fix commit holds the archived fix change beside Chummer/, and the working tree stays as it was
    without fix changes the fix commit holds Chummer/ only
    a promotion resumed after its commit takes the commit and archives nothing again
    a passed attempt without its draft cannot be promoted with fix changes
    each commit is rebased onto the branch's tip and merged with a merge commit, and the checked-out branch is fast-forwarded
    a commit that does not rebase cleanly is not merged, nor any after it
    a rebase that fails without a conflict is an error, not a conflict, and leaves no rebase behind
    a branch no worktree has checked out is moved by compare-and-swap, and one that moved meanwhile is a setup error
    a fast-forward git refuses for local changes is a setup error naming the integration branch, and the branch stays
    the checked-out branch's files are written with the repository's line-ending settings when it is fast-forwarded
    headBranch names the checked-out branch, or none when HEAD is detached
    a worktree is found by its folder whether the folder is named by its long or its 8.3 short name
    a worktree git refuses to remove and that stays registered is an error with git's message, and one whose folder could be deleted is not
    fixes made on a source that held uncommitted edits are not merged into a branch that lacks the edits, and are once it has them
    children report their status with prefixed output, on either resource
    workflow\\tests\\inventory-command.test.ts
    workflow\\tests\\inventory-scope.test.ts
    workflow\\tests\\inventory-source.test.ts
    workflow\\tests\\loop-activity.test.ts
    workflow\\tests\\loop-driver.test.ts
    a cluster rejected at its narrow check gets a second attempt that sees the first, and is fixed by it
    a cluster whose widening was rejected gets a next attempt, and both widenings are kept
    a next attempt stops with a setup error when an earlier attempt's archive lost its patch
    a second attempt is widened on the source promoted in the first round
    an execution failure, the attempt limit and the spent budget end a cluster's attempts
    a next attempt refused at the run budget keeps the rejection it followed
    every run that triaged concludes, whichever stage ends it
    a run killed during a next attempt resumes it without repeating the first
    a thread stored without the attempt limit and its start concludes with one attempt and no elapsed time
    a loop paused while hypothesis jobs run: the jobs finish and are recorded, the next node is interrupted, and the challenges start after the unpause
    a thread run without a loop records no pause and its elapsed time is the whole time
    after diagnosis, each confirmed cluster gets one attempt, side by side, and repair.json and the report list them
    refuted clusters get no attempt
    --no-repair and --only end the run before repair
    a rejected attempt leaves the exit status to the compare; a failed repair job or a lost narrow check makes it 2
    a usage limit in a repair job waits and the attempt runs again
    a run killed during a narrow check resumes with a new attempt and does not diagnose again
    workflow\\tests\\repair-patch.test.ts
    prepare starts a repair for each confirmed cluster only
    a passed attempt edits only its own worktree, is built and checked narrowly, archived, and its record labelled
    each stage rejects an attempt with its reason, and the steps after it do not run
    two passed tries of different sizes: the smaller is selected, and the archive holds both in try-<k>/
    the evidence route serves only the crops the manifest lists
    workflow\\tests\\suite.test.ts
    workflow\\tests\\thread-comparison.test.ts
    workflow\\tests\\tuning-auto.test.ts
    a cycle activates a candidate that beat the active configuration on development and is not worse on the holdout
    a cycle stopped after its activation and resumed after a rollback does not activate again
    diagnosis prompts and records the hypothesis with its active configuration and the challenge with the code's prompt
    a thread whose stored configuration went stale stops at its job with a setup error
    workflow\\tests\\tuning-holdout.test.ts
    workflow\\tests\\widening-branch.test.ts
    workflow\\tests\\widening-graph.test.ts
    ```
  - Run 2 failed: `# tests 746`, `# pass 741`, `# fail 5`. One failure came from this change: the source inventory test expected the designer controls without the two new fields.

    ```
    not ok 346 - a designer file gives its controls, containment, strings and bindings with their handlers
      location: 'workflow\\tests\\inventory-source.test.ts:50:372'
      error: |-
        Expected values to be strictly deep-equal:
        + actual - expected

          {
            contextMenu: 'cmsSkill',
        +   dialogResult: null,
        +   dropDownStyle: null,
            line: 29,
            name: 'cmdAdd',
            parent: 'panSkills',
            tag: 'Button_AddSkill',
            text: 'Add "Skill"',
    ```

    The expectation was updated. The other four failed because `git` could not start:

    ```
    not ok 116 - a thread stopped by a setup error resumes without running its finished jobs again
      error: 'Command failed: git -C <temp>\\discovery-repo-t7WY7M init -q'
    not ok 229 - a rebase that fails without a conflict is an error, not a conflict, and leaves no rebase behind
        SetupError: git --git-dir=<temp>/workflow-integration-f7pXUU/.git rev-parse 34997c8b832448bc77bf8141cdad82b54ec151a8^ failed: fatal: not enough memory for initialization
    not ok 557 - the flow after a verdict skips records the page cannot show
      error: |-
        Expected values to be strictly equal:

        3 !== 1
    not ok 558 - a verdict is stored with the reviewer and leads to the next queued record; an invalid verdict and an unknown record write nothing
      error: 'Command failed: git -C <temp>\\workflow-snapshot-uie2J0 init -q'
    ```
  - Run 3 failed: `npm` exited with 127 after the test `an unreadable or invalid case file is a setup error` (`ok 19`). The log stops there and has no totals.
  - Run 4 failed: `# tests 372`, `# pass 295`, `# fail 77`. Its log has `fatal: not enough memory for initialization` 19 times, `spawnSync git ENOMEM` once and `spawnSync git UNKNOWN` twice. Some test files ended with exit codes 2147483651, 3221226505 and 134. For example:

    ```
    not ok 62 - the snapshot copies the working tree's source and data without history, ignored or deleted files
      location: 'workflow\\tests\\context.test.ts:1:917'
      error: |-
        git rev-parse HEAD failed: Command failed: git -C <temp>\workflow-snapshot-2CuFyK rev-parse HEAD
        fatal: not enough memory for initialization
    ```

    Every failing test of the run:

    ```
    two clusters are checked in one capture with the union of cases and captures; records get the label
    a check run with execution failures leaves predictions not observed, is reported apart and gives status 2
    no check capture runs when no cluster has predictions; diagnosis.json is still written
    a failed cluster makes the exit status 2 and is reported with its failure
    a reader with a second saver reads a checkpoint database while a graph writes it, without an error and with every write committed
    workflow\\tests\\compose-workflow.test.ts
    the snapshot copies the working tree's source and data without history, ignored or deleted files
    the compiled-source identity of the working tree equals the snapshot's; a data or language file does not change it, a source file does
    the class library under Core/ is compiled source: the snapshot copies it and an edit changes the compiled identity
    the candidate build records the compiled source it started from, only when it ran and succeeded
    hypotheses fan out per cluster, and challenges start once every hypothesis finished
    an abstaining cluster gets no challenge
    two hypotheses run side by side, each is challenged and judged; one confirmed makes the cluster confirmed
    every hypothesis refuted refutes the cluster
    the repair starts from the confirmed hypothesis when the first was refuted
    workflow\\tests\\discovery-graph.test.ts
    start runs a new thread to its conclusion and refuses an ID that already has a thread
    resume continues an unfinished thread without running its finished jobs again and refuses a finished or absent thread
    read returns a finished thread's conclusion without running anything and refuses an absent thread
    workflow\\tests\\eval-certificate.test.ts
    workflow\\tests\\eval-dataset.test.ts
    workflow\\tests\\eval-discovery.test.ts
    workflow\\tests\\eval-grader.test.ts
    workflow\\tests\\eval-labels.test.ts
    an eval run scores every sample of the partition, records each job and writes a summary
    a context frozen from a thread with fix changes is run without its priors, so the run measures the prompt version it records
    a stopped run resumes only its missing samples with the settings it started with
    a resumed run keeps the records of its earlier attempts, an infra failure included
    a scratch copy that cannot be removed fails the sample after its record is stored
    a run whose sample names an item the dataset lacks fails with a setup error
    the real CLI creates, validates and archives a fix change in a staging root
    the CLI's archived validation fails on an archived fix change with an open task and names the change
    workflow\\tests\\fix-priors.test.ts
    workflow\\tests\\fix-promotion.test.ts
    each commit is rebased onto the branch's tip and merged with a merge commit, and the checked-out branch is fast-forwarded
    a commit that does not rebase cleanly is not merged, nor any after it
    a rebase that fails without a conflict is an error, not a conflict, and leaves no rebase behind
    a branch no worktree has checked out is moved by compare-and-swap, and one that moved meanwhile is a setup error
    a fast-forward git refuses for local changes is a setup error naming the integration branch, and the branch stays
    the checked-out branch's files are written with the repository's line-ending settings when it is fast-forwarded
    workflow\\tests\\graph-ended.test.ts
    workflow\\tests\\graph.test.ts
    children report their status with prefixed output, on either resource
    workflow\\tests\\inventory-call-graph.test.ts
    workflow\\tests\\inventory-command.test.ts
    workflow\\tests\\inventory-manifest.test.ts
    workflow\\tests\\inventory-scope.test.ts
    workflow\\tests\\inventory-source.test.ts
    a desktop request waits for the session's desktop lock; a query does not
    stopping the run cancels the request: the agent kills it and stops the apps started from the working folder
    workflow\\tests\\lanes.test.ts
    workflow\\tests\\loop-control.test.ts
    workflow\\tests\\loop-driver.test.ts
    a cluster rejected at its narrow check gets a second attempt that sees the first, and is fixed by it
    workflow\\tests\\loop-pause-workflow.test.ts
    refuted clusters get no attempt
    workflow\\tests\\repair-patch.test.ts
    workflow\\tests\\repair-planned.test.ts
    workflow\\tests\\repair-service.test.ts
    workflow\\tests\\repair-tries.test.ts
    workflow\\tests\\review-page.test.ts
    workflow\\tests\\rider-dispatch.test.ts
    workflow\\tests\\steps.test.ts
    workflow\\tests\\suite.test.ts
    workflow\\tests\\thread-traces.test.ts
    workflow\\tests\\triage.test.ts
    workflow\\tests\\tuning-auto.test.ts
    workflow\\tests\\tuning-cycle.test.ts
    workflow\\tests\\tuning-dispatch.test.ts
    workflow\\tests\\tuning-graph.test.ts
    workflow\\tests\\tuning-prompts.test.ts
    a proposal sees only the development run's samples and stores its candidate with its record
    a proposal from a test-partition run is a setup error and runs no job
    tune add stores a person's configuration once and refuses anything but a configuration
    workflow\\tests\\tuning-worktree.test.ts
    workflow\\tests\\widening-attribution.test.ts
    workflow\\tests\\widening-graph.test.ts
    ```
  - Run 5, with the prompts, passed: `# tests 755`, `# pass 755`, `# fail 0`.
  - Run 6, after the review fixes, passed: `# tests 757`, `# pass 757`, `# fail 0`.
  - Run 7, after the changes for focus and check state events, context menu item texts and a conditional `DialogResult`, failed: `# tests 285`, `# pass 202`, `# fail 83`. Another process again held almost all of the commit memory (2 221 MB free of 117 546 MB after the run). Its log has `fatal: not enough memory for initialization` 13 times and `spawnSync git UNKNOWN` 10 times, and test files ended with exit codes 1, 134, 2147483651, 3221225725, 3221225773, 3221226505. For example:

    ```
    not ok 50 - the snapshot copies the working tree's source and data without history, ignored or deleted files
      location: 'workflow\\tests\\context.test.ts:1:917'
      error: 'Command failed: git -C <temp>\\workflow-snapshot-cMLWj8 init -q'
    ```

    Every failing test of the run:

    ```
    workflow\\tests\\check.test.ts
    workflow\\tests\\checkpoint-database.test.ts
    workflow\\tests\\checkpointed-thread.test.ts
    workflow\\tests\\compose-workflow.test.ts
    the snapshot copies the working tree's source and data without history, ignored or deleted files
    the compiled-source identity of the working tree equals the snapshot's; a data or language file does not change it, a source file does
    the class library under Core/ is compiled source: the snapshot copies it and an edit changes the compiled identity
    the candidate build records the compiled source it started from, only when it ran and succeeded
    hypotheses fan out per cluster, and challenges start once every hypothesis finished
    two hypotheses run side by side, each is challenged and judged; one confirmed makes the cluster confirmed
    every hypothesis refuted refutes the cluster
    workflow\\tests\\discovery-graph.test.ts
    workflow\\tests\\discovery-plans.test.ts
    workflow\\tests\\discovery-runner.test.ts
    workflow\\tests\\discovery-targets.test.ts
    workflow\\tests\\eval-certificate.test.ts
    workflow\\tests\\eval-dataset.test.ts
    workflow\\tests\\eval-discovery.test.ts
    the grader grades every answer in a scratch copy of its context and stores the score and its own record
    a score outside 0 to 1 is invalid output: recorded, no label, exit status 2
    a usage limit waits and grades again; infra and a changed context are setup errors
    a record whose context is gone is logged and left ungraded, and the others are graded
    workflow\\tests\\eval-labels.test.ts
    workflow\\tests\\eval-run.test.ts
    workflow\\tests\\fix-changes.test.ts
    workflow\\tests\\fix-priors.test.ts
    workflow\\tests\\fix-promotion.test.ts
    each commit is rebased onto the branch's tip and merged with a merge commit, and the checked-out branch is fast-forwarded
    a commit that does not rebase cleanly is not merged, nor any after it
    a rebase that fails without a conflict is an error, not a conflict, and leaves no rebase behind
    a branch no worktree has checked out is moved by compare-and-swap, and one that moved meanwhile is a setup error
    a fast-forward git refuses for local changes is a setup error naming the integration branch, and the branch stays
    the checked-out branch's files are written with the repository's line-ending settings when it is fast-forwarded
    headBranch names the checked-out branch, or none when HEAD is detached
    a worktree is found by its folder whether the folder is named by its long or its 8.3 short name
    a worktree git refuses to remove and that stays registered is an error with git's message, and one whose folder could be deleted is not
    fixes made on a source that held uncommitted edits are not merged into a branch that lacks the edits, and are once it has them
    a fix whose change the branch has already gets a merge commit of its own, and is not merged twice
    a resumed merge checks the source edits against the last fix merged before, which may have changed an edited file itself
    a fix the branch holds in its history already still gets a merge commit with two parents that records it
    workflow\\tests\\graph-ended.test.ts
    workflow\\tests\\graph.test.ts
    workflow\\tests\\inventory-call-graph.test.ts
    workflow\\tests\\inventory-command.test.ts
    workflow\\tests\\inventory-manifest.test.ts
    workflow\\tests\\inventory-scope.test.ts
    workflow\\tests\\inventory-service.test.ts
    workflow\\tests\\inventory-source.test.ts
    a desktop request waits for the session's desktop lock; a query does not
    stopping the run cancels the request: the agent kills it and stops the apps started from the working folder
    workflow\\tests\\lanes.test.ts
    workflow\\tests\\loop-activity.test.ts
    workflow\\tests\\loop-graph.test.ts
    workflow\\tests\\loop-rules.test.ts
    workflow\\tests\\loop-service.test.ts
    workflow\\tests\\options.test.ts
    workflow\\tests\\rename-with-retry.test.ts
    workflow\\tests\\repair-graph.test.ts
    workflow\\tests\\repair-patch.test.ts
    workflow\\tests\\repair-planned.test.ts
    workflow\\tests\\repair-service.test.ts
    workflow\\tests\\repair-tries.test.ts
    workflow\\tests\\review-page.test.ts
    workflow\\tests\\rider-dispatch.test.ts
    workflow\\tests\\steps.test.ts
    workflow\\tests\\suite.test.ts
    workflow\\tests\\thread-discovery.test.ts
    workflow\\tests\\thread-traces.test.ts
    workflow\\tests\\triage.test.ts
    workflow\\tests\\tuning-auto.test.ts
    workflow\\tests\\tuning-cycle.test.ts
    workflow\\tests\\tuning-dispatch.test.ts
    workflow\\tests\\tuning-eval-run.test.ts
    workflow\\tests\\tuning-graph.test.ts
    workflow\\tests\\tuning-holdout.test.ts
    workflow\\tests\\tuning-prompts.test.ts
    workflow\\tests\\tuning-propose.test.ts
    workflow\\tests\\tuning-worktree.test.ts
    workflow\\tests\\validation.test.ts
    workflow\\tests\\widening-attribution.test.ts
    workflow\\tests\\widening-branch.test.ts
    workflow\\tests\\widening-graph.test.ts
    workflow\\tests\\widening-tries.test.ts
    ```
  - Run 8, of the same source as run 7, passed: `# tests 758`, `# pass 758`, `# fail 0`.
- After the rebase onto `master` with 1.1 (the capture runner and case file schema then have `answerMessageBox` and radio buttons), and with `selectItem` also raising `DropDown` and `DropDownClosed`:
  - `npm run workflow:typecheck`: exit 0.
  - Run 9, `node --import tsx --test --test-concurrency=1 "workflow/tests/**/*.test.ts"`, failed: `# tests 759`, `# pass 743`, `# fail 16`. The other process still held almost all of the commit memory (between 164 MB and 1 287 MB free of 117 546 MB around the run), and the log has `fatal: not enough memory for initialization` 13 times. For example:

    ```
    not ok 693 - a tuning stopped during its holdout run in a worktree resumes there and merges
      SetupError: git --git-dir=<temp>/workflow-tuning-repo-20tkkJ/.git worktree add --quiet --force --no-checkout -B tuning/tc-20261002T090000Z-1447fe84 <temp>\workflow-tuning-repo-20tkkJ\out\evals\tuning\cycles\tc-20261002T090000Z-1447fe84\worktree 6c4d6de124f8a9cb59d378268d0943f102a290e7 failed: fatal: not enough memory for initialization
    not ok 735 - passed attempts are widened one after the other through the levels and promoted as commits on the accepted branch
      3 !== 1
    ```

    Every failing test of the run:

    ```
    a tuning stopped during its holdout run in a worktree resumes there and merges
    a commit whose message a hook rewrote without the trailer is a setup error, and nothing is merged
    a merge commit whose message a hook rewrote without the trailer is a setup error, and the branch does not move
    a staged rename in the tuning folder is reported with the full paths of both files
    tracked tuning files that an ignore pattern matches are not refused: git stages changes to tracked files
    an automatic tuning with both folders outside the repository uses them in place and commits nothing
    folders that lie outside the repository by name but link to folders inside it are inside: the cycle works in a worktree and merges
    with only the tuning folder inside the repository, the certificate is written in place and the tuning files are merged
    passed attempts are widened one after the other through the levels and promoted as commits on the accepted branch
    a run killed during a level stops inside the widen stage and resumes there
    a run killed after the promotion's commit resumes without a second commit
    candidate runs with execution failures are no baseline, while valid ones are
    a widened source that stages the accepted tree is rejected at stage promote and the next cluster is widened
    a rollback does not need the accepted branch, which a user may have deleted
    level and baseline captures stop when an input of the thread changed since it started
    a level run that covered a case that was not selected is a setup error
    ```
  - Run 10, of the same command and source as run 9, failed: `# tests 759`, `# pass 758`, `# fail 1`. Its log has no memory message. The failure:

    ```
    not ok 749 - a widened source that stages the accepted tree is rejected at stage promote and the next cluster is widened
      location: 'workflow\\tests\\widening-graph.test.ts:4:14711'
      Expected values to be strictly equal:
      3 !== 1
      at workflow\tests\widening-graph.test.ts:345:3
    ```

  - Run 11, that test file alone (`node --import tsx --test --test-concurrency=1 workflow/tests/widening-graph.test.ts`), passed: `# tests 18`, `# pass 18`, `# fail 0`.
  - Run 12, `node --import tsx --test --test-concurrency=1 "workflow/tests/**/*.test.ts"` again, failed: `# tests 702`, `# pass 593`, `# fail 109`. Its log has `fatal: not enough memory for initialization` 58 times. For example:

    ```
    error: 'git --git-dir=<temp>/workflow-integration-3JOvBN/.git for-each-ref --format=%(objectname) refs/heads/main failed: fatal: not enough memory for initialization'
    ```

    Every failing test of the run:

    ```
    two clusters are checked in one capture with the union of cases and captures; records get the label
    a check run with execution failures leaves predictions not observed, is reported apart and gives status 2
    no check capture runs when no cluster has predictions; diagnosis.json is still written
    a failed cluster makes the exit status 2 and is reported with its failure
    a reader with a second saver reads a checkpoint database while a graph writes it, without an error and with every write committed
    a challenge that names no hypothesis is not graded
    benchmark add writes a replayable item from git and the thread's triage
    a patch does not depend on the machine's diff configuration
    benchmark add refuses an unknown cluster, commit or mechanism, a merge and an empty patch, and writes nothing
    benchmark check names an item whose patch git no longer gives or whose commit is missing
    hindsight grades the answers before the earliest fix of their cluster, and nothing after it
    hindsight leaves an answer ungraded when its snapshot is not the fix's parent in the files the fix touches
    a challenge record names the hypothesis it challenged; a record without one has none
    an eval run scores every sample of the partition, records each job and writes a summary
    a context frozen from a thread with fix changes is run without its priors, so the run measures the prompt version it records
    a stopped run resumes only its missing samples with the settings it started with
    a resumed run keeps the records of its earlier attempts, an infra failure included
    a scratch copy that cannot be removed fails the sample after its record is stored
    a run whose sample names an item the dataset lacks fails with a setup error
    a challenge run scores the challenger's verdict on each item's hypothesis
    a thread with fix changes ranks the repository's archived fixes into the hypothesis and records its prompt version
    with fix changes the fix commit holds the archived fix change beside Chummer/, and the working tree stays as it was
    without fix changes the fix commit holds Chummer/ only
    a promotion resumed after its commit takes the commit and archives nothing again
    fixes made on a source that held uncommitted edits are not merged into a branch that lacks the edits, and are once it has them
    a fix whose change the branch has already gets a merge commit of its own, and is not merged twice
    a resumed merge checks the source edits against the last fix merged before, which may have changed an edited file itself
    a fix the branch holds in its history already still gets a merge commit with two parents that records it
    a source that captured a checkout git converts holds no edit, and its fixes are merged as the branch's own commits hold their files
    a converted source's real edit still keeps its fixes from a branch that lacks it
    a source's edits are read against the commit it was captured on, so a file the branch changed meanwhile is no edit
    a converted fix follows a file the branch renamed while the thread ran
    a converted fix that conflicts leaves its branch at the fix commit
    replayed files are named literally, staged whatever core.safecrlf says, and keep the fix's file modes
    a temporary folder that cannot be removed is named and keeps neither the merge worktree nor the result
    workflow\\tests\\graph-ended.test.ts
    workflow\\tests\\graph.test.ts
    apps that run from a folder are stopped and others are left alone
    workflow\\tests\\inventory-call-graph.test.ts
    a run's observations count once its candidate is the one built from the recorded source
    with runs an unrecorded or changed source is a setup error; without runs no build is needed
    a loop's tuning gets a line per task of the tuning graph, and loop.json lists the threads and the tuning in order with their reasons
    a cluster whose widening was rejected gets a next attempt, and both widenings are kept
    a second attempt is widened on the source promoted in the first round
    an execution failure, the attempt limit and the spent budget end a cluster's attempts
    a next attempt refused at the run budget keeps the rejection it followed
    a fix that does not rebase onto the moved branch is not merged, nor the fix promoted after it
    a branch that moves while the fixes are merged is a setup error naming the integration branch, and the resumed thread merges onto its new tip
    a fast-forward refused for a local edit of a merged file is a setup error, and once the edit is committed the resumed thread merges each fix once
    a widening worktree that cannot be removed at conclude is a setup error before the merges, and the resumed thread removes it and merges
    a branch no worktree has checked out when the thread concludes is advanced by a ref update, and the checkout stays as it is
    a thread that repairs and widens refuses a detached HEAD before the build and stores nothing; one without widening records it
    a loop paused while hypothesis jobs run: the jobs finish and are recorded, the next node is interrupted, and the challenges start after the unpause
    a thread with a 60 min run budget paused for 90 min between two jobs: the second job starts, and only the jobs' model time is charged
    a thread run without a loop records no pause and its elapsed time is the whole time
    after diagnosis, each confirmed cluster gets one attempt, side by side, and repair.json and the report list them
    refuted clusters get no attempt
    --no-repair and --only end the run before repair
    a rejected attempt leaves the exit status to the compare; a failed repair job or a lost narrow check makes it 2
    a usage limit in a repair job waits and the attempt runs again
    a run killed during a narrow check resumes with a new attempt and does not diagnose again
    the workspace is a copy of the context and a worktree on the attempt's branch in a scratch folder
    the patch lists added, modified and deleted files with a diff that parses like a benchmark patch
    an unchanged worktree makes no commit and an empty patch, ignored files are no change, and a NUL byte marks a file as binary
    a change of only a file's mode is a patch with no content change that the guard rejects
    independent subtasks run together, a blocked one starts on their changes, and the joined patch is built, checked, archived and drafted
    a subtask that changed a file of another it does not wait for rejects the attempt at stage patch before a build
    independent subtasks that add a file and a file inside the same path reject the attempt at stage patch before a build
    a join is written into a worktree with a folder replaced by a file and a file by a folder
    a subtask that also changed a link or a submodule it did not report is rejected at stage patch, not joined without it
    a subtask whose changes differ from its answer, that declines or that fails ends the attempt, and no later wave starts
    a subtask that commits in its worktree itself ends the run as infra, and nothing is joined or built
    a plan that declines or breaks the rules rejects the attempt at stage model without a subtask
    a usage limit in a subtask parks the attempt with its records; the next one is numbered after it
    a subtask the spent budget does not let start leaves the cluster out of budget, with the jobs so far archived and labelled
    a failed subtask is the attempt's end even when the spent budget kept another of its wave from starting
    an interrupted planned attempt's stored plan and subtask records are listed, and the next attempt is numbered after it
    the joined answer lists what the joined source changes, and a later subtask is told of every change it starts on
    a deadline that passed after the plan rejects the attempt at stage deadline before a subtask starts
    a subtask's worktree git cannot remove and that stays registered ends the run
    each try of a planned attempt plans and implements in its own worktrees, and the selected try's draft is the attempt's
    prepare starts a repair for each confirmed cluster only
    a passed attempt edits only its own worktree, is built and checked narrowly, archived, and its record labelled
    each stage rejects an attempt with its reason, and the steps after it do not run
    a build still running at the deadline is stopped and rejects the attempt; a stopped run stays a setup error
    the model job's time limit is the smaller of its own and the deadline
    a build or check that fails with a setup error ends the run; the record stays without a label and nothing is archived
    a usage limit marks the attempt as waiting without an archive; the next attempt takes the next record
    an interrupted attempt's stored record is listed and the next attempt gets the next number
    an existing archive of the same attempt is a setup error
    a spent run budget starts no repair job
    a job that changes its context copy or its worktree's git state, or adds to the scratch folder, ends the run as infra before any commit or build
    a job that changes nothing, or writes only ignored files, makes no attempt commit and is rejected at stage patch
    an edit outside Chummer/ and Core/ is committed on the attempt's branch and rejected by the guard
    two attempts side by side work in their own worktrees on their own branches
    the attempt's worktree holds the snapshot's uncommitted edits, and the repository's status does not change
    a thread without repair settings is refused
    a worktree git cannot remove and that stays registered ends the run after the attempt is archived, and a failing attempt keeps its own error
    an earlier attempt whose try lost its patch is a setup error before any try's workspace exists
    a try is built and checked as soon as its own jobs end, while a sibling's job still runs
    the tries share the attempt's deadline: a try that waited for its place gets what is left, not a fresh deadline
    a try whose place came after the attempt's deadline does not start, and a try past it is rejected before its build
    workflow\\tests\\review-page.test.ts
    diagnosis prompts and records the hypothesis with its active configuration and the challenge with the code's prompt
    a thread whose stored configuration went stale stops at its job with a setup error
    discovery prompts and records the scenario job with its active configuration
    a run of a configuration stores it, prompts and records with its version, and resumes with it
    a run stored without a configuration is read as one of the code's prompt
    eval run takes the active configuration by default, the code's prompt with none, and a candidate only on development
    ```
  - Run 13, `npm run workflow:test` of the same source, after the other process's memory was free again, passed: `# tests 759`, `# pass 759`, `# fail 0`.

### Evidence by the task's line (`workflow/tests/discovery-plan-actions.test.ts` unless noted)

| Evidence | Test |
|---|---|
| The vocabulary check fails on an unlisted schema action | `every case file schema action is a plan action or an exclusion with a reason`: the actions of `contracts/schemas/parity-cases.schema.json` give no gap. With `dragDrop` added, it reports `the case file action 'dragDrop' is neither a plan action nor excluded with a reason` |
| An `include` answer is `invalid-plan` | `an include answers the schema and is an invalid plan, not an invalid answer`. In `workflow/tests/discovery-graph.test.ts`, `an answer whose plan includes a sequence is a valid answer and an invalid plan`: the job is `done`, the scenario is `invalid-plan`, and nothing is captured |
| Each action on a right and a wrong type | `each acting action takes the types the runner acts on and no other`. Accepted: `click` on a Button, CheckBox and RadioButton; `setValue` on a TextBox, NumericUpDown and editable ComboBox; `selectItem` on a ComboBox, ListBox, ListView and TreeView; `contextMenu` on a TreeView with a node menu. Rejected: `click` on a Label and a ToolStripButton; `setValue` on a ListBox and a DropDownList ComboBox; `selectItem` on a TextBox; `contextMenu` on a ListBox; an unknown control; and a button whose binding is unsafe. `each acting action needs its own fields and bounded texts` covers the fields |
| `SplitButton` | `a SplitButton is a button: its WinForms base type takes click`. The vocabulary is built from an inventory whose `Chummer.SplitButton` has the WinForms type `Button` |
| `&Sell Item` | `a context menu item is named by its text without accelerator ampersands`: `Sell Item` is valid, `&Sell Item` is not, and `&Notes && Tags` is named `Notes & Tags` |
| A plan that adds gear and returns to the form | `a plan that adds gear acts in the dialog the button opens and returns to the form after its OK`: `cboCategory` is checked in `frmSelectGear`, and `Street Gear` in `frmCreate`. It also covers a designer `DialogResult` (Cancel), a tab and a `saveReload` while the dialog is open, and a control of the dialog after the dialog closed |
| A karma plan answering its confirmation | `a karma plan answers the confirmation its button shows`; `a karma plan through the expense dialog answers the confirmation its opener shows once the dialog closes` |

Further tests:

- `a plan action the capture runner's case file schema lacks makes the plan invalid`.
- `an action raises its control's focus, check state and drop-down events, so an unsafe binding on one makes the plan invalid`; `each acting action needs its own fields and bounded texts` covers an empty and an overlong `contextMenu` item, and `a SplitButton is a button: …` a button's designer context menu as built from an inventory.
- `workflow/tests/inventory-call-graph.test.ts`: `a dialog's buttons close it by their designer DialogResult or by a handler that sets DialogResult or calls Close`, which includes a handler whose conditional value may be `DialogResult.OK` or `DialogResult.None`. In `the app's own source: …`, the app's own `frmSelectGear.cmdOK.Click` closes its dialog.
- `workflow/tests/discovery-plans.test.ts`: the sealed `vocabulary.json` with its hash, a context of schema version 1, and the prompt versions `rank-v3` and `scenario-v2` with the new actions.
- `workflow/tests/discovery-graph.test.ts`: `a baseline inventory of an older schema version is a setup error that says to start a new thread`.

### The app's own source

A script run with `npx tsx` built the source inventory of the working tree (after the rebase), its coverage manifest without runs (with the committed `parity/inventory/scope.json`) and the plan vocabulary, and validated plans with the actions of the case file schema. It also validated a click on the first button it found with an unsafe `Click` binding. Output:

```
classes 52 with tab texts 2
gear []
karma []
label ["action 1 (click): lblBOD of frmCareer is a Label, which does not take click"]
unsafe button ["frmCareer","cmdAddMugshot","unsafe: OpenFileDialog"]
unsafe plan ["action 1 (click): it raises the unsafe binding frmCareer.cmdAddMugshot.Click (unsafe: OpenFileDialog)"]
```

The plans:

- `gear`, on a build case: `click cmdAddGear`, `selectItem cboCategory Commlink`, `click cmdOK`, `selectTab Street Gear` and a capture.
- `karma`, on a career case: `click cmdImproveBOD`, `answerMessageBox Yes` and a capture.
- `label`: a click on `lblBOD`.

### Unverified

- The inventory records that a binding can show a message box, not how many nor whether before or after a form it opens, so a plan may pass validation with an `answerMessageBox` that finds no message box when it runs.
- No capture ran an acting plan.
- No agent answered the new prompts.

## 3.2 Failed plans, attempts and untried targets first

Branch `expand-discovery-reach-t3.2`. Fixture tests only; no capture ran, no agent answered the prompts.

### Commands

```
npm ci --no-audit --no-fund
added 235 packages in 22s

npm run workflow:typecheck
> tsc -p workflow
(exit 0)

npm run workflow:test
# tests 782
# pass 782
# fail 0
(exit 0)

npm run openspec:validate
Totals: 19 passed, 0 failed (19 items)

sha256sum bin/ChummerGenSR4.exe
9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56 *bin/ChummerGenSR4.exe
```

The test run above is the one on the branch's final source.

### Evidence by the task's line (`workflow/tests/discovery-attempts.test.ts` unless noted)

| Evidence | Test and what it shows |
|---|---|
| A both-sides `no-change` | `both sides failing the same action the same way is a failed plan: its attempt is recorded and the exit status is unchanged`: both sides fail action 1 (`selectTab:Skills`) with `no-change`; the capture run has status 2 and invalid coverage, yet the discovery exits with 0. The scenario is `failed-plan` with that action and kind, has the visual outcome `clear` for the capture before the failed action, is not admitted, its record is labelled `failed-plan` and its attempt is `failed-plan`. `workflow/tests/discovery-proof.test.ts`: `both sides failing the same action with the same kind is a failed plan; any other pair of failures is an execution failure` |
| A candidate-only failure stays `execution-failed` with exit 2 | `a failure of the candidate alone stays an execution failure with exit status 2, also beside a failed plan`: a candidate-only `no-change` exits with 2 and its attempt is `execution-failed`; so do two sides failing with different kinds, and a run with one failed plan beside a candidate-only failure. In `discovery-proof.test.ts`, another kind, another action, the candidate alone, actions run after the failure and an audit reason of the case are each `execution-failed` |
| Attempts written with no admission | `attempts are written when nothing is admitted, and a second discovery on the source selects the untried target first`: a plan that runs and proves nothing leaves no registry and no `discovered.json`, and `attempts.json` holds its `no-new-proof` attempt. `abstentions and invalid plans are attempts; …` records `abstained` and `invalid-plan`; `a spent budget is no attempt, and the attempts file is written even then` |
| A second discovery picking untried targets | the same test: on the same source, the second discovery selects `frmCreate.tabCharacterTabs#selection` (score 0.5) over the tried `frmCreate/tabSkills` (0.9), and its rank prompt shows the attempt. A register step run again replaces its own thread's attempt. `selection takes untried targets by score, then tried ones by score and fewest attempts, and never an infeasible one` orders untried, then tried by score and fewest attempts |
| An infeasible target never counted as untried | `abstentions and invalid plans are attempts; an infeasible target is never untried and gets no scenario job`: with `--targets 2` the infeasible target gets no job, and `discovery.json` lists it as infeasible, not as feasible untried. A tried target the rank calls infeasible counts as infeasible only (the second-discovery test's third thread). `feasibleUntried` leaves out infeasible targets in the selection test |

Further tests:

- `a failed plan reports the difference of a capture before its failed action, without admitting it or changing the exit status`: the capture before the failed action differs; the scenario is `failed-plan` with the visual outcome `finding` naming it, its line names it, it is not admitted, its label counts no differing captures and the exit status is 0. `discovery-proof.test.ts`: `a plan that did not execute keeps the visual outcome of the captures it performed before it stopped` (also for `execution-failed`; no visual outcome when no capture came before the failure).
- `discovery-proof.test.ts`: `a startup failure is reported in the runner's words`, with one `startup:` prefix.
- `a scenario job that gives no usable answer is an attempt, so the next discovery tries another target first`: an `invalid_output` job exits with 2 and records `job-failed`; the next discovery selects the untried target over it, and its `refused` job records `job-failed` too.
- `a change of the attempts file waits for another discovery's change and keeps its attempts`: while another process holds the lock, a change that does not wait is a setup error, and one that waits keeps the attempts that process wrote.
- `an attempts file that breaks its schema stops discovery before any job` (exit 3); `a thread's attempts replace its own earlier ones for a source only, and the file is checked when read`.
- `workflow/tests/discovery-plans.test.ts`: the contexts of schema version 3 hold the attempts, and the prompts `rank-v4` and `scenario-v3` explain them.
- `workflow/tests/eval-discovery.test.ts`: `reached` takes the target selection would take first with the context's attempts.

### Known limitations

- A `finding` of a `failed-plan` scenario is a real difference between the canonical and the candidate executable that the exit status does not reflect: a discovery with nothing else to report exits with 0. The scenario is not admitted, so it does not enter `discovered.json` and no suite run captures it. The difference is named in `discovery.json` and on the scenario's `Scenario` line, and its row counts among the failed rows of the `Discovery:` line; the cases a workflow thread records as differing are admitted ones only, so an unattended run leaves it for a person to read there.
- The registry and its case file are written without the lock that the attempts file's changes hold, so of two discoveries that register in the same checkout at the same time, one can overwrite the other's admissions.

### Unverified

- No live discovery ran: no capture showed a plan failing the same way on both sides, and no agent answered the `rank-v4` or `scenario-v3` prompt.

## 4.1 Saturation and coverage records

Branch `expand-discovery-reach-t4.1`. Fixture tests only; no loop, workflow thread or discovery ran live, and no capture ran.

### Commands

```
npm ci
(exit 0)

npm run workflow:typecheck
> tsc -p workflow
(exit 0)

npm run workflow:test
# tests 789
# pass 789
# fail 0
# cancelled 0
# skipped 0
(exit 0)

npm run openspec:validate
Totals: 19 passed, 0 failed (19 items)

sha256sum bin/ChummerGenSR4.exe
9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56 *bin/ChummerGenSR4.exe
```

Failed runs on earlier states of the source:

- `node --import tsx --test` of `discovery-graph`, `discovery-attempts`, `thread-discovery` and `loop-driver` (78 tests, 76 passed, 2 failed). `a proven scenario is admitted with its proofs, its records are labelled and coverage grows only by what its trees showed` and `targets the registry proved for this source are covered, and a thread without targets runs no job`, both `AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal`: the covered targets were `['frmCreate.tabCharacterTabs#selection', 'frmCreate/tabSkills']` and the tests expected `['frmCreate/tabSkills']`. The scenario also proves the selection binding, so the tests' expectation was wrong.
- `npm run workflow:test` (789 tests, 788 passed, 1 failed). `a clean scope discovers in thread disc-<thread> from its own inventory, records what it found and concludes without diagnosis`, `Expected values to be strictly deep-equal`: the coverage had `covered: null` and `tried: ['frmCreate/tabSkills']` where `covered: ['frmCreate/tabSkills']` and `tried: []` were expected. The test's discovery document listed its covered targets under `attempts` instead of `coverage.coveredTargets`.

### Evidence by the task's line (`workflow/tests/loop-driver.test.ts` unless noted)

| Evidence | Test and what it shows |
|---|---|
| Going on after an empty discovery | `an empty discovery that leaves feasible untried targets starts the next thread, and the second in a row ends the loop converged at saturation`: the first thread's discovery admits nothing and leaves two feasible untried targets, and the loop starts a second thread with the reason `the discovery of thread wf-1 admitted nothing and 2 feasible untried targets remain; 1 of --saturation 2 discoveries in a row admitted nothing` |
| Converging at saturation | the same test: the second empty discovery in a row ends the loop `converged` with exit status 0 (`2 of --saturation 2 discoveries in a row admitted nothing, though 1 feasible untried target remains`), and the last iteration's coverage lists the feasible untried target. `--saturation sets the row, which only an admitted scenario ends: a thread that did not discover is passed over`: with `--saturation 3`, an admitted scenario ends the row; a thread that merged a fix and did not discover, and a tuning that activated a configuration, each start the next thread without ending it, and the third empty discovery after the admitted scenario ends the loop `converged` after 6 threads |
| Converging with nothing feasible left | `a discovery that leaves no feasible untried target, or ranked none, ends the loop converged`: one thread, `the discovery of thread wf-1 left no feasible untried target`; a discovery that had targets and did not rank them converges with `did not rank its targets, so none is known to be feasible` |
| A thread without discovery | `a thread that did not discover and changed nothing ends the loop converged, and --max-runs ends a loop with untried targets left`: the reason is `thread wf-1 did not discover`; `a fix, then nothing new: …` ends so as well. In the saturation test the thread that merged a fix and did not discover starts the next thread for its merge only. `--max-runs 1` ends a loop `limit` although feasible untried targets remain |
| The coverage records | `workflow/tests/loop-service.test.ts`: `outcome.json records the thread's coverage: its inventory's counts, with its discovery's proofs, bindings out of reach and targets` (controls, bindings, active, reachable and deferred classes, the proved counts, out-of-reach counts by event and type, the four target lists; without discovery the inventory's counts alone; an older inventory leaves reachable and deferred null; no inventory, no record). `workflow/tests/thread-discovery.test.ts`: `a discovery's coverage is read from its document: …` (proved counts from the coverage before and after, covered targets listed as covered only, only the covered ones when the discovery found no target, null when it did not rank them). `workflow/tests/graph.test.ts`: `a clean scope discovers in thread disc-<thread> …` (the thread's state holds the discovery's coverage, and the conclusion gets it with the inventory). `workflow/tests/discovery-graph.test.ts`: `a proven scenario is admitted …` (`discovery.json` holds the targets document's out-of-reach counts, and as covered both the target the scenario aimed at and the selection target it proved as well); `targets the registry proved for this source are covered, …` (a thread with no target left lists them as covered). `a thread's summary reads its outcome.json: …` (each `loop.json` iteration's summary takes the coverage of `outcome.json`, and whether the thread discovered) |

Further tests:

- `npm run loop takes npm start's options except --only, --max-runs and --saturation as positive integers, …`: `--saturation` defaults to 2 and is recorded in `loop.json`'s options; a missing, zero, fractional or option-like value, and `--saturation` beside `--stop`, are setup errors.
- `workflow/tests/discovery-attempts.test.ts`: `a scenario admitted for its difference alone is an admitted attempt and covers no target`.

### Unverified

- No loop ran live: no thread's discovery was followed by another thread for its untried targets, and no `loop.json` or `outcome.json` with coverage was written by a real run.

## 4.2 Yield labels, yield sources, certification on yield and reach of acting plans

Branch `expand-discovery-reach-t4.2`. Fixture tests only; no capture ran, no agent answered a prompt, and `bin/ChummerGenSR4.exe` was not launched.

### Commands

```
npm ci
(exit 0)

npm run workflow:typecheck
> tsc -p workflow
(exit 0)

npm run workflow:test, run 1 (before the review fixes)
# tests 791
# pass 791
# fail 0
(exit 0)

npm run workflow:test, run 2
# tests 792
# pass 792
# fail 0
(exit 0)

npm run openspec:validate
Totals: 19 passed, 0 failed (19 items)

sha256sum bin/ChummerGenSR4.exe
9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56 *bin/ChummerGenSR4.exe
```

The review fixes came between the two runs.

### Evidence by the task's line (`workflow/tests/eval-yield.test.ts` unless noted)

| Evidence | Test and what it shows |
|---|---|
| Scenario records labelled with `yield` | `a scenario record is labelled with the coverage its capture newly proved, a rank record with no yield`: a proven scenario's `discovery` label has the yield of its registry entry's proofs (controls plus bindings) and states what the registry had proved before its thread (nothing); an abstention is labelled with yield 0; a rank record has neither |
| Yield from the record when the plan is unchanged | `a sample takes its yield from the record when its plan is unchanged, has none for a changed plan, and yields 0 for an abstention or an invalid plan`: the recorded plan's sample has the record's yield from `record`, a changed plan (a wait added) has none, an abstention and an invalid plan yield 0 from `answer`; the summary counts the item once with a pass share of 1/3. `a frozen scenario item keeps its recorded plan's yield, the acted-on controls of its gold, and its coverage baseline` shows what the freeze keeps, and an item frozen without its baseline thread's inventory has no baseline |
| Yield from its own capture (`run --capture`) | `run --capture captures a changed plan on the built candidate and takes its yield from that capture`: only the changed plan is captured, in the run's `captures/` folder, its yield comes from `capture` and equals what the recorded plan proved; the unchanged plan keeps the record's yield; the run stores its capture settings and certifies on `yield`. `a captured plan both sides failed the same way yields 0; one the candidate alone failed has no yield`. `run --capture refuses another candidate than the sealed one, a dataset without baselines and a run without the desktop capture`, each before any job starts |
| An unscored sample refused by `certify` | `certify --metric yield refuses a run with a sample without a yield and writes no certificate; activation is refused for it`: `certify` and `npm run eval -- certify --metric yield` end with a setup error (exit status 3) naming the sample, and no certificate is written; the same run certifies on `valid`; an activation gets the rule as a refusal reason |
| `reached` for an acting gold plan | `reached needs every control the gold plan acted on, as well as its case and tabs`: a plan that clicks the gold plan's `cmdAddGear` reaches, one that only selects its tab does not; a gold frozen before acted-on controls were kept reaches without them |
| `yield` for tuning only with `--capture` | `yield is compared like the other metrics, and tuning on it needs runs and cycles with --capture`: `compare --metric yield` pairs the runs; `tune cycle --metric yield` without `--capture` is a setup error, and `--capture` only on a scenario dataset; `requireCapturedYield`, which holdout, activation and proposal call, refuses yield on a run made without `--capture`; `--live-canonical` without `--capture` and `--resume` with `--capture` are setup errors. `workflow/tests/tuning-holdout.test.ts`: `a holdout whose runs capture checks that its test run can capture before it records the exposure` |

Further: `workflow/tests/eval-discovery.test.ts` checks the gold's `actedControls` and the metric list in the setup error of a metric the job kind does not score.

### What a yield is measured under, and captures that do not execute

Fixture tests only. Later commits on the branch; the commands below ran on them, after the runs above.

```
node --import tsx --test workflow/tests/eval-yield.test.ts workflow/tests/tuning-holdout.test.ts workflow/tests/eval-discovery.test.ts
# tests 17
# pass 16
# fail 1
(failed: workflow/tests/eval-yield.test.ts did not load; npm run workflow:typecheck reported
 workflow/tests/eval-yield.test.ts(395,138): error TS1508: Unexpected ')'. Did you mean to escape it with backslash?)

node --import tsx --test workflow/tests/eval-yield.test.ts
# tests 16
# pass 15
# fail 1
not ok 6 - a sample takes its yield from the record when its plan is unchanged, has none for a changed plan, and yields 0 for an abstention or an invalid plan
  Expected values to be strictly deep-equal: each of the four samples gave undefined where null was expected (the test still read the replaced sample field captureRun)

npm run workflow:test, run 3
# tests 799
# pass 799
# fail 0
(exit 0)

npm run workflow:test, run 4
# tests 801
# pass 801
# fail 0
(exit 0)

npm run workflow:typecheck
(exit 0)

npm run openspec:validate
Totals: 19 passed, 0 failed (19 items)

sha256sum bin/ChummerGenSR4.exe
9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56 *bin/ChummerGenSR4.exe
```

Both failures were mistakes in the new test code and were corrected before run 3.

| Behaviour | Test (`workflow/tests/eval-yield.test.ts`) |
|---|---|
| The label has no yield for `execution-failed` and 0 for `failed-plan` | `a scenario whose capture fails otherwise than its plan is labelled with no yield, one both sides failed alike with 0` |
| A dataset item keeps the baseline documents, inputs, timings and threshold its yield was measured under; a rewritten baseline and records measured otherwise are left out | `a frozen scenario item keeps its recorded plan's yield, ...`, `the freeze leaves out a baseline rewritten since discovery measured against it, and yields measured otherwise` |
| `run --capture` captures with the item's timings and threshold | `run --capture captures a changed plan on the built candidate and takes its yield from that capture` |
| Other capture inputs are refused before any job and again before each capture, also on resume; a resume with nothing left to run does not ask | `run --capture captures only under the inputs the item's yields were measured under, checked before the jobs and before each capture` |
| A failed tool build is not kept; each capture reads the inputs and runs before the next reading or capture | `a command's captures build the tools again after a failed build, and take turns with their check of the inputs` |
| An `execution-failed` capture is recorded with its failures, named by the summary and `compare`, gives `run` exit status 2, and `certify --metric yield` says to start a new run | `a captured plan both sides failed the same way yields 0; one the candidate alone failed has no yield`, `an execution-failed capture makes run exit 2 and is named by the summary, compare and certify` |
| A tuning cycle ends `failed` (exit status 2) at its development baseline, candidate development run, holdout run or test baseline; `tune holdout` exits 2; `tune propose`, `holdout` and `activate` refuse such a run | `a tuning cycle with an execution-failed capture ends failed with exit status 2`, `a tuning cycle ends failed at whichever of its runs has an execution-failed capture`, `tune holdout exits 2 for an execution-failed capture, ...`, `holdout and activation refuse a yield decision on runs with an execution-failed capture` |

### With the saturation and coverage records

The runs above preceded the commits of 4.1 on the base branch. The branch was then rebased onto them; the only conflicts were in `tasks.md` and this file, and no source file needed a change. On the rebased source:

```
npm run workflow:typecheck
(exit 0)

npm run workflow:test, run 5 (final source)
# tests 808
# pass 808
# fail 0
(exit 0)

npm run openspec:validate
Totals: 19 passed, 0 failed (19 items)

sha256sum bin/ChummerGenSR4.exe
9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56 *bin/ChummerGenSR4.exe
```

### Known limitations

- `run --capture` needs the inputs the items were discovered with. After a change of the capture tools, the overlay, the canonical support files or the environment, a dataset's items can be run only without `--capture`; items from discoveries made with the new inputs are needed to capture again. One run cannot capture items measured under different inputs.
- A sample whose capture did not execute keeps no yield; `run --resume` does not capture it again. In a holdout's test run this leaves the exposure spent and the candidate without an activation.

### Unverified

- No live run: no plan was captured on the desktop lane by `run --capture`, so building the capture tools, reading the capture inputs and capturing through the host have run only against fakes, and no agent answered a scenario prompt in an eval run.

## 4.4 Prompts by language string and per-prompt targets

Branch `expand-discovery-reach-t4.4`. Fixture tests and the inventory of the app's own source only; no workflow thread, discovery or capture ran live.

### Commands

Final source (on top of the hosted user controls and the fixture facts):

```
npm run workflow:typecheck
> tsc -p workflow
(exit 0)

npm run workflow:test
# tests 842
# pass 842
# fail 0
# cancelled 0
# skipped 0
(exit 0)

npm run openspec:validate
Totals: 19 passed, 0 failed (19 items)
(exit 0)

sha256sum bin/ChummerGenSR4.exe
9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56 *bin/ChummerGenSR4.exe
```

Failed runs on earlier states of the source:

- `npm run workflow:test`, run 1, on the first implementation (808 tests, 801 passed, 7 failed). Each failure was a test that still expected the earlier shapes:
  - `a baseline inventory of an older schema version is a setup error that says to start a new thread`: `AssertionError`, `expected: true, actual: false`; the line was `... source-inventory.json has schema version 2, which discovery does not read; start a new thread: run npm start of this checkout, whose inventory writes version 4, and discover from it.` and the test looked for `writes version 3`.
  - `a karma button's click is a target of its handler, with every control that handler handles and the page that holds them`: `Expected values to be strictly deep-equal`, the target had `+   prompts: [],`.
  - `raising an event the app declares runs the methods the code subscribes to it`: `Expected values to be strictly equal`, `+ [ { id: '"Delete this contact?"', keys: [], text: 'Delete this contact?' } ]` / `- true`.
  - `a binding records the forms it creates and whether it shows a message box`: `Expected values to be strictly deep-equal`, `+ [ { id: '"Spend karma?"', keys: [], text: 'Spend karma?' } ]` / `- true`.
  - `the app's own source: effects, prompts, opened dialogs, node menus and the committed scope's reachable classes`: `Expected values to be strictly equal`, a list of prompts starting `id: '"Language file " + strFilePath + " could not be loaded."'` where `true` was expected.
  - `the manifest records tuples, observations, proven tab changes and deferrals` and `a performed action on a control the capture before it showed proves the action's events of that control`: `Expected values to be strictly deep-equal`, the exercised bindings had `+   prompts: [],`.

  The tests now expect the prompt lists; run 2 passed (821 tests, 821 passed, 0 failed).
- `npm run workflow:test`, run 3, after the review fixes (824 tests, 823 passed, 1 failed). `a scenario context holds its labels file with its hash, and the prompt states the plan rules`: `Expected values to be strictly deep-equal`, `+   4,` / `-   3,` for the context's `schemaVersion`, which the fixes raised to 4; the test's expected version and the version in its expected message are now 4.

### Evidence by the task's line (`workflow/tests/inventory-prompts.test.ts` unless noted)

| Evidence | Test and what it shows |
|---|---|
| `cmdImproveBOD_Click` proved through `Message_NotEnoughKarma` staying a target for its confirmation prompt | `cmdImproveBOD_Click proved through Message_NotEnoughKarma stays a target naming its confirmation prompt`: a career case clicks `cmdImproveBOD` after a capture that shows it, waits and captures a message box with the text of `Message_NotEnoughKarma`. The binding is exercised, and `frmCareer#cmdImproveBOD_Click` is a target with no unexercised binding and the one prompt `Message_ConfirmKarmaExpense` with its English text. `the app's own source: cmdImproveBOD_Click asks for the karma warning and its confirmation only, …`: in the inventory of the repository's source exactly these two prompts count for the binding, the confirmation through `ConfirmKarmaExpense(string strMessage)`, whose text is a parameter |
| A prompt proved from a tree | `a prompt is proved from the tree of the capture after the acting action that proved its binding`: the manifest lists `Message_NotEnoughKarma` as `proved` with the proof (case, the capture `no-karma`, `click:cmdImproveBOD`, action 1) and the confirmation as `unproved`. `a message box after another acting action, or one that shows another text, proves no prompt`. `a message box tree's texts are its dialog's text elements, …`: placeholders, computed parts, line breaks and empty fills. `a binding whose every prompt was proved is covered, by the captures or by the registry`: the confirmation captured with its placeholders filled in proves it, and the prompt proof ID `frmCareer.cmdImproveBOD.Click#Message_ConfirmKarmaExpense` in the registry covers it. `a scenario that proves the remaining prompt of an exercised binding proves it by its prompt proof ID, and yields it` (yield 1; the exercised bindings of the coverage stay as they were) |
| A handler with one prompt | `a handler with one prompt is covered once its binding is exercised, proved prompt or not`: `cmdDelete_Click` shows one prompt; exercised, it is no target although its prompt stays unproved, and unexercised it is a target of its binding without prompts. `a prompt without a text asks for nothing: …`: a computed prompt beside one with a text leaves one prompt that counts |
| A prompt whose text the language file does not hold | `a prompt whose language string the English language file does not hold fails the inventory, naming the key and the method`: the setup error names `Chummer/frmOdd.cs:<line>`, `frmOdd.Warn`, `Message_Missing` and `en-us.xml` |

Further tests:

- `a binding records each message box its code can show by language string, a parameter followed back to its argument`; `a literal joined with a computed part …`; `a parameter no reached call passes, such as a handler's own, is a computed part, …`; `a name the method assigns is each assigned text; type arguments and a constructor's initializer keep the argument positions`; `string literals keep their values, …`.
- `workflow/tests/discovery-graph.test.ts`: `a baseline whose prompts came from another English language file is a setup error that says to run npm start again`.
- `workflow/tests/inventory-call-graph.test.ts`: the earlier tests of message boxes now check the recorded texts.

### Review

A review of `master...HEAD` at level high reported nine findings; each was fixed:

- Prompt proofs counted as exercised bindings in the discovery's coverage and report line: they are now left out of the exercised count and reported as prompts.
- Contexts sealed before the targets gained `prompts` passed the context version guard: the context schema version is now 4.
- Bindings with a prompt that has no text could never be covered: such a prompt now counts for nothing, and a name the method assigns is followed to the texts it assigns, which resolves the common `string strMessage = GetString(…)` pattern.
- The language file was not part of the baseline guard: the inventory records `languageSha256`, and discovery refuses a baseline whose language file differs.
- The rank and scenario prompts did not say what a prompt target is or how a prompt is proved: they now do, as `rank-v5` and `scenario-v4`.
- Nits: an empty placeholder fill, commas in type arguments of call arguments, parameters behind a constructor initializer, and `\U` escapes.

### Corrections after the second review

- Text a method adds to a message with `+=` was dropped, so the box the app shows could not match (`mnuSpecialCyberzombie_Click`). The additions now stand as any text after what the message starts with, and their language strings are among the prompt's keys and must be in the language file: `what a method adds to a message with += …`, `an added language string the language file does not hold fails the inventory`, `what a helper adds to its parameter follows each text passed to it`, and the app's own source test, whose requirements prompt matches the box with both added lines.
- A message name filled with `.Replace(…)` where it is passed on was not followed, so the four join and leave confirmations of `chkJoinGroup_CheckedChanged` had no text: `a name filled with .Replace calls is still followed …` and the app's own source test.
- Calls resolved by name gave most bindings the language, settings and game version load errors, which their code cannot show, so those bindings could never be covered. A prompt reached only through a name several classes define is now recorded as ambiguous and counts for nothing: `a prompt reached only through a name several classes define is ambiguous and asks for nothing`. In the app's own source the ambiguous prompts are those four load messages, and the bindings with several counted prompts are 177 of 1295.
- A text whose strings and literals hold no letter or digit would have matched nearly any message box; it now has no text: `a text without a letter or digit of its own has none, …`.
- Following parameters back repeated every path; each name is now read once: `names passed on through many call sites are each read once, …`.
- A discovery that proved only prompts recorded nothing proved in a thread's coverage; `proved` now counts the prompts: `a discovery that proved only prompts counts them in its coverage, …`.
- The spec deltas and the design defined proofs and yield without prompts; they now include them.

Failed run on the way (`inventory-prompts.test.ts`, `thread-discovery.test.ts` and `inventory-call-graph.test.ts`; 45 tests, 43 passed, 2 failed), both mistakes in the new test code:

- `a text without a letter or digit of its own has none, so no message box proves it`: `SetupError`, `Chummer/frmOdd.cs:12: a string is not closed on its line.` (the fixture's `"\n"` was unescaped).
- `a prompt is proved from the tree of the capture after the acting action that proved its binding`: `AssertionError`, `Expected values to be strictly deep-equal`, `+     ambiguous: false,` on each prompt of the manifest, which the expected values did not list yet.

### On top of the hosted user controls and the fixture facts

These changes were made before this one landed and raised the same versions, so this change raises each once more: the source inventory is version 5 (hosted user controls and prompts), the discovery context version 6, and the prompts `rank-v7` and `scenario-v6`. The version numbers in the entries above are those of the source they were run on. The figures from the app's own source (1295 bindings, 177 with several counted prompts, the four ambiguous load messages) are unchanged.

Failed runs while combining them:

- `npm run workflow:test` (827 tests, 826 passed, 1 failed): `a context sealed in an earlier format is left out of a new dataset version, and a dataset that holds one is refused`: `The validation function is expected to return "true". Received false`, with the caught `SetupError: <tmp>/context.json was sealed with schema version 3, but this checkout reads version 5; freeze a new version of the dataset.` The test still expected the message to name version 4.
- `npm run workflow:test` (842 tests, 841 passed, 1 failed): `the rank and scenario contexts show each fixture case's facts, and the prompts say what they are`: `Expected values to be strictly deep-equal`, `+   6,` / `-   5,` for the context's `schemaVersion`; the test now expects 6.
- `npm run workflow:test` (842 tests, 841 passed, 1 failed): `two desktop commands run on two lanes at the same time, and a third waits for one of them`: `failureType: 'unhandledRejection'`, `error: "EPERM: operation not permitted, open '<tmp>/workflow-lanes-HbifRk/b.lock'"`, from `DesktopLane.tryCreate` (`workflow/src/host/desktop-lane.ts`). This change touches neither the lanes nor their tests. `node --import tsx --test workflow/tests/lanes.test.ts` on the same source passed (8 tests, 8 passed), and the next full run passed (842 of 842): the failure did not repeat.

### Unverified

- No discovery ran live: that agents capture a message box while it is open, and that the runner's tree of a real message box has its text as a text element of a `#32770` dialog, rests on the fixture trees; the runner records the active window, and the capture runner identifies message boxes by that class.
- Resolving calls by name still over-approximates: a prompt of a method that only one class defines counts for every binding that reaches it, also when no state of the form shows it, and a message a method shows only through a name several classes define counts for nothing. The 177 bindings with several counted prompts were not each checked against the app.
- A prompt is proved only from the capture right after the action on the binding's own control. A box that opens after a dialog is accepted or after an earlier box is answered cannot be proved that way: `Message_ConfirmKarmaExpenseSpend` of `frmCareer.cmdAddSpell.Click` shows after `frmSelectSpell` closes, so `frmCareer#cmdAddSpell_Click` stays a target naming it.

## 5.1 Docs of the actions, validation, targets, reachable and unsafe classes, attempts, saturation and yield

`AGENTS.md` and `README.md` now describe what this change delivers:

- Interaction inventory: the tree views' code-assigned context menus; each binding's followed calls with `opens`, `prompts` and `effects`; `reachable` classes and their entries, the refused generic deferral, and `unsafe: <effect>` and `unsafe: opens <class>` deferrals; the events each action proves by control type, the menu proof of `contextMenu`, and that `answerMessageBox` and `saveReload` prove no binding.
- Interaction discovery: targets from the active and reachable classes, handler targets of provable bindings, out-of-reach counts by event and control type, covered targets; the rank's attempts and the selection of untried targets first; the plan actions kept in step with the case file schema with `include` as an exclusion; the validation of acting actions by WinForms type, context menu items without `&`, the window a plan acts in through dialogs, message box answers and unsafe bindings; `failed-plan` against `execution-failed`; `parity/discovery/attempts.json`; the `failed-plan` label and the coverage in `discovery.json`.
- Loop: `--saturation`, going on after an empty discovery while feasible untried targets remain, converging, and `coverage` in `outcome.json` and each iteration of `loop.json`.
- Evaluation and tuning: the scenario gold's acted-on controls and yield, the yield and what it is measured under, its sources (the record for an unchanged plan, `run --capture` otherwise), the execution failures of eval captures, `reached` for acting plans, `certify --metric yield`, and `tune cycle --capture`.

The documented behaviour was checked against the code it describes (`workflow/src/inventory/reach.ts`, `call-graph.ts`, `workflow/src/discovery/plan-validator.ts`, `plan-vocabulary.ts`, `job-schemas.ts`, `known-texts.ts`, `attempts.ts`, `attempts-document.ts`, `discovery-document.ts`, `workflow/src/loop/coverage-record.ts`, `workflow/src/loop-driver/loop-graph.ts`, `loop-arguments.ts`, `workflow/src/evals/eval-commands.ts` and `workflow/src/tuning/tune-commands.ts`) and against the change's spec deltas.

### Commands

The first test run failed because the worktree had no installed packages; `npm ci` installed them, and the later runs pass.

```
npm run workflow:test, run 1 (before npm ci)
# Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'tsx' imported from <checkout>\\ (path shortened)
not ok 1 - workflow\\tests\\agents.test.ts
  failureType: 'testCodeFailure'
  exitCode: 1
(every test file failed the same way)
# tests 79
# pass 0
# fail 79
(exit 1)

npm run workflow:typecheck, run 1 (before npm ci)
error TS2688: Cannot find type definition file for 'node'.
(exit 2)

npm ci
(exit 0)

npm run workflow:typecheck
(exit 0)

npm run contracts:check
Generated contracts are up to date (14 files).
(exit 0)

npm run workflow:test, run 2
# tests 808
# pass 808
# fail 0
(exit 0)

npm run parity:test (on an unlocked interactive desktop, no capture run active)
Passed!  - Failed:     0, Passed:   338, Skipped:     0, Total:   338, Duration: 11 s - Parity.Tests.dll (net10.0)
Passed!  - Failed:     0, Passed:    40, Skipped:     0, Total:    40, Duration: 27 s - Parity.Hosted.Tests.dll (net10.0)
(exit 0)

npm run openspec:validate
Totals: 19 passed, 0 failed (19 items)
(exit 0)
```

After a wording correction of the docs (no source change), on the final docs commit:

```
npm run workflow:typecheck
(exit 0)

npm run workflow:test, run 3
# tests 808
# pass 808
# fail 0
(exit 0)

npm run contracts:check
Generated contracts are up to date (14 files).
(exit 0)

npm run openspec:validate
Totals: 19 passed, 0 failed (19 items)
(exit 0)

sha256sum bin/ChummerGenSR4.exe
9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56 *bin/ChummerGenSR4.exe

npm run parity:test, run 2
Passed!  - Failed:     0, Passed:   338, Skipped:     0, Total:   338, Duration: 10 s - Parity.Tests.dll (net10.0)
Passed!  - Failed:     0, Passed:    40, Skipped:     0, Total:    40, Duration: 27 s - Parity.Hosted.Tests.dll (net10.0)
(exit 0)
```

### Corrections after review

Reviews found statements in the docs that the code does not bear out, and cases they left out. `AGENTS.md` and `README.md` now say:

- Rich scenarios: none answers a message box; `rich-scenarios.json` uses `setValue`, `click`, `selectItem`, `contextMenu` and `saveReload`.
- Loop: `converged` also for a thread that changed nothing and did not discover, or whose discovery ranked none of its targets; `limit` also when the discovery's untried targets would have started another thread. A discovery's untried targets are those the rank did not call `infeasible`.
- Plans: any case file action but `include`; only a top-level item of a context menu is provable or accepted; `saveReload` in a dialog and a click that closes the case's form are invalid; which actions and events the unsafe check covers; which action an `answerMessageBox` follows; capture names.
- Discovery results: a `failed-plan` can have a `finding` that is not admitted and leaves the exit status; only scenarios that ran completely are kept; `discovery.json` may list a covered target by its attempts too; closing a character window or the app is an effect.
- Evaluation: `reached` of a rank answer takes the target selection would take first; what `run --capture` needs; an abstention and an invalid plan yield 0.

The `agent-evaluation` spec delta contradicted the code: it scored a rank answer's `reached` by the highest-scored target that is not `infeasible`, while `scoreRank` and its test (`reached` takes the target selection would take first with the context's attempts) take untried targets before tried ones. Its clause now says what the code does; `npm run openspec:validate` passes with it (`Totals: 19 passed, 0 failed (19 items)`, exit 0).

### Commands after the corrections

Run with the corrected `AGENTS.md` and `README.md` committed (7241c0b7 before any rebase; no source change).

```
npm run workflow:typecheck
(exit 0)

npm run workflow:test
# tests 808
# pass 808
# fail 0
(exit 0)

npm run contracts:check
Generated contracts are up to date (14 files).
(exit 0)

npm run openspec:validate
(exit 0)

npm run parity:test (on an unlocked interactive desktop, no capture run active)
Passed!  - Failed:     0, Passed:   338, Skipped:     0, Total:   338, Duration: 10 s - Parity.Tests.dll (net10.0)
Passed!  - Failed:     0, Passed:    40, Skipped:     0, Total:    40, Duration: 27 s - Parity.Hosted.Tests.dll (net10.0)
(exit 0)

sha256sum bin/ChummerGenSR4.exe (after the parity tests)
9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56 *bin/ChummerGenSR4.exe
```

### Unverified

- This task changes only documentation; no live discovery or loop run was made for it, so the documented live behaviour (agents proposing acting plans, the captures proving new bindings and dialogs, a loop converging at saturation) rests on the fixture tests of the earlier tasks.

## 4.3 Plans act on the controls of hosted user controls

The source inventory records, per class, the user-control classes it hosts (`hosts`: its designer's fields of such a type and the classes its code creates with `new`, never itself; schema version 4). The plan vocabulary lists, under each active or reachable class, the active and reachable user controls it hosts, directly or through another one (also a deferred one, which is not listed itself), with their controls, menus and bindings (`hosted`). The plan validator resolves an acting action's control among the window class's own controls and those of its hosted classes, with the same type, menu, unsafe, message box and window rules; a control that only a user control the window does not host has is invalid, naming the control and the class that has it. The sealed rank and scenario contexts are schema version 4: a context of version 3, whose vocabulary lists no hosted user controls, is left out of a new dataset version, and a discovery thread or dataset that holds one ends with a setup error when it reads it. The rank and scenario prompts describe `hosted` and are `rank-v5` and `scenario-v4`.

### Commands

```
npm run workflow:typecheck
(exit 0)

npm run workflow:test   (run 1, before the tests followed the prompt version bump)
# tests 810
# pass 800
# fail 10
(exit 1)
```

Failures of run 1, copied from its log (all from the tests still naming `rank-v4`, `scenario-v3` and inventory version 3):

```
not ok 134 - a baseline inventory of an older schema version is a setup error that says to start a new thread
    Setup error: ...\threads\wf-baseline\inventory\source-inventory.json has schema version 2, which discovery does not read; start a new thread: run npm start of this checkout, whose inventory writes version 4, and discover from it.
not ok 251 - tune holdout exits 2 for an execution-failed capture, and propose and activate refuse such runs whatever the metric
  error: "The tuning configuration tuned-d3e9821eb411: the tuning configuration tuned-d3e9821eb411 extends scenario-v3, but the code's scenario prompt is scenario-v4. Roll it back or tune the new prompt."
not ok 252 - holdout and activation refuse a yield decision on runs with an execution-failed capture
  error: "The candidate tuned-d3e9821eb411: the tuning configuration tuned-d3e9821eb411 extends scenario-v3, but the code's scenario prompt is scenario-v4. Roll it back or tune the new prompt."
not ok 691 - a new thread stores the active configurations of the job kinds it dispatches; none without a folder
  error: "...\tuning\active\scenario.json: the tuning configuration tuned-d3e9821eb411 extends scenario-v3, but the code's scenario prompt is scenario-v4. Roll it back or tune the new prompt."
not ok 693 - a stale or invalid active file stops a thread from starting
    SetupError: ...\tuning\active\rank.json: the tuning configuration tuned-87e4b2bb2617 extends rank-v1, but the code's rank prompt is rank-v5. Roll it back or tune the new prompt.
not ok 696 - discovery prompts and records the scenario job with its active configuration
    The input did not match the regular expression /^PROMPT_VERSION=rank-v4\n/. Input: 'PROMPT_VERSION=rank-v5\n' + ...
not ok 697 - an unattended thread that may discover needs rank and scenario certificates for the configurations it stored
  error: "...\tuning\active\scenario.json: the tuning configuration tuned-d3e9821eb411 extends scenario-v3, but the code's scenario prompt is scenario-v4. Roll it back or tune the new prompt."
not ok 729 - a configuration made for another prompt version is stale and cannot be used
    + "the tuning configuration tuned-d3e9821eb411 extends scenario-v3, but the code's scenario prompt is scenario-v4"
    - null
not ok 731 - discovery prompts carry the tuned version and guidance before the context
  error: 'false == true'
not ok 735 - tune add stores a person's configuration once and refuses anything but a configuration
  error: "...\candidate.json: the tuning configuration tuned-d3e9821eb411 extends scenario-v3, but the code's scenario prompt is scenario-v4. Roll it back or tune the new prompt."
```

The tests and fixtures then named `rank-v5`, `scenario-v4` and inventory version 4.

```
npm run workflow:test   (run 2)
# tests 810
# pass 809
# fail 1
(exit 1)
```

```
not ok 352 - a lock nobody refreshes is abandoned even when a process with its ID exists
  location: '...\workflow\tests\host.test.ts:1:10400'
  error: "EPERM: operation not permitted, open '...\AppData\Local\Temp\workflow-lane-PXgcOY\lane.lock'"
    async DesktopLane.tryCreate (...\workflow\src\host\desktop-lane.ts:206:16)
```

This test touches no code of this task and passed in run 1; run 3, with nothing changed, passed it, so the failure is recorded as a nondeterministic `EPERM` on the test's temporary lock file.

```
npm run workflow:test   (run 3)
# tests 810
# pass 810
# fail 0
(exit 0)

npm run openspec:validate
Totals: 19 passed, 0 failed (19 items)
(exit 0)
```

After the review fixes (traversal through a deferred user control, the setup error for an older sealed vocabulary, generic type arguments of designer fields, the prompt's note on shared names), at 8ef87281 before any rebase:

```
npm run workflow:typecheck
(exit 0)

npm run workflow:test   (run 4)
# tests 810
# pass 810
# fail 0
(exit 0)

sha256sum bin/ChummerGenSR4.exe   (no run launched it)
9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56 *bin/ChummerGenSR4.exe
```

A review then found that this format change had kept context schema version 3: a context sealed before it still counted as current, was frozen into new dataset versions and was refused only when its vocabulary was read, after its scenario jobs. The version is now 4, which replaces the setup error for an older sealed vocabulary. At b2bee90b:

```
npm run workflow:typecheck
(exit 0)

npm run workflow:test   (run 5)
# tests 811
# pass 811
# fail 0
(exit 0)
```

With the version set back to 3 for one run, the new test failed, as it should:

```
node --import tsx --test --test-name-pattern "earlier format" workflow/tests/eval-discovery.test.ts
not ok 1 - a context sealed in an earlier format is left out of a new dataset version, and a dataset that holds one is refused
  error: 'Missing expected rejection.'
(exit 1)
```

### Evidence by the task's line

- `click` on `SkillControl`'s `cmdImproveSkill` in `frmCareer`: `workflow/tests/discovery-plan-actions.test.ts`, "a plan acts on the controls of the user controls its form hosts, listed under the form in the vocabulary". The vocabulary built from an inventory in which `frmCareer` hosts `SkillControl` lists `cmdImproveSkill` and its binding under `frmCareer`'s `hosted`; a career plan that selects Skills, clicks `cmdImproveSkill` and answers the message box its binding can show is valid. The test also checks a click on a hosted label, a hosted unsafe binding, a deferred user control's button and a user control hosted only through another one.
- A control of a user control the form does not host: the same test. `frmCreate` hosts `SkillControl` but no `SpiritControl`; a build plan that clicks `SpiritControl`'s `cmdBind` is invalid with `action 1 (click): frmCreate has no control 'cmdBind'; SpiritControl has one, which frmCreate does not host`.
- The inventory of the app's own source: `workflow/tests/inventory-source.test.ts`, "every designer class of the app parses and every handler is found", asserts that `frmCareer` and `frmCreate` both host `ContactControl`, `PetControl`, `PowerControl`, `SkillControl`, `SkillGroupControl` and `SpiritControl`; "a class hosts the user controls its designer declares as fields and its code creates, never itself or a form" covers a designer field, `new` in the code, a qualified `new`, and a class creating itself or a form.
- A context sealed in the earlier format: `workflow/tests/discovery-plans.test.ts`, "a scenario context holds its labels file with its hash, and the prompt states the plan rules" (a thread's context), and `workflow/tests/eval-discovery.test.ts`, "a context sealed in an earlier format is left out of a new dataset version, and a dataset that holds one is refused".

### Known limitations

- The validator accepts a control name that several classes of the window share (in the app, `cmdImproveSkill` is a control of `SkillControl` and of `SkillGroupControl`, which the Skills tab shows side by side). The capture runner acts on the first element it finds by that name, and the coverage manifest proves nothing for an action whose control the capture before it matched in more than one class, so such a plan may run and prove nothing; the scenario prompt says so.
- Hosting is read from designer field types and from `new` in the class's own methods: a user control created in a field initializer or by a base class of the app is not recorded, and the tab pages of a hosted user control are not tab texts of the hosting class. No class of the app does either.

### Unverified

- No live discovery was run for this task: that an agent proposes a plan on a hosted control and that the capture proves its binding rests on the fixture tests above.

## 4.5 Fixture facts in the contexts, `--target` and `--case`

Each fixture case of a sealed rank and scenario context has `facts`, read from its character file's elements under the root (`created`, `karma`, `nuyen`, `buildmethod`, `bp`, `magenabled`, `resenabled`; UTF-16 with its byte order mark, as the app saves it, or UTF-8): the mode it was saved in, karma, nuyen, build method, the build points it was built with, and whether magic and resonance are enabled. A file without one of them, or with a value that is not a whole number or `True`/`False`, is a setup error, raised in `prepare` before the capture tools are built for the cases the contexts show. A thread with no target to rank seals no context and does not read the facts. The contexts are schema version 5 and the prompts, which describe the facts, `rank-v6` and `scenario-v5`.

`npm run discover` takes `--target <id>`, repeatable (at most 10, not with `--targets`): the rank context holds only the named targets with their attempts, and each that the rank does not call `infeasible` gets a scenario job; `targets.json` keeps every target. `--case <case>` puts only that fixture case into the contexts, so a plan on another case fails its job as `invalid_output`, and leaves out the targets of the other mode's form; the targets of every other class, such as a dialog or a user control, stay, also one that the case's form does not open. A named target the baseline does not have, one the registry covers, one of the other mode's form under `--case`, and an unknown case are setup errors (exit 3) before the tools are built and before any job.

All 13 character files of `parity/fixtures/characters/` give their facts (see the first command below), for example `Шпала - карьера.chum`: career, 12 karma, 11025 nuyen, `BP`, 400 build points, magic enabled, resonance not.

### Evidence

`workflow/tests/discovery-aim.test.ts`:

- the facts of `Шпала - карьера.chum`, `technotest - career.chum` and `Diego_v_alpha2_by_bessgeor.chum`, a nested `<bp>` ignored, and the setup errors for a missing element, a value that is not a whole number and a flag that is neither `True` nor `False`;
- the facts in the sealed rank and scenario contexts (schema version 5) and in the printed prompts;
- `--target` ranking and selecting only the named target, with its earlier attempt in the rank and scenario contexts, the new attempt added after it and another target's attempt kept in `attempts.json`;
- `--case` sealing only that case into both contexts and naming the scenario's case after it, and a plan on another case failing its job as `invalid_output` with a `job-failed` attempt and exit 2;
- a covered target, a target of the other mode's form under `--case`, the targets document's order and the mode filter;
- an unknown target, an unknown case and a character file without `<resenabled>` exiting with 3 with no job and no build of the tools;
- the command line: repeatable `--target`, `--target` with `--targets`, a target given twice, `--target` without a value, `--case` twice and 11 targets.

### Commands

Runs 1 and 2 were made before the branch was rebased onto the master that holds 4.3; runs 3 and 4 are on the rebased branch.

The facts of every fixture character file:

```
node --import tsx --input-type=module -e "import { readdirSync } from 'node:fs'; import { join } from 'node:path'; import { readCharacterFacts } from './workflow/src/discovery/character-facts.ts'; const folder = 'parity/fixtures/characters'; for (const file of readdirSync(folder).sort()) console.log(file, JSON.stringify(readCharacterFacts(join(folder, file))));"
Diego_v_alpha2_by_bessgeor.chum {"mode":"build","karma":0,"nuyen":0,"buildMethod":"BP","buildPoints":400,"magicEnabled":true,"resonanceEnabled":false}
Skull Carver - career.chum {"mode":"career","karma":5,"nuyen":5683,"buildMethod":"BP","buildPoints":400,"magicEnabled":true,"resonanceEnabled":false}
Skull Carver - precareer.chum {"mode":"build","karma":0,"nuyen":0,"buildMethod":"BP","buildPoints":400,"magicEnabled":true,"resonanceEnabled":false}
facemage_Sam.chum {"mode":"build","karma":0,"nuyen":0,"buildMethod":"BP","buildPoints":400,"magicEnabled":true,"resonanceEnabled":false}
facemage_Sam_career.chum {"mode":"career","karma":0,"nuyen":11000,"buildMethod":"BP","buildPoints":400,"magicEnabled":true,"resonanceEnabled":false}
hacker4boegspriet.chum {"mode":"build","karma":0,"nuyen":0,"buildMethod":"BP","buildPoints":400,"magicEnabled":true,"resonanceEnabled":false}
rigger.chum {"mode":"build","karma":0,"nuyen":40,"buildMethod":"BP","buildPoints":400,"magicEnabled":true,"resonanceEnabled":false}
rigger_career.chum {"mode":"career","karma":0,"nuyen":1400,"buildMethod":"BP","buildPoints":400,"magicEnabled":true,"resonanceEnabled":false}
spirit.chum {"mode":"build","karma":0,"nuyen":0,"buildMethod":"BP","buildPoints":400,"magicEnabled":true,"resonanceEnabled":false}
technotest - career.chum {"mode":"career","karma":1,"nuyen":60,"buildMethod":"BP","buildPoints":400,"magicEnabled":false,"resonanceEnabled":true}
technotest.chum {"mode":"build","karma":0,"nuyen":0,"buildMethod":"BP","buildPoints":400,"magicEnabled":false,"resonanceEnabled":true}
test_adept.chum {"mode":"career","karma":0,"nuyen":10,"buildMethod":"BP","buildPoints":400,"magicEnabled":true,"resonanceEnabled":false}
Шпала - карьера.chum {"mode":"career","karma":12,"nuyen":11025,"buildMethod":"BP","buildPoints":400,"magicEnabled":true,"resonanceEnabled":false}
(exit 0)
```

The checks:

```
npm run workflow:typecheck
(exit 0)

npm run workflow:test   (run 1, facts, --target and --case)
# tests 815
# pass 815
# fail 0
(exit 0)

npm run workflow:test   (run 2, after the review: facts read before the build, build method, --case and the mode)
# tests 815
# pass 815
# fail 0
(exit 0)

npm run workflow:test   (run 3, rebased; schema version 5, rank-v6, scenario-v5)
# tests 818
# pass 818
# fail 0
(exit 0)

npm run workflow:test   (run 4, after the wording of AGENTS.md; typecheck run again with it, exit 0)
# tests 818
# pass 818
# fail 0
(exit 0)

npm run openspec:validate
Totals: 19 passed, 0 failed (19 items)
(exit 0)

sha256sum bin/ChummerGenSR4.exe
9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56 *bin/ChummerGenSR4.exe
```

### Unverified

- No live discovery was run for this task: whether the agents use the facts, and an aimed live discovery, are not shown here.
- The contexts do not name a binding target's unproved prompts: this task does not deliver that part of the requirement. Naming them on the targets is task 4.4 of this change; both contexts hold each target as `targets.json` has it.

## 5.2 Live discovery from a green thread

The runs of this section up to "Earlier runs, before tasks 4.3 to 4.5" were made with the branch on the `master` that holds tasks 4.3, 4.4 and 4.5. live-33 and live-34 also hold a fix to the plan validator that these runs led to (see "A validator defect these runs found"). It changes plan validation only, not the candidate, the inventory or the capture, so the thread of live-18 stayed their baseline. The runs made before them are recorded at the end.

### Setup

A local profile (`PARITY_WORKFLOW_PROFILE`) set the Claude Code CLI in `agents.executables.claude`, every job kind on Claude (default model, effort medium), `agents.modelPool` 5, `discovery.targets` 6 and a `settingsOverlay` under `out/` that holds `settings/default.xml` with the sixteen fixture books (`confirmkarmaexpense` is `True` there, as in `bin/settings/default.xml`). live-31 alone ran its scenario jobs on `claude-sonnet-5-5` at effort low (`agents.jobs.scenario`). The canonical capture cache was the shared one from `PARITY_CANONICAL_CACHE`; every capture of live-18 to live-31 and live-33 missed it (0 hits), so every canonical side ran live. Before live-18, `parity/discovery/registry.json` held 86 entries (84 for this source hash, `04bca6ce…`, admitted by the earlier runs, and 2 for an earlier source) and `parity/discovery/attempts.json` 130 targets with one attempt each.

live-19 to live-31 and live-33 aimed each discovery with `--case` and `--target`. The cases and targets were chosen by hand from the previous runs' results: first the karma handlers and two dialog openers, then the prompts left over, and in live-33 targets whose plans go through a dialog to a karma confirmation.

### Commands

`F` stands for `frmCareer#`. Every `npm run discover` also passed `--from wf-20261130T061022Z-0ada9bf9` and one `--target` for each target listed.

| Command | Result |
| --- | --- |
| `sha256sum bin/ChummerGenSR4.exe`, before live-18 | `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56` |
| live-18: `npm start -- --case-file parity/cases/characters.json --no-repair`, thread `wf-20261130T061022Z-0ada9bf9` | Exit 1 (its discovery admitted scenarios that differ), `Outcome: verified_for_scope; 0 of 0 clusters fixed`, elapsed 53.6 min. |
| live-19: `--case "career-Шпала - карьера"`; `F chkJoinGroup_CheckedChanged`, `F cmdImproveREA_Click`, `SkillControl#cmdImproveSkill_Click`, `F cmdAddSpell_Click`, `F cmdAddMartialArt_Click`, `F cmdNuyenGained_Click` | Exit 1 |
| live-20: `--case "career-Шпала - карьера"`; `F cmdImproveREA_Click`, `F cmdImproveSTR_Click`, `F cmdImproveLOG_Click`, `F cmdImproveEDG_Click`, `F chkJoinGroup_CheckedChanged` | Exit 0 |
| live-21: the command of live-20 again | Exit 0 |
| live-22: `--case career-test_adept`; the four improve targets of live-20 | Exit 0 |
| live-23: `--case "career-Шпала - карьера"`; `F cmdAddSpell_Click` | Exit 1 |
| live-24: the same case; `F cmdImproveBOD_Click`, `F cmdImproveCHA_Click`, `F cmdImproveWIL_Click`, `F cmdImproveINT_Click`, `F cmdDeleteQuality_Click`, `F chkJoinGroup_CheckedChanged` | Exit 1 |
| live-25: `--case "career-Skull Carver - career"`; the targets of live-20 | Exit 1 |
| live-26: `--case "career-Шпала - карьера"`; `F cmdImproveREA_Click`, `F cmdImproveSTR_Click`, `F cmdImproveLOG_Click` | Exit 1 |
| live-27: the same case; `F chkJoinGroup_CheckedChanged` | Exit 1 |
| live-28: the same case; `F cmdImproveBOD_Click`, `F cmdImproveCHA_Click`, `F cmdImproveWIL_Click`, `F cmdImproveINT_Click`, `F cmdImproveEDG_Click`, `F cmdAddSpell_Click` | Exit 1 |
| live-29: the same case; `F cmdImproveEDG_Click`, `F cmdAddSpell_Click`, `F cmdImproveMartialArtsRating_Click`, `F cmdDeleteQuality_Click`, `F tsCreateSpell_Click`, `F cmdImproveMAG_Click`, `F cmdImproveInitiation_Click`, `F cmdQuickenSpell_Click`, `F cmdAddQuality_Click`, `ContactControl#cmdDelete_Click` | Exit 1 |
| live-30: the same case; `F cmdImproveEDG_Click`, `F cmdAddSpell_Click`, `F cmdImproveMartialArtsRating_Click`, `F cmdDeleteQuality_Click`, `F cmdAddQuality_Click`, `F cmdImproveInitiation_Click` | Exit 1 |
| live-31: the same case; `F cmdAddSpell_Click`, `F cmdAddQuality_Click`, `F cmdDeleteQuality_Click`, `F cmdImproveMAG_Click`, `F cmdImproveInitiation_Click`, `F cmdImproveAGI_Click`, `F tsCreateSpell_Click` | Exit 1 |
| live-32: `npm run parity -- --case-file parity/cases/discovered.json --case "career-Шпала - карьера@frmcareer-chkjoingroup-checkedchanged-db329eb6" --settings-overlay <overlay> --ui-tree` | Exit 0, run `20261130T080456Z-5f84f280` |
| `npm run inventory -- --case-file parity/cases/discovered.json --run out/runs/20261130T080456Z-5f84f280 --out out/inventory/karma-recapture` | `Inventory: 69 classes (10 active, 42 reachable), controls observed 66/1982, interactions exercised 1/1053, tuples observed 2/269, unresolved 0` |
| `node --import tsx --test --test-name-pattern "can show a message box returns" workflow/tests/discovery-plan-actions.test.ts`, with the new test and without the fix | Failed, as recorded under "A validator defect these runs found". |
| live-33: `--case "career-Шпала - карьера"`; `F tsCreateSpell_Click`, `F cmdAddSpell_Click`, `F cmdAddQuality_Click` (with the fix) | Exit 1 |
| live-34: `npm run parity -- --case-file out/karma-observe/characters.json --settings-overlay <overlay> --ui-tree` | Exit 1 (its message box rows differ), run `20261130T082446Z-e7f29db4` |
| `sha256sum bin/ChummerGenSR4.exe`, after live-34 | `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56` |
| `npm run workflow:typecheck` (rebased branch before live-18; with the registry of live-18 to live-31; with the fix; with the registry of live-33) | Passed (exit 0) each time. |
| `npm run workflow:test` (rebased branch before live-18; with the registry of live-18 to live-31) | Passed both times: `# tests 842`, `# pass 842`, `# fail 0`, `# cancelled 0`, `# skipped 0`. |
| `npm run workflow:test` (with the fix; with the registry of live-33) | Passed both times: `# tests 843`, `# pass 843`, `# fail 0`, `# cancelled 0`, `# skipped 0`. |
| `npm run openspec:validate` (with this section and the task checked) | Passed: `Totals: 19 passed, 0 failed (19 items)`. |

Every candidate build and capture run printed the canonical SHA-256 before and after as `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56`; no hash line differed. live-20 to live-22 captured nothing.

### The green thread (live-18)

Its scope was every case and every capture of `parity/cases/characters.json`, passed as `--case-file`. It was not the default suite, which also holds the registry's discovered cases; admitted captures of dialogs among them differ between the sides, so a thread over that suite would not be green.

- Execution: 13 capture runs, one per case, each status 0 with valid coverage and no failed action; canonical sides live (0 hits, 1 miss, 1 stored each). Runs (all of 20261130): `061026Z-19901a07`, `061256Z-b1a938ce`, `061633Z-09707d66`, `061925Z-d9d2e28e`, `062253Z-160d1004`, `062535Z-c522dee6`, `062849Z-2efec6ee`, `063133Z-cf5ea85a`, `063359Z-15dd975e`, `063701Z-cceaff40`, `063955Z-f4d9e853`, `064220Z-e75d3daf`, `064501Z-232961c7`.
- Visual: 211 rows passed, 0 failed; every compare was clear with 0 discrepancies. Completeness over the 13: 250 planned, 211 reported, 39 optional absent, none filtered, analysis-failed, execution-lost or unaccounted.
- `Triage: 0 discrepancies in 0 clusters (0 new), 0 other findings`. `Inventory: 69 classes (10 active, 42 reachable), controls observed 996/1982, interactions exercised 4/1053, tuples observed 211/250, unresolved 0`.
- The thread then discovered (`disc-wf-20261130T061022Z-0ada9bf9`) and concluded with exit 1.

### Coverage and out-of-reach counts, before and after

The baseline of every discovery here is the inventory of the thread of live-18: 996 of 1982 active controls observed, 4 of 1053 active bindings exercised, and 0 of 437 counted prompts proved. Adding the registry's proofs for this source:

| | Controls (of 1982) | Bindings (of 1053) | Prompts (of 437) |
| --- | --- | --- | --- |
| Baseline | 996 | 4 | 0 |
| With the registry before live-18 | 1350 | 76 | 0 |
| With the registry after live-33 | 1357 | 94 | 24 |

The entries of the earlier runs record no prompt proofs, so their bindings' prompts counted as unproved. live-18's targets document held 604 targets, with 354 controls and 61 bindings covered by the registry; live-33's discovery saw 588. The out-of-reach count was 335 in every discovery, with the same breakdown by event and control type as listed for the earlier runs. The registry went from 86 to 121 entries. `attempts.json` now holds 203 attempts on 142 targets: 119 `admitted`, 50 `invalid-plan`, 16 `failed-plan`, 12 `no-new-proof`, 5 `abstained`, 1 `execution-failed`.

The 73 scenario records of live-18 to live-31 and live-33 are labelled (read from `eval-record/scenario` in `out/workflow/store.sqlite`): 31 `proven` with a yield above 0, 4 `not-proven` with 0, 32 `invalid-plan` with 0, 3 `failed-plan` with 0 and 3 `abstained` with 0. Their yields sum to 49: the 7 controls, 18 bindings and 24 prompts added above.

### Each discovery and each plan

"Execution" is the scenario's execution outcome; "Visual" is its visual outcome from the run's `results.json`; "Yield label" is the `discovery` label of its eval record. The acting actions are listed without `selectTab`, `waitFor`, `wait` and `capture`. Each discovery's capture run is given apart from its rows. Where a run has status 2, its two invalid-coverage reasons are the two sides of the one `failed-plan` scenario in its table. `<ten dialogs>` stands for `frmSelectAttribute or frmSelectItem or frmSelectMentorSpirit or frmSelectNumber or frmSelectSide or frmSelectSkill or frmSelectSkillGroup or frmSelectSpell or frmSelectText or frmSelectWeaponCategory` in the validator's messages.

#### live-18: `disc-wf-20261130T061022Z-0ada9bf9`, exit 1

- Printed: `604 targets, 6 selected, rank done; 6 proven; capture run 20261130T065858Z-252b6875 status 1, coverage valid, 0 failures; rows 12 passed, 2 failed; controls observed 996 -> 996 of 1982, interactions exercised 4 -> 10 of 1053; registry 86 -> 92 entries (6 admitted, 0 duplicates); targets 489 feasible untried, 75 tried, 40 infeasible`
- Execution: capture run `20261130T065858Z-252b6875`, status 1, coverage valid, 0 failures; canonical capture cache 0 hits, 6 misses, 6 stored, so every canonical side ran live.
- Visual: rows 12 passed, 2 failed.

| Target | Case | Plan outcome | Execution | Visual | Proved (controls / bindings / prompts) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `SkillControl#cboKnonwledgeSkillCategory_SelectedIndexChanged` | build-Diego_v_alpha2_by_bessgeor | proven | executed | clear | 0 / 1 / 0 | admitted | proven, yield 1 | selectItem cboKnowledgeSkillCategory |
| `SpiritControl#chkBound_CheckedChanged` | career-facemage_Sam_career | proven | executed | clear | 0 / 1 / 0 | admitted | proven, yield 1 | click chkBound |
| `SpiritControl#cmdDelete_Click` | build-facemage_Sam | proven | executed | finding (delete-spirit-prompt) | 0 / 1 / 1 | admitted | proven, yield 2 | click cmdDelete, answerMessageBox No |
| `SpiritControl#nudForce_ValueChanged` | career-facemage_Sam_career | proven | executed | clear | 0 / 1 / 0 | admitted | proven, yield 1 | setValue nudForce |
| `SpiritControl#nudServices_ValueChanged` | build-facemage_Sam | proven | executed | finding (spirit-services-prompt) | 0 / 1 / 1 | admitted | proven, yield 2 | setValue nudServices, answerMessageBox OK |
| `frmCareer#cmdAddSprite_Click` | career-technotest - career | proven | executed | clear | 0 / 1 / 0 | admitted | proven, yield 1 | click cmdAddSprite |

Prompts proved: `SpiritControl.cmdDelete.Click#Message_DeleteSpirit`, `SpiritControl.nudServices.ValueChanged#Message_SpiritServices`.

#### live-19: `disc-20261130T070439Z-3c7720f7`, exit 1

- Printed: `600 targets, 6 selected, rank done; 3 proven; capture run 20261130T070647Z-1d2c4500 status 1, coverage valid, 0 failures; rows 6 passed, 3 failed; controls observed 996 -> 1003 of 1982, interactions exercised 4 -> 7 of 1053; registry 92 -> 95 entries (3 admitted, 0 duplicates); targets 0 feasible untried, 6 tried, 0 infeasible`
- Execution: capture run `20261130T070647Z-1d2c4500`, status 1, coverage valid, 0 failures; canonical capture cache 0 hits, 3 misses, 3 stored, so every canonical side ran live.
- Visual: rows 6 passed, 3 failed.

| Target | Case | Plan outcome | Execution | Visual | Proved (controls / bindings / prompts) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cmdNuyenGained_Click` | career-Шпала - карьера | proven | executed | finding (nuyen-expense-dialog) | 2 / 1 / 0 | admitted | proven, yield 3 | click cmdNuyenGained, click cmdCancel |
| `SkillControl#cmdImproveSkill_Click` | - | abstained | not captured | none | none | none | abstained, yield 0 | none |
| `frmCareer#cmdAddMartialArt_Click` | career-Шпала - карьера | proven | executed | finding (select-martial-art) | 5 / 2 / 0 | admitted | proven, yield 7 | click cmdAddMartialArt, click cmdCancel |
| `frmCareer#cmdImproveREA_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 8 (click): <ten dialogs> has no control 'cmdImproveREA'` | none | none | none | invalid-plan, yield 0 | click cmdImproveREA, answerMessageBox Yes, click cmdImproveREA |
| `frmCareer#chkJoinGroup_CheckedChanged` | career-Шпала - карьера | invalid-plan | not captured: `action 10 (click): <ten dialogs> has no control 'chkJoinGroup'` | none | none | none | invalid-plan, yield 0 | click chkJoinGroup, answerMessageBox Yes, click chkJoinGroup |
| `frmCareer#cmdAddSpell_Click` | career-Шпала - карьера | proven | executed | finding (not-enough-karma) | 0 / 0 / 1 | admitted | proven, yield 1 | click cmdKarmaSpent, setValue nudAmount, click cmdOK, click cmdAddSpell, answerMessageBox OK |

Prompts proved: `frmCareer.cmdAddSpell.Click#Message_NotEnoughKarma`.

#### live-20: `disc-20261130T070950Z-28e62578`, exit 0

- Printed: `596 targets, 5 selected, rank done; 0 proven; no capture run; controls observed 996 -> 996 of 1982, interactions exercised 4 -> 4 of 1053; registry 95 -> 95 entries (0 admitted, 0 duplicates); targets 0 feasible untried, 5 tried, 0 infeasible`
- Execution: no capture run, since no plan was valid. Visual: none.

| Target | Case | Plan outcome | Execution | Visual | Proved (controls / bindings / prompts) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cmdImproveEDG_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 8 (click): <ten dialogs> has no control 'cmdImproveEDG'` | none | none | none | invalid-plan, yield 0 | click cmdImproveEDG, answerMessageBox Yes, click cmdImproveEDG |
| `frmCareer#cmdImproveLOG_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 8 (click): <ten dialogs> has no control 'cmdImproveLOG'` | none | none | none | invalid-plan, yield 0 | click cmdImproveLOG, answerMessageBox Yes, click cmdImproveLOG |
| `frmCareer#cmdImproveSTR_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 10 (click): <ten dialogs> has no control 'cmdImproveSTR'` | none | none | none | invalid-plan, yield 0 | click cmdImproveSTR, answerMessageBox Yes, click cmdImproveSTR |
| `frmCareer#cmdImproveREA_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 9 (click): <ten dialogs> has no control 'cmdImproveREA'` | none | none | none | invalid-plan, yield 0 | click cmdImproveREA, answerMessageBox Yes, click cmdImproveREA |
| `frmCareer#chkJoinGroup_CheckedChanged` | career-Шпала - карьера | invalid-plan | not captured: `action 10 (click): <ten dialogs> has no control 'chkJoinGroup'` | none | none | none | invalid-plan, yield 0 | click chkJoinGroup, answerMessageBox Yes, click chkJoinGroup |

#### live-21: `disc-20261130T071211Z-1190dadc`, exit 0

- Printed: `596 targets, 5 selected, rank done; 0 proven; no capture run; controls observed 996 -> 996 of 1982, interactions exercised 4 -> 4 of 1053; registry 95 -> 95 entries (0 admitted, 0 duplicates); targets 0 feasible untried, 5 tried, 0 infeasible`
- Execution: no capture run, since no plan was valid. Visual: none.

| Target | Case | Plan outcome | Execution | Visual | Proved (controls / bindings / prompts) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#chkJoinGroup_CheckedChanged` | career-Шпала - карьера | invalid-plan | not captured: `action 11 (click): <ten dialogs> has no control 'chkJoinGroup'` | none | none | none | invalid-plan, yield 0 | click chkJoinGroup, answerMessageBox Yes, click chkJoinGroup |
| `frmCareer#cmdImproveEDG_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 8 (click): <ten dialogs> has no control 'cmdImproveEDG'` | none | none | none | invalid-plan, yield 0 | click cmdImproveEDG, answerMessageBox Yes, click cmdImproveEDG |
| `frmCareer#cmdImproveLOG_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 9 (click): <ten dialogs> has no control 'cmdImproveLOG'` | none | none | none | invalid-plan, yield 0 | click cmdImproveLOG, answerMessageBox Yes, click cmdImproveLOG |
| `frmCareer#cmdImproveSTR_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 9 (click): <ten dialogs> has no control 'cmdImproveSTR'` | none | none | none | invalid-plan, yield 0 | click cmdImproveSTR, answerMessageBox Yes, click cmdImproveSTR |
| `frmCareer#cmdImproveREA_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 10 (click): <ten dialogs> has no control 'cmdImproveREA'` | none | none | none | invalid-plan, yield 0 | click cmdImproveREA, answerMessageBox Yes, click cmdImproveREA |

#### live-22: `disc-20261130T071416Z-051ad415`, exit 0

- Printed: `596 targets, 4 selected, rank done; 0 proven; no capture run; controls observed 996 -> 996 of 1982, interactions exercised 4 -> 4 of 1053; registry 95 -> 95 entries (0 admitted, 0 duplicates); targets 0 feasible untried, 4 tried, 0 infeasible`
- Execution: no capture run, since no plan was valid. Visual: none.

| Target | Case | Plan outcome | Execution | Visual | Proved (controls / bindings / prompts) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cmdImproveEDG_Click` | career-test_adept | invalid-plan | not captured: `action 6 (selectTab): 'Karma and Nuyen' is not a known tab text of <ten dialogs>`; `action 8 (click): <ten dialogs> has no control 'cmdKarmaGained'`; `action 10 (setValue): <ten dialogs> has no control 'nudAmount'`; `5 captures, expected 1 to 4` | none | none | none | invalid-plan, yield 0 | click cmdImproveEDG, answerMessageBox OK, click cmdKarmaGained, setValue nudAmount, click cmdOK, click cmdImproveEDG, answerMessageBox No |
| `frmCareer#cmdImproveLOG_Click` | career-test_adept | invalid-plan | not captured: `action 7 (selectTab): 'Karma and Nuyen' is not a known tab text of <ten dialogs>`; `action 9 (click): <ten dialogs> has no control 'cmdKarmaGained'`; `action 11 (setValue): <ten dialogs> has no control 'nudAmount'` | none | none | none | invalid-plan, yield 0 | click cmdImproveLOG, answerMessageBox OK, click cmdKarmaGained, setValue nudAmount, click cmdOK, click cmdImproveLOG |
| `frmCareer#cmdImproveSTR_Click` | career-test_adept | invalid-plan | not captured: `action 7 (selectTab): 'Karma and Nuyen' is not a known tab text of <ten dialogs>`; `action 9 (click): <ten dialogs> has no control 'cmdKarmaGained'`; `action 11 (setValue): <ten dialogs> has no control 'nudAmount'` | none | none | none | invalid-plan, yield 0 | click cmdImproveSTR, answerMessageBox OK, click cmdKarmaGained, setValue nudAmount, click cmdOK, click cmdImproveSTR |
| `frmCareer#cmdImproveREA_Click` | career-test_adept | invalid-plan | not captured: `action 6 (selectTab): 'Karma and Nuyen' is not a known tab text of <ten dialogs>`; `action 8 (click): <ten dialogs> has no control 'cmdKarmaGained'`; `action 10 (setValue): <ten dialogs> has no control 'nudAmount'` | none | none | none | invalid-plan, yield 0 | click cmdImproveREA, answerMessageBox OK, click cmdKarmaGained, setValue nudAmount, click cmdOK, click cmdImproveREA |

#### live-23: `disc-20261130T071636Z-7a53b7a3`, exit 1

- Printed: `596 targets, 1 selected, rank done; 0 proven; capture run 20261130T071848Z-b31dc5eb status 1, coverage valid, 0 failures; rows 2 passed, 1 failed; controls observed 996 -> 996 of 1982, interactions exercised 4 -> 4 of 1053; registry 95 -> 96 entries (1 admitted, 0 duplicates); targets 0 feasible untried, 1 tried, 0 infeasible`
- Execution: capture run `20261130T071848Z-b31dc5eb`, status 1, coverage valid, 0 failures; canonical capture cache 0 hits, 1 misses, 1 stored, so every canonical side ran live.
- Visual: rows 2 passed, 1 failed.

| Target | Case | Plan outcome | Execution | Visual | Proved (controls / bindings / prompts) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cmdAddSpell_Click` | career-Шпала - карьера | not-proven | executed | finding (confirm-spend-spell) | 0 / 0 / 0 | admitted | not-proven, yield 0 | click cmdAddSpell, setValue txtSearch, selectItem treSpells, click cmdOK, answerMessageBox No |

#### live-24: `disc-20261130T072005Z-6952230b`, exit 1

- Printed: `596 targets, 6 selected, rank done; 4 proven; capture run 20261130T072203Z-331ef680 status 1, coverage valid, 0 failures; rows 8 passed, 4 failed; controls observed 996 -> 996 of 1982, interactions exercised 4 -> 8 of 1053; registry 96 -> 100 entries (4 admitted, 0 duplicates); targets 0 feasible untried, 6 tried, 0 infeasible`
- Execution: capture run `20261130T072203Z-331ef680`, status 1, coverage valid, 0 failures; canonical capture cache 0 hits, 4 misses, 4 stored, so every canonical side ran live.
- Visual: rows 8 passed, 4 failed.

| Target | Case | Plan outcome | Execution | Visual | Proved (controls / bindings / prompts) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cmdDeleteQuality_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 8 (selectItem): <ten dialogs> has no control 'treQualities'`; `action 11 (click): <ten dialogs> has no control 'cmdDeleteQuality'` | none | none | none | invalid-plan, yield 0 | selectItem treQualities, click cmdDeleteQuality, answerMessageBox OK, selectItem treQualities, click cmdDeleteQuality |
| `frmCareer#cmdImproveBOD_Click` | career-Шпала - карьера | proven | executed | finding (bod-not-enough-karma) | 0 / 1 / 1 | admitted | proven, yield 2 | click cmdImproveBOD, answerMessageBox OK |
| `frmCareer#cmdImproveCHA_Click` | career-Шпала - карьера | proven | executed | finding (cha-not-enough-karma) | 0 / 1 / 1 | admitted | proven, yield 2 | click cmdImproveCHA, answerMessageBox OK |
| `frmCareer#cmdImproveWIL_Click` | career-Шпала - карьера | proven | executed | finding (wil-not-enough-karma) | 0 / 1 / 1 | admitted | proven, yield 2 | click cmdImproveWIL, answerMessageBox OK |
| `frmCareer#chkJoinGroup_CheckedChanged` | career-Шпала - карьера | invalid-plan | not captured: `action 10 (click): <ten dialogs> has no control 'chkJoinGroup'` | none | none | none | invalid-plan, yield 0 | click chkJoinGroup, answerMessageBox Yes, click chkJoinGroup |
| `frmCareer#cmdImproveINT_Click` | career-Шпала - карьера | proven | executed | finding (int-not-enough-karma) | 0 / 1 / 1 | admitted | proven, yield 2 | click cmdImproveINT, answerMessageBox OK |

Prompts proved: `frmCareer.cmdImproveBOD.Click#Message_NotEnoughKarma`, `frmCareer.cmdImproveCHA.Click#Message_NotEnoughKarma`, `frmCareer.cmdImproveWIL.Click#Message_NotEnoughKarma`, `frmCareer.cmdImproveINT.Click#Message_NotEnoughKarma`.

#### live-25: `disc-20261130T072642Z-29be6823`, exit 1

- Printed: `596 targets, 5 selected, rank done; 4 proven; capture run 20261130T072855Z-b4cb3a85 status 1, coverage valid, 0 failures; rows 7 passed, 4 failed; controls observed 996 -> 996 of 1982, interactions exercised 4 -> 4 of 1053; registry 100 -> 104 entries (4 admitted, 0 duplicates); targets 0 feasible untried, 5 tried, 0 infeasible`
- Execution: capture run `20261130T072855Z-b4cb3a85`, status 1, coverage valid, 0 failures; canonical capture cache 0 hits, 4 misses, 4 stored, so every canonical side ran live.
- Visual: rows 7 passed, 4 failed.

| Target | Case | Plan outcome | Execution | Visual | Proved (controls / bindings / prompts) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#chkJoinGroup_CheckedChanged` | career-Skull Carver - career | proven | executed | finding (join-group-confirm) | 0 / 0 / 1 | admitted | proven, yield 1 | click chkJoinGroup |
| `frmCareer#cmdImproveEDG_Click` | career-Skull Carver - career | invalid-plan | not captured: `action 6 (selectTab): 'Karma and Nuyen' is not a known tab text of <ten dialogs>`; `action 8 (click): <ten dialogs> has no control 'cmdKarmaGained'`; `action 10 (setValue): <ten dialogs> has no control 'nudAmount'`; `5 captures, expected 1 to 4` | none | none | none | invalid-plan, yield 0 | click cmdImproveEDG, answerMessageBox OK, click cmdKarmaGained, setValue nudAmount, click cmdOK, click cmdImproveEDG, answerMessageBox No |
| `frmCareer#cmdImproveSTR_Click` | career-Skull Carver - career | proven | executed | finding (not-enough-karma) | 0 / 0 / 1 | admitted | proven, yield 1 | click cmdImproveSTR, answerMessageBox OK |
| `frmCareer#cmdImproveREA_Click` | career-Skull Carver - career | proven | executed | finding (not-enough-karma) | 0 / 0 / 1 | admitted | proven, yield 1 | click cmdImproveREA, answerMessageBox OK |
| `frmCareer#cmdImproveLOG_Click` | career-Skull Carver - career | proven | executed | finding (log-not-enough-karma) | 0 / 0 / 1 | admitted | proven, yield 1 | click cmdImproveLOG, answerMessageBox OK |

Prompts proved: `frmCareer.chkJoinGroup.CheckedChanged#Message_ConfirmKarmaExpenseJoinGroup`, `frmCareer.cmdImproveSTR.Click#Message_NotEnoughKarma`, `frmCareer.cmdImproveREA.Click#Message_NotEnoughKarma`, `frmCareer.cmdImproveLOG.Click#Message_NotEnoughKarma`.

#### live-26: `disc-20261130T073207Z-0830642c`, exit 1

- Printed: `596 targets, 3 selected, rank done; 3 proven; capture run 20261130T073324Z-a0911025 status 1, coverage valid, 0 failures; rows 6 passed, 3 failed; controls observed 996 -> 996 of 1982, interactions exercised 4 -> 4 of 1053; registry 104 -> 107 entries (3 admitted, 0 duplicates); targets 0 feasible untried, 3 tried, 0 infeasible`
- Execution: capture run `20261130T073324Z-a0911025`, status 1, coverage valid, 0 failures; canonical capture cache 0 hits, 3 misses, 3 stored, so every canonical side ran live.
- Visual: rows 6 passed, 3 failed.

| Target | Case | Plan outcome | Execution | Visual | Proved (controls / bindings / prompts) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cmdImproveLOG_Click` | career-Шпала - карьера | proven | executed | finding (confirm-karma-log) | 0 / 0 / 1 | admitted | proven, yield 1 | click cmdImproveLOG, answerMessageBox No |
| `frmCareer#cmdImproveSTR_Click` | career-Шпала - карьера | proven | executed | finding (confirm-str-karma) | 0 / 0 / 1 | admitted | proven, yield 1 | click cmdImproveSTR, answerMessageBox No |
| `frmCareer#cmdImproveREA_Click` | career-Шпала - карьера | proven | executed | finding (confirm-rea-prompt) | 0 / 0 / 1 | admitted | proven, yield 1 | click cmdImproveREA, answerMessageBox No |

Prompts proved: `frmCareer.cmdImproveLOG.Click#Message_ConfirmKarmaExpense`, `frmCareer.cmdImproveSTR.Click#Message_ConfirmKarmaExpense`, `frmCareer.cmdImproveREA.Click#Message_ConfirmKarmaExpense`.

#### live-27: `disc-20261130T073549Z-df9f13c0`, exit 1

- Printed: `593 targets, 1 selected, rank done; 1 proven; capture run 20261130T073658Z-146f0f7b status 1, coverage valid, 0 failures; rows 2 passed, 1 failed; controls observed 996 -> 996 of 1982, interactions exercised 4 -> 4 of 1053; registry 107 -> 108 entries (1 admitted, 0 duplicates); targets 0 feasible untried, 1 tried, 0 infeasible`
- Execution: capture run `20261130T073658Z-146f0f7b`, status 1, coverage valid, 0 failures; canonical capture cache 0 hits, 1 misses, 1 stored, so every canonical side ran live.
- Visual: rows 2 passed, 1 failed.

| Target | Case | Plan outcome | Execution | Visual | Proved (controls / bindings / prompts) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#chkJoinGroup_CheckedChanged` | career-Шпала - карьера | proven | executed | finding (leave-group-prompt) | 0 / 0 / 1 | admitted | proven, yield 1 | click chkJoinGroup, answerMessageBox No |

Prompts proved: `frmCareer.chkJoinGroup.CheckedChanged#Message_ConfirmKarmaExpenseLeaveGroup`.

#### live-28: `disc-20261130T073757Z-6bbda185`, exit 1

- Printed: `593 targets, 6 selected, rank done; 4 proven; capture run 20261130T074056Z-67057909 status 2, coverage invalid, 2 failures; rows 9 passed, 4 failed; controls observed 996 -> 996 of 1982, interactions exercised 4 -> 4 of 1053; registry 108 -> 112 entries (4 admitted, 0 duplicates); targets 0 feasible untried, 6 tried, 0 infeasible`
- Execution: capture run `20261130T074056Z-67057909`, status 2, coverage invalid, 2 failures (both sides of 1 `failed-plan` scenario); canonical capture cache 0 hits, 5 misses, 4 stored, so every canonical side ran live.
- Visual: rows 9 passed, 4 failed.

| Target | Case | Plan outcome | Execution | Visual | Proved (controls / bindings / prompts) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cmdImproveBOD_Click` | career-Шпала - карьера | proven | executed | finding (confirm-karma-expense) | 0 / 0 / 1 | admitted | proven, yield 1 | click cmdKarmaGained, setValue nudAmount, click cmdOK, click cmdImproveBOD, answerMessageBox No |
| `frmCareer#cmdImproveWIL_Click` | career-Шпала - карьера | proven | executed | finding (confirm-wil-expense) | 0 / 0 / 1 | admitted | proven, yield 1 | click cmdKarmaGained, setValue nudAmount, click cmdOK, click cmdImproveWIL, answerMessageBox No |
| `frmCareer#cmdAddSpell_Click` | career-Шпала - карьера | failed-plan | failed-plan: both sides, action 6 `selectItem:treSpells=Heal` (no-item) | clear | 0 / 0 / 0 | not-admitted | failed-plan, yield 0 | click cmdAddSpell, selectItem treSpells, click cmdOK |
| `frmCareer#cmdImproveEDG_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 10 (click): <ten dialogs> has no control 'cmdImproveEDG'` | none | none | none | invalid-plan, yield 0 | click cmdImproveEDG, answerMessageBox Yes, click cmdImproveEDG |
| `frmCareer#cmdImproveINT_Click` | career-Шпала - карьера | proven | executed | finding (confirm-improve-int) | 0 / 0 / 1 | admitted | proven, yield 1 | click cmdKarmaGained, setValue nudAmount, click cmdOK, click cmdImproveINT, answerMessageBox No |
| `frmCareer#cmdImproveCHA_Click` | career-Шпала - карьера | proven | executed | finding (confirm-cha-expense) | 0 / 0 / 1 | admitted | proven, yield 1 | click cmdKarmaGained, setValue nudAmount, click cmdOK, click cmdImproveCHA, answerMessageBox No |

Prompts proved: `frmCareer.cmdImproveBOD.Click#Message_ConfirmKarmaExpense`, `frmCareer.cmdImproveWIL.Click#Message_ConfirmKarmaExpense`, `frmCareer.cmdImproveINT.Click#Message_ConfirmKarmaExpense`, `frmCareer.cmdImproveCHA.Click#Message_ConfirmKarmaExpense`.

#### live-29: `disc-20261130T074614Z-1ce76012`, exit 1

- Printed: `589 targets, 9 selected, rank done; 3 proven; capture run 20261130T074957Z-ae0b6a78 status 2, coverage invalid, 2 failures; rows 7 passed, 4 failed; controls observed 996 -> 996 of 1982, interactions exercised 4 -> 8 of 1053; registry 112 -> 116 entries (4 admitted, 0 duplicates); targets 0 feasible untried, 9 tried, 1 infeasible`
- Execution: capture run `20261130T074957Z-ae0b6a78`, status 2, coverage invalid, 2 failures (both sides of 1 `failed-plan` scenario); canonical capture cache 0 hits, 5 misses, 4 stored, so every canonical side ran live.
- Visual: rows 7 passed, 4 failed.

| Target | Case | Plan outcome | Execution | Visual | Proved (controls / bindings / prompts) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cmdImproveMAG_Click` | career-Шпала - карьера | proven | executed | finding (mag-not-enough-karma) | 0 / 1 / 1 | admitted | proven, yield 2 | click cmdImproveMAG, answerMessageBox OK |
| `frmCareer#cmdImproveInitiation_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 8 (click): <ten dialogs> has no control 'chkInitiationGroup'`; `action 9 (click): <ten dialogs> has no control 'chkInitiationOrdeal'`; `action 12 (click): <ten dialogs> has no control 'cmdImproveInitiation'` | none | none | none | invalid-plan, yield 0 | click cmdImproveInitiation, answerMessageBox OK, click chkInitiationGroup, click chkInitiationOrdeal, click cmdImproveInitiation |
| `frmCareer#cmdImproveMartialArtsRating_Click` | career-Шпала - карьера | failed-plan | failed-plan: both sides, action 4 `selectItem:lstMartialArts=Aikido` (no-change) | none | 0 / 0 / 0 | not-admitted | failed-plan, yield 0 | click cmdAddMartialArt, selectItem lstMartialArts, click cmdOK, selectItem treMartialArts, click cmdImproveMartialArtsRating, answerMessageBox OK |
| `frmCareer#tsCreateSpell_Click` | career-Шпала - карьера | proven | executed | finding (confirm-karma-spend) | 0 / 2 / 0 | admitted | proven, yield 2 | contextMenu cmdAddSpell Create Spell, selectItem cboCategory, setValue txtName, click cmdOK, answerMessageBox No |
| `ContactControl#cmdDelete_Click` | career-Шпала - карьера | proven | executed | finding (delete-contact-prompt) | 0 / 1 / 1 | admitted | proven, yield 2 | click cmdDelete, answerMessageBox No |
| `frmCareer#cmdDeleteQuality_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 9 (selectItem): <ten dialogs> has no control 'treQualities'`; `action 12 (click): <ten dialogs> has no control 'cmdDeleteQuality'` | none | none | none | invalid-plan, yield 0 | selectItem treQualities, click cmdDeleteQuality, answerMessageBox OK, selectItem treQualities, click cmdDeleteQuality |
| `frmCareer#cmdImproveEDG_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 10 (click): <ten dialogs> has no control 'cmdImproveEDG'` | none | none | none | invalid-plan, yield 0 | click cmdImproveEDG, answerMessageBox Yes, click cmdImproveEDG |
| `frmCareer#cmdAddQuality_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 6 (selectItem): <ten dialogs> has no control 'lstQualities'` | none | none | none | invalid-plan, yield 0 | click cmdAddQuality, selectItem cboCategory, selectItem lstQualities, click cmdOK, answerMessageBox No |
| `frmCareer#cmdAddSpell_Click` | career-Шпала - карьера | not-proven | executed | finding (confirm-karma-spell) | 0 / 0 / 0 | admitted | not-proven, yield 0 | click cmdAddSpell, setValue txtSearch, selectItem treSpells, click cmdOK |

Prompts proved: `frmCareer.cmdImproveMAG.Click#Message_NotEnoughKarma`, `ContactControl.cmdDelete.Click#Message_DeleteContact`.

#### live-30: `disc-20261130T075451Z-cff50862`, exit 1

- Printed: `589 targets, 6 selected, rank done; 2 proven; capture run 20261130T075820Z-4fe88c35 status 2, coverage invalid, 2 failures; rows 3 passed, 2 failed; controls observed 996 -> 996 of 1982, interactions exercised 4 -> 5 of 1053; registry 116 -> 118 entries (2 admitted, 0 duplicates); targets 0 feasible untried, 6 tried, 0 infeasible`
- Execution: capture run `20261130T075820Z-4fe88c35`, status 2, coverage invalid, 2 failures (both sides of 1 `failed-plan` scenario); canonical capture cache 0 hits, 3 misses, 2 stored, so every canonical side ran live.
- Visual: rows 3 passed, 2 failed.

| Target | Case | Plan outcome | Execution | Visual | Proved (controls / bindings / prompts) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cmdImproveInitiation_Click` | career-Шпала - карьера | proven | executed | finding (not-enough-karma) | 0 / 1 / 1 | admitted | proven, yield 2 | click cmdImproveInitiation, answerMessageBox OK |
| `frmCareer#cmdDeleteQuality_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 7 (selectItem): <ten dialogs> has no control 'treQualities'`; `action 9 (click): <ten dialogs> has no control 'cmdDeleteQuality'` | none | none | none | invalid-plan, yield 0 | selectItem treQualities, click cmdDeleteQuality, answerMessageBox OK, selectItem treQualities, click cmdDeleteQuality |
| `frmCareer#cmdImproveEDG_Click` | career-Шпала - карьера | proven | executed | finding (edg-confirm-karma) | 0 / 0 / 1 | admitted | proven, yield 1 | click cmdImproveEDG |
| `frmCareer#cmdAddQuality_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 7 (selectItem): <ten dialogs> has no control 'lstQualities'` | none | none | none | invalid-plan, yield 0 | click cmdAddQuality, setValue txtSearch, selectItem lstQualities, click cmdOK, answerMessageBox No |
| `frmCareer#cmdImproveMartialArtsRating_Click` | career-Шпала - карьера | failed-plan | failed-plan: both sides, action 4 `selectItem:lstMartialArts=Aikido` (no-change) | none | 0 / 0 / 0 | not-admitted | failed-plan, yield 0 | click cmdAddMartialArt, selectItem lstMartialArts, click cmdOK, selectItem treMartialArts, click cmdImproveMartialArtsRating, answerMessageBox OK |
| `frmCareer#cmdAddSpell_Click` | - | abstained | not captured | none | none | none | abstained, yield 0 | none |

Prompts proved: `frmCareer.cmdImproveInitiation.Click#Message_NotEnoughKarma`, `frmCareer.cmdImproveEDG.Click#Message_ConfirmKarmaExpense`.

#### live-31: `disc-20261130T080102Z-ca1f167d`, exit 1

- Printed: `589 targets, 7 selected, rank done; 1 proven; capture run 20261130T080343Z-7046d95c status 1, coverage valid, 0 failures; rows 2 passed, 1 failed; controls observed 996 -> 996 of 1982, interactions exercised 4 -> 4 of 1053; registry 118 -> 119 entries (1 admitted, 0 duplicates); targets 0 feasible untried, 7 tried, 0 infeasible`
- Execution: capture run `20261130T080343Z-7046d95c`, status 1, coverage valid, 0 failures; canonical capture cache 0 hits, 1 misses, 1 stored, so every canonical side ran live.
- Visual: rows 2 passed, 1 failed.

| Target | Case | Plan outcome | Execution | Visual | Proved (controls / bindings / prompts) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cmdDeleteQuality_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 6 (selectItem): <ten dialogs> has no control 'treQualities'`; `action 7 (click): <ten dialogs> has no control 'cmdDeleteQuality'`; `action 10 (selectItem): <ten dialogs> has no control 'treQualities'`; `action 11 (click): <ten dialogs> has no control 'cmdDeleteQuality'` | none | none | none | invalid-plan, yield 0 | selectItem treQualities, click cmdDeleteQuality, answerMessageBox OK, selectItem treQualities, click cmdDeleteQuality, answerMessageBox No, selectItem treQualities, click cmdDeleteQuality |
| `frmCareer#cmdAddQuality_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 8 (click): frmSelectQuality has no control 'cmdAddQuality'`; `action 14 (click): frmSelectQuality has no control 'cmdAddQuality'`; `action 16 (selectItem): <ten dialogs> has no control 'lstQualities'` | none | none | none | invalid-plan, yield 0 | click cmdAddQuality, selectItem lstQualities, click cmdOK, answerMessageBox OK, click cmdAddQuality, selectItem lstQualities, click cmdOK, answerMessageBox No, click cmdAddQuality, selectItem cboCategory, selectItem lstQualities, click cmdOK |
| `frmCareer#cmdImproveAGI_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 5 (selectTab): 'Karma and Nuyen' is not a known tab text of <ten dialogs>`; `action 7 (click): <ten dialogs> has no control 'cmdKarmaGained'`; `action 8 (setValue): <ten dialogs> has no control 'nudAmount'`; `5 captures, expected 1 to 4` | none | none | none | invalid-plan, yield 0 | click cmdImproveAGI, answerMessageBox OK, click cmdKarmaGained, setValue nudAmount, click cmdOK, click cmdImproveAGI, answerMessageBox No |
| `frmCareer#cmdImproveMAG_Click` | career-Шпала - карьера | proven | executed | finding (mag-confirm) | 0 / 0 / 1 | admitted | proven, yield 1 | click cmdKarmaGained, setValue nudAmount, click cmdOK, click cmdImproveMAG, answerMessageBox No |
| `frmCareer#cmdAddSpell_Click` | - | abstained | not captured | none | none | none | abstained, yield 0 | none |
| `frmCareer#tsCreateSpell_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 9 (contextMenu): frmCreateSpell has no control 'cmdAddSpell'`; `action 16 (contextMenu): frmCreateSpell has no control 'cmdAddSpell'` | none | none | none | invalid-plan, yield 0 | contextMenu cmdAddSpell Create Spell, selectItem cboCategory, setValue txtName, click cmdOK, answerMessageBox Yes, contextMenu cmdAddSpell Create Spell, selectItem cboCategory, setValue txtName, click cmdOK, answerMessageBox Yes, contextMenu cmdAddSpell Create Spell, answerMessageBox OK |
| `frmCareer#cmdImproveInitiation_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 13 (click): <ten dialogs> has no control 'cmdImproveInitiation'`; `action 15 (click): <ten dialogs> has no control 'cmdImproveInitiation'`; `action 17 (click): <ten dialogs> has no control 'cmdImproveInitiation'`; `action 20 (click): <ten dialogs> has no control 'cmdImproveInitiation'` | none | none | none | invalid-plan, yield 0 | click cmdKarmaGained, setValue nudAmount, click cmdOK, click chkInitiationGroup, click chkInitiationOrdeal, click cmdImproveInitiation, answerMessageBox Yes, click cmdImproveInitiation, answerMessageBox Yes, click cmdImproveInitiation, answerMessageBox Yes, click cmdImproveInitiation, answerMessageBox Yes, click cmdImproveInitiation |

Prompts proved: `frmCareer.cmdImproveMAG.Click#Message_ConfirmKarmaExpense`.

The `tsCreateSpell` plan of this discovery was rejected by the validator defect described below, not by the window rule.

#### live-33: `disc-20261130T081943Z-09278674`, exit 1

- Printed: `588 targets, 3 selected, rank done; 0 proven; capture run 20261130T082217Z-26352cec status 1, coverage valid, 0 failures; rows 2 passed, 3 failed; controls observed 996 -> 996 of 1982, interactions exercised 4 -> 4 of 1053; registry 119 -> 121 entries (2 admitted, 0 duplicates); targets 0 feasible untried, 3 tried, 0 infeasible`
- Execution: capture run `20261130T082217Z-26352cec`, status 1, coverage valid, 0 failures; canonical capture cache 0 hits, 2 misses, 2 stored, so every canonical side ran live.
- Visual: rows 2 passed, 3 failed.

| Target | Case | Plan outcome | Execution | Visual | Proved (controls / bindings / prompts) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cmdAddSpell_Click` | career-Шпала - карьера | not-proven | executed | finding (confirm-spell-karma) | 0 / 0 / 0 | admitted | not-proven, yield 0 | click cmdAddSpell, setValue txtSearch, selectItem treSpells, click cmdOK |
| `frmCareer#cmdAddQuality_Click` | career-Шпала - карьера | invalid-plan | not captured: `action 6 (selectItem): <ten dialogs> has no control 'lstQualities'` | none | none | none | invalid-plan, yield 0 | click cmdAddQuality, selectItem cboCategory, selectItem lstQualities, click cmdOK, answerMessageBox No |
| `frmCareer#tsCreateSpell_Click` | career-Шпала - карьера | not-proven | executed | finding (confirm-spend, not-enough-karma) | 0 / 0 / 0 | admitted | not-proven, yield 0 | contextMenu cmdAddSpell Create Spell, selectItem cboCategory, setValue txtName, click cmdOK, answerMessageBox Yes, contextMenu cmdAddSpell Create Spell, selectItem cboCategory, setValue txtName, click cmdOK, answerMessageBox Yes, contextMenu cmdAddSpell Create Spell |

### A validator defect these runs found

live-31's `tsCreateSpell` plan spends karma through two confirmations. It was `invalid-plan` with `action 9 (contextMenu): frmCreateSpell has no control 'cmdAddSpell'`, although the click on `cmdOK` before it closes that dialog. The validator returned to the window before a dialog with `state.messageBox ||= state.stack.pop()!.openerPrompts`. When the closing button's own binding can show a message box, as that of `frmCreateSpell`'s `cmdOK` can, `messageBox` is already `true`, so `pop()` never ran and the validator stayed in the closed dialog. That broke the requirement that a click which closes a dialog returns to the window before it.

The new test "an OK button that can show a message box returns to the form too, whatever opened its dialog" (`workflow/tests/discovery-plan-actions.test.ts`) failed without the fix:

```
not ok 1 - an OK button that can show a message box returns to the form too, whatever opened its dialog
    + actual - expected
    + [
    +   "action 4 (selectTab): 'Street Gear' is not a known tab text of frmSelectGear",
    +   "action 5 (click): frmSelectGear has no control 'cmdAddGear'"
    + ]
    - []
# tests 1
# pass 0
# fail 1
```

With the dialog popped before the message box flag is combined, it passes, as does the whole suite. Replaying the 31 plans that live-18 to live-31 rejected, each with its sealed vocabulary, through the fixed validator makes one valid, that `tsCreateSpell` plan; the other 30 are still rejected.

### The karma balance (live-34)

Apart from its first capture, the spending scenario that live-33 admitted captures only message boxes. live-34 replayed its actions with a main window capture added after each spend, from a case file under `out/`. It is a replay, not an admission.

- Execution: run `20261130T082446Z-e7f29db4`, both sides live (no cache), each performed its 28 actions, coverage valid, 0 failed.
- Visual: `spells-tab`, `after-spend-1` and `after-spend-2` passed (difference 0); the two message box rows failed, as in live-33.
- On the canonical side, `after-spend-1` shows `Quick Mend` among the Health spells and `Karma: 7`; `after-spend-2` shows `Second Mend` too and `Karma: 2`. The character starts with 12.

### What the task asked for

- **A scenario that opens a dialog: admitted.** live-19 admitted `frmCareer#cmdNuyenGained_Click` (it opens `frmExpense`, captures it and closes it with `cmdCancel`; yield 3) and `frmCareer#cmdAddMartialArt_Click` (`frmSelectMartialArt`; yield 7). Both executed; their dialog captures differ (see below).
- **A career scenario that spends karma through its confirmation: admitted in live-33.** `frmCareer#tsCreateSpell_Click`, case `career-Шпала - карьера@frmcareer-tscreatespell-click-ac57cb16`: it opens `Create Spell` from the context menu of `cmdAddSpell`, fills in `frmCreateSpell`, presses `cmdOK` and answers `Yes` to `Are you sure you want to spend 5 Karma on Quick Mend?`. It does so a second time, and the third attempt shows the not-enough-karma box. Both sides performed all 22 actions with coverage valid, and live-34 shows the balance going 12, 7, 2.
  - It was admitted because its captures differ, not for a proof: it is `not-proven` with yield 0. The context menu item and its strip's `Opening` were already proved (live-29), a box after a dialog is accepted proves no prompt, and the third attempt follows a capture of a message box, not of `cmdAddSpell`.
- **Why it needed the fix.** From live-19 to live-31 no admitted plan answered a karma confirmation with `Yes`.
  - Confirmations were shown and proved, then answered `No` or left open: those of the improve buttons of REA, STR, LOG, BOD, CHA, WIL, INT, EDG and MAG, and of joining and leaving a group. A job that needs only the confirmation prompt answers `No`: proving it takes a capture of the box, and the jobs' reasons say that `No` keeps the karma from being spent. Once shown, the prompt is proved and later discoveries no longer aim at it.
  - 17 plans answered `Yes`, and all 17 were `invalid-plan`. One was rejected by the validator defect above. The other 16 are still rejected: each acts again after a karma action, while the validator holds the dialogs that action's binding is recorded to open (see the first finding below).

### Further live findings

These are recorded as observed. This task changed none of them.

- **The window rule against name-resolved openings.** The call graph resolves calls by name. `cmdImproveREA_Click` creates no form itself, yet it and the other karma handlers are recorded as opening ten selection dialogs or more, and the window rule ("an acting action whose binding opens an inventoried form SHALL enter it") enters them. A karma action can therefore be only the last action of a plan on the form, which rejected plans that wanted a second prompt after spending, or that gave karma after a first click (live-22). Inside `frmSelectQuality`, choosing a category or typing in its search box is recorded as opening the same dialogs, which rejected the `cmdAddQuality` plans.
- **Karma added first works.** Plans that add karma with `cmdKarmaGained` before one improve click were valid (the improve buttons of BOD, CHA, WIL, INT in live-28 and MAG in live-31).
- **Prompts proved one path at a time.** The not-enough-karma prompts of REA, STR and LOG were proved with `Skull Carver - career` (5 karma, live-25) and their confirmations with `Шпала - карьера` (12 karma, live-26); each target then named only the prompt left.
- **A shared control name.** The scenario job abstained on `SkillControl#cmdImproveSkill_Click` (live-19), since `SkillGroupControl` has a `cmdImproveSkill` on the same tab and a click on it would prove nothing.
- **A box after a dialog proves no prompt.** `frmCareer#cmdAddSpell_Click` reached its confirmation after a spell was chosen (live-23 and live-29); the box was captured and no prompt was proved, as the design says for a box that opens after a dialog is accepted (also live-33).
- **Items not found.** `selectItem` failed on both sides with the same kind in live-28 (`treSpells=Heal`, `no-item`) and in live-29 and live-30 (`lstMartialArts=Aikido`, `no-change`); the plans were `failed-plan`.
- **Visual differences.** All 32 failed rows of live-18 to live-31 and live-33 are captures of a message box or a dialog that is 5 pixels taller on the candidate side, with the same width (for example 343×147 against 343×152). The scenarios were admitted, and a default `npm start` captures them in its suite. They were not triaged or diagnosed.
- **Seen in the earlier runs:** multiline text boxes take no `setValue` (live-2); a plan without a capture before its acting action proves nothing (live-2, live-4); and two of the sixteen rank jobs named a case that does not exist and failed as `invalid_output` (live-8, live-11), which ended those discoveries with exit 2.

### The karma scenario of the earlier runs on the current build (live-32)

live-32 captured again the scenario that live-16 admitted (below), as the registry renders it. It is a replay of a committed case, not an admission.

- Execution: run `20261130T080456Z-5f84f280`, both sides live (no cache), each performed its 8 actions, coverage valid, 0 failed.
- Visual: 2 rows passed, 0 failed (difference 0).
- On the canonical side, `initiation-before` shows `Joined Group` checked and `Karma: 12`; `initiation-left-group` shows it cleared, `Karma: 11`, and the title marked as changed.
- The inventory over this run exercises `frmCareer.chkJoinGroup.CheckedChanged` (capture `initiation-before`, action `click:chkJoinGroup`) and proves none of its prompts: the plan answers the box before its next capture.

### Committed data

The discoveries of live-18 to live-31 and live-33 added 35 entries to `parity/discovery/registry.json` and `parity/cases/discovered.json`, changed no existing entry, and added 73 attempts to `parity/discovery/attempts.json`. Each set of data is committed with its three files together. The new entries use only the existing fixtures. Their typed values and selected items are game data: a knowledge skill category, a spirit's force and services, spell names, a created spell's category and name, and karma amounts.

### Fixture-tested scope

The fixture and hosted tests of tasks 1.1 to 4.5, recorded in their sections above, cover the behaviour these runs exercised, including hosted controls in plans (4.3), prompts and per-prompt targets (4.4) and fixture facts, `--target` and `--case` (4.5). `npm run workflow:test` passed 843 of 843, with the new test of the validator fix. Those results do not stand in for the live evidence below, and the live evidence does not extend them.

### Live evidence

- A green workflow thread over the whole fixture case file discovered in its stage (live-18), and fourteen aimed discoveries ran from it on the desktop; every canonical side they captured ran live.
- Hosted user controls: plans on `SkillControl`, `SpiritControl` and `ContactControl` controls were valid, executed and admitted (live-18, live-29).
- Prompts: 24 prompts were proved from captured message boxes, and later targets named only the prompts left.
- `--target` and `--case`: the aimed discoveries ranked only the named targets and planned only on the named case.
- Dialogs: `frmExpense` and `frmSelectMartialArt` were opened, captured and cancelled in admitted scenarios (live-19).
- A context menu proof: `contextMenu cmdAddSpell Create Spell` proved the strip's `Opening` and the item's `Click` (live-29).
- Karma: a discovery admitted a career scenario that spends karma through its confirmation (live-33), and its replay shows the balance (live-34). The committed scenario of live-16 still spends karma on both sides (live-32).
- The validator fix: a plan that goes on after a dialog whose `cmdOK` can show a message box was valid and executed on both sides (live-33).

### Unverified

- A discovery proving something new with a scenario that spends karma: the spending scenario was admitted for its visual difference.
- A plan that acts on the form after a karma action, such as undoing the expense: the window rule rejects it.
- A radio button `click` in a live discovery plan: no plan proposed one.
- The canonical-side `selectTab` timeout of live-16: it happened once and did not recur in one re-run (live-17). Its cause was not investigated.
- The loop's saturation decision live: no `npm run loop` ran.
- The visual differences of the message boxes and dialogs: not triaged, diagnosed or repaired.

### Earlier runs, before tasks 4.3 to 4.5

The following runs were made before the branch held tasks 4.3 to 4.5: with inventory schema version 3, without hosted user controls in plans, without prompts in targets and proofs, and without fixture facts, `--target` or `--case`. Their coverage totals, targets, attempts and yield labels describe that workflow. Their registry entries and attempts are still committed.

#### Setup of the earlier runs

The profile was as above, except that `discovery.targets` was 4 and `agents.modelPool` the default 2 for live-1 and live-2 and 5 from live-3 on. Each discovery after live-1 passed `--targets 10`. Every canonical side ran live (0 cache hits). Before the runs the registry held 2 tab-selection entries admitted for an earlier source, and `attempts.json` did not exist.

**The thread of live-1 was narrowed** to two cases (`build-Diego_v_alpha2_by_bessgeor`, `career-facemage_Sam_career`) and one capture (`--capture common`). It is the baseline of live-1 to live-16, so their "before" totals (240 of 1982 controls, 0 of 1053 bindings, 695 targets) are far below what the whole fixture case file observes (996 and 4 in live-18). Many controls and tab pages their scenarios count as new are ones the fixture cases already show, and their yields count them.

live-16 passed `--targets 6` and a `--case-file` naming a copy of `parity/cases/characters.json` under `out/` that keeps only the `Шпала - карьера.chum` character: the career fixture with the most karma (12; `Skull Carver - career` holds 5, `technotest - career` 1) and the only one saved as a group member. live-17 re-ran one case of live-16 with `npm run parity` to classify a failure.

#### Commands of the earlier runs

| Command | Result |
| --- | --- |
| `sha256sum bin/ChummerGenSR4.exe`, before the runs | `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56` |
| live-1: `npm start -- --case build-Diego_v_alpha2_by_bessgeor,career-facemage_Sam_career --capture common --no-repair`, thread `wf-20261129T233843Z-694525a4` | Exit 0, `Outcome: verified_for_scope; 0 of 0 clusters fixed`, elapsed 16.6 min. Its discovery stage ran `disc-wf-20261129T233843Z-694525a4` (exit 0). See below. |
| live-2 to live-15: `npm run discover -- --from wf-20261129T233843Z-694525a4 --targets 10`, fourteen times one after another | Exit statuses 0, 1, 0, 1, 0, 1, 2, 0, 0, 2, 0, 1, 1, 1 (live-2 to live-15). See the tables below. |
| `sha256sum bin/ChummerGenSR4.exe`, after live-15 | `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56` |
| `npm run workflow:typecheck` (with the registry, its case file and `attempts.json` of live-1 to live-15 committed) | Passed (exit 0). |
| `npm run workflow:test` (same tree) | Passed: `# tests 808`, `# pass 808`, `# fail 0`, `# cancelled 0`, `# skipped 0`. |
| `npm run openspec:validate` | Passed: `Totals: 19 passed, 0 failed (19 items)`. |
| `sha256sum bin/ChummerGenSR4.exe`, before live-16 | `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56` |
| live-16: `npm run discover -- --from wf-20261129T233843Z-694525a4 --targets 6 --case-file out/karma/characters.json` | Exit 2, thread `disc-20261130T054205Z-d1e857fe`. See below. |
| live-17: `npm run parity -- --case-file out/discovery/threads/disc-20261130T054205Z-d1e857fe/cases.json --case "career-Шпала - карьера@frmcareer-cmdaddmartialart-click-7ba2f940" --settings-overlay <overlay> --ui-tree` | Exit 1, run `20261130T055440Z-688b59ca`. See live-16. |
| `sha256sum bin/ChummerGenSR4.exe`, after live-17 | `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56` |
| `npm run workflow:typecheck` (with the registry, its case file and `attempts.json` of live-1 to live-16) | Passed (exit 0). |
| `npm run workflow:test` (same tree) | Passed: `# tests 808`, `# pass 808`, `# fail 0`, `# cancelled 0`, `# skipped 0`. |
| `npm run openspec:validate` (with this section and the task checked) | Passed: `Totals: 19 passed, 0 failed (19 items)`. |

Every candidate build and capture run printed `Canonical SHA-256 before` and `after` as `9ff3009946f0212842eb5aa803c3d8e1697752040229f52b25f584e7b0ae9e56`, and every staged canonical copy had the same hash (32 hash lines up to live-15 and 4 in live-16 and live-17, none different).

#### The green thread (live-1)

Execution, per planned case:

- `build-Diego_v_alpha2_by_bessgeor`: capture run `20261129T233856Z-924ecfd3`, status 0, coverage valid (contiguous, 0 failures, 6 optional absent); canonical side live.
- `career-facemage_Sam_career`: capture run `20261129T234016Z-37d3e020`, status 0, coverage valid (contiguous, 0 failures, 6 optional absent); canonical side live.

Visual, per planned case: `common` passed in both (1 passed, 0 failed); both compares had status 0 (clear, 0 discrepancies in 0 groups); completeness 16 planned, 1 reported, 15 filtered for Diego, and 23 planned, 1 reported, 22 filtered for facemage, 0 analysis-failed, execution-lost or unaccounted in either.

`Triage: 0 discrepancies in 0 clusters (0 new), 0 other findings`. `Inventory: 69 classes (10 active, 42 reachable), controls observed 240/1982, interactions exercised 0/1053, tuples observed 2/2, unresolved 0`. The thread then discovered (`Discovery thread disc-wf-20261129T233843Z-694525a4: baseline wf-20261129T233843Z-694525a4, 4 targets at most.`), printed `Discovery: disc-wf-20261129T233843Z-694525a4 exit 0; 4 admitted (…), 0 differing` and concluded.

#### Coverage and out-of-reach counts of the earlier runs

Before, from the baseline inventory of `wf-20261129T233843Z-694525a4`: 695 targets; controls observed 240 of 1982 active; bindings exercised 0 of 1053 active; 335 bindings out of the actions' reach. By event: `AfterCheck` 4, `BeforeCheck` 2, `Click` 139, `ColumnClick` 2, `DoubleClick` 26, `DragDrop` 1, `DragEnter` 1, `DragOver` 11, `DropDown` 6, `DropDownOpening` 12, `Enter` 1, `KeyDown` 36, `KeyUp` 10, `Leave` 1, `MouseDown` 45, `Opening` 38. By control type: `ComboBox` 7, `ContextMenuStrip` 38, `Form` 2, `Label` 2, `ListBox` 17, `ListView` 5, `PictureBox` 7, `TextBox` 22, `ToolStripButton` 3, `ToolStripMenuItem` 159, `TreeView` 73.

Each discovery's own line (`controls observed 240 -> …`, `interactions exercised 0 -> …`) counts the baseline plus that discovery's scenarios. Taken together, the baseline and the 84 registry entries admitted for this source hash (`04bca6ce…`) prove 1307 of the 1982 active controls (240 before) and 76 of the 1053 active bindings (0 before). The out-of-reach counts are a property of the baseline inventory and stayed 335 with the same breakdown in every discovery, live-16 included. The registry went from 2 to 86 entries. `attempts.json` records 130 targets with one attempt each: 84 `admitted`, 12 `no-new-proof`, 13 `failed-plan`, 18 `invalid-plan`, 2 `abstained`, 1 `execution-failed`. live-15 counted 608 targets left after the covered ones (`539 feasible untried, 63 tried`) and 96 covered targets. live-16, whose fixture case file held one career case, counted 599 targets: `372 feasible untried, 45 tried, 182 infeasible` (the `frmCreate` targets have no case in that file).

#### Each discovery and each plan of the earlier runs

"Execution" is the scenario's execution outcome; "Visual" is its visual outcome from the run's `results.json`; "Yield label" is the `discovery` label of the scenario's eval record (`eval-record/scenario` in `out/workflow/store.sqlite`). The acting actions are listed without `selectTab`, `waitFor`, `wait` and `capture`. Each discovery run's execution outcome is given apart from its rows. Up to live-15, every capture run with status 2 and invalid coverage owes it only to the `failed-plan` scenarios named in its table: each invalid-coverage reason is the failure of one side of such a scenario, checked against `discovery.json`. live-16's one reason is the `execution-failed` scenario described with it. Each discovery's exit status is as printed.

##### live-1: `disc-wf-20261129T233843Z-694525a4`, exit 0

- Printed: `Discovery: 695 targets, 4 selected, rank done; 4 proven; capture run 20261129T235125Z-211ccf7f status 0, coverage valid, 0 failures; rows 11 passed, 0 failed; controls observed 240 -> 461 of 1982, interactions exercised 0 -> 3 of 1053; registry 2 -> 6 entries (4 admitted, 0 duplicates); targets 672 feasible untried, 4 tried, 19 infeasible`
- Execution: capture run `20261129T235125Z-211ccf7f`, status 0, coverage valid, 0 failures; canonical capture cache 0 hits, 4 misses, 4 stored, so every canonical side ran live.
- Visual: rows 11 passed, 0 failed.

| Target | Plan outcome | Execution | Visual | Proved (controls / bindings) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer.tabCharacterTabs#selection` | proven | executed | clear | 65 / 1 | admitted | proven, yield 66 | none |
| `frmCreate.tabCharacterTabs#selection` | proven | executed | clear | 66 / 1 | admitted | proven, yield 67 | none |
| `frmCareer.tabStreetGearTabs#selection` | proven | executed | clear | 98 / 1 | admitted | proven, yield 99 | none |
| `frmCareer/tabCharacterInfo` | proven | executed | clear | 41 / 0 | admitted | proven, yield 41 | none |

##### live-2: `disc-20261129T235535Z-5acfb2b5`, exit 0

- Printed: `Discovery: 686 targets, 10 selected, rank done; 2 proven; capture run 20261130T000419Z-c5448ce2 status 2, coverage invalid, 8 failures; rows 8 passed, 0 failed; controls observed 240 -> 240 of 1982, interactions exercised 0 -> 2 of 1053; registry 6 -> 8 entries (2 admitted, 0 duplicates); targets 664 feasible untried, 10 tried, 12 infeasible`
- Execution: capture run `20261130T000419Z-c5448ce2`, status 2, coverage invalid, 8 failures (each reason a failure of one side of a `failed-plan` scenario: 4 scenarios × 2 sides); canonical capture cache 0 hits, 10 misses, 6 stored, so every canonical side ran live.
- Visual: rows 8 passed, 0 failed.

| Target | Plan outcome | Execution | Visual | Proved (controls / bindings) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#txtAge_TextChanged` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | setValue txtAge |
| `frmCareer#txtAlias_TextChanged` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | setValue txtAlias |
| `frmCareer#txtBackground_TextChanged` | failed-plan | failed-plan: both sides, action 2 `setValue:txtBackground=Grew up in the Redmond Barrens and le` (wrong-type) | none | 0 / 0 | not-admitted | failed-plan, yield 0 | setValue txtBackground |
| `frmCareer#txtCharacterName_TextChanged` | not-proven | executed | clear | 0 / 0 | not-admitted | not-proven, yield 0 | setValue txtCharacterName |
| `frmCareer#txtConcept_TextChanged` | failed-plan | failed-plan: both sides, action 2 `setValue:txtConcept=Face mage negotiator` (wrong-type) | none | 0 / 0 | not-admitted | failed-plan, yield 0 | setValue txtConcept |
| `frmCareer#txtDescription_TextChanged` | failed-plan | failed-plan: both sides, action 2 `setValue:txtDescription=Tall, lean elf with silver-streaked ` (wrong-type) | none | 0 / 0 | not-admitted | failed-plan, yield 0 | setValue txtDescription |
| `frmCareer#txtEyes_TextChanged` | not-proven | executed | clear | 0 / 0 | not-admitted | not-proven, yield 0 | setValue txtEyes |
| `frmCareer#txtHair_TextChanged` | not-proven | executed | clear | 0 / 0 | not-admitted | not-proven, yield 0 | setValue txtHair |
| `frmCareer#txtHeight_TextChanged` | not-proven | executed | clear | 0 / 0 | not-admitted | not-proven, yield 0 | setValue txtHeight |
| `frmCareer#txtNotes_TextChanged` | failed-plan | failed-plan: both sides, action 2 `setValue:txtNotes=Scenario note text` (wrong-type) | none | 0 / 0 | not-admitted | failed-plan, yield 0 | setValue txtNotes |

##### live-3: `disc-20261130T001003Z-b7bb38c7`, exit 1

- Printed: `Discovery: 684 targets, 10 selected, rank done; 9 proven; capture run 20261130T001928Z-d90e12d7 status 2, coverage invalid, 2 failures; rows 19 passed, 3 failed; controls observed 240 -> 393 of 1982, interactions exercised 0 -> 12 of 1053; registry 8 -> 17 entries (9 admitted, 0 duplicates); targets 651 feasible untried, 18 tried, 15 infeasible`
- Execution: capture run `20261130T001928Z-d90e12d7`, status 2, coverage invalid, 2 failures (each reason a failure of one side of a `failed-plan` scenario: 1 scenarios × 2 sides); canonical capture cache 0 hits, 10 misses, 9 stored, so every canonical side ran live.
- Visual: rows 19 passed, 3 failed.

| Target | Plan outcome | Execution | Visual | Proved (controls / bindings) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cmdAddContact_Click` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | click cmdAddContact |
| `frmCreate#cmdAddContact_Click` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | click cmdAddContact |
| `frmCreate.tabStreetGearTabs#selection` | proven | executed | clear | 63 / 1 | admitted | proven, yield 64 | none |
| `frmCareer#cboSkillFilter_SelectedIndexChanged` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | selectItem cboSkillFilter |
| `frmCareer#cmdAddArmor_Click` | proven | executed | finding (select-armor-dialog) | 26 / 2 | admitted | proven, yield 28 | click cmdAddArmor, click cmdCancel |
| `frmCareer#cmdAddEnemy_Click` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | click cmdAddEnemy |
| `frmCareer#cmdAddGear_Click` | proven | executed | finding (select-gear-dialog) | 31 / 2 | admitted | proven, yield 33 | click cmdAddGear, click cmdCancel |
| `frmCareer#cmdAddKnowledgeSkill_Click` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | click cmdAddKnowledgeSkill |
| `frmCareer#cmdAddQuality_Click` | failed-plan | failed-plan: both sides, action 0 `waitFor:Qualities` (timeout) | none | 0 / 0 | not-admitted | failed-plan, yield 0 | click cmdAddQuality, click cmdCancel |
| `frmCareer#cmdAddWeapon_Click` | proven | executed | finding (select-weapon-dialog) | 33 / 2 | admitted | proven, yield 35 | click cmdAddWeapon, click cmdCancel |

##### live-4: `disc-20261130T002834Z-708bcdd1`, exit 0

- Printed: `Discovery: 670 targets, 10 selected, rank done; 2 proven; capture run 20261130T003718Z-7997c5d6 status 0, coverage valid, 0 failures; rows 10 passed, 0 failed; controls observed 240 -> 240 of 1982, interactions exercised 0 -> 2 of 1053; registry 17 -> 19 entries (2 admitted, 0 duplicates); targets 639 feasible untried, 19 tried, 12 infeasible`
- Execution: capture run `20261130T003718Z-7997c5d6`, status 0, coverage valid, 0 failures; canonical capture cache 0 hits, 8 misses, 8 stored, so every canonical side ran live.
- Visual: rows 10 passed, 0 failed.

| Target | Plan outcome | Execution | Visual | Proved (controls / bindings) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ContactControl#nudConnection_ValueChanged` | invalid-plan | not captured: `action 3 (setValue): frmCreate has no control 'nudConnection'` | none | none | none | invalid-plan, yield 0 | setValue nudConnection |
| `ContactControl#nudLoyalty_ValueChanged` | invalid-plan | not captured: `action 3 (setValue): frmCreate has no control 'nudLoyalty'` | none | none | none | invalid-plan, yield 0 | setValue nudLoyalty |
| `frmCreate#nudAGI_ValueChanged` | not-proven | executed | clear | 0 / 0 | not-admitted | not-proven, yield 0 | setValue nudAGI |
| `frmCreate#nudBOD_ValueChanged` | not-proven | executed | clear | 0 / 0 | not-admitted | not-proven, yield 0 | setValue nudBOD |
| `frmCreate#nudCHA_ValueChanged` | not-proven | executed | clear | 0 / 0 | not-admitted | not-proven, yield 0 | setValue nudCHA |
| `frmCreate#nudEDG_ValueChanged` | not-proven | executed | clear | 0 / 0 | not-admitted | not-proven, yield 0 | setValue nudEDG |
| `frmCreate#nudINT_ValueChanged` | not-proven | executed | clear | 0 / 0 | not-admitted | not-proven, yield 0 | setValue nudINT |
| `frmCreate#nudLOG_ValueChanged` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | setValue nudLOG |
| `frmCreate#nudNuyen_ValueChanged` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | setValue nudNuyen |
| `frmCreate#nudREA_ValueChanged` | not-proven | executed | clear | 0 / 0 | not-admitted | not-proven, yield 0 | setValue nudREA |

##### live-5: `disc-20261130T004320Z-0d5c9210`, exit 1

- Printed: `Discovery: 668 targets, 10 selected, rank done; 4 proven; capture run 20261130T005237Z-925460ac status 2, coverage invalid, 6 failures; rows 11 passed, 4 failed; controls observed 240 -> 268 of 1982, interactions exercised 0 -> 6 of 1053; registry 19 -> 23 entries (4 admitted, 0 duplicates); targets 614 feasible untried, 27 tried, 27 infeasible`
- Execution: capture run `20261130T005237Z-925460ac`, status 2, coverage invalid, 6 failures (each reason a failure of one side of a `failed-plan` scenario: 3 scenarios × 2 sides); canonical capture cache 0 hits, 8 misses, 5 stored, so every canonical side ran live.
- Visual: rows 11 passed, 4 failed.

| Target | Plan outcome | Execution | Visual | Proved (controls / bindings) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ContactControl#cmdDelete_Click` | invalid-plan | not captured: `action 3 (click): frmCareer has no control 'cmdDelete'`; `action 4 (answerMessageBox): no acting action before it since the last tab selection can show a message box` | none | none | none | invalid-plan, yield 0 | click cmdDelete, answerMessageBox No |
| `ContactControl#cmdGroup_Click` | invalid-plan | not captured: `action 3 (click): frmCareer has no control 'cmdGroup'`; `action 6 (click): frmCareer has no control 'cmdCancel'` | none | none | none | invalid-plan, yield 0 | click cmdGroup, click cmdCancel |
| `frmCareer#ContextMenu_Opening` | not-proven | executed | clear | 0 / 0 | not-admitted | not-proven, yield 0 | selectItem treGear, contextMenu cmdDeleteGear Sell Item |
| `frmCareer#chkArmorEquipped_CheckedChanged` | proven | executed | clear | 6 / 1 | admitted | proven, yield 7 | selectItem treArmor, click chkArmorEquipped |
| `frmCareer#chkCommlinks_CheckedChanged` | failed-plan | failed-plan: both sides, action 7 `waitFor:Selected Gear` (timeout) | clear | 0 / 0 | not-admitted | failed-plan, yield 0 | click chkCommlinks, click chkCommlinks |
| `frmCareer#cmdAddArmorBundle_Click` | proven | executed | finding (bundle-dialog) | 4 / 1 | admitted | proven, yield 5 | click cmdAddArmorBundle, setValue txtValue, click cmdOK |
| `frmCareer#cmdAddBioware_Click` | failed-plan | failed-plan: both sides, action 4 `waitFor:Additional Discount:` (timeout) | clear | 0 / 0 | not-admitted | failed-plan, yield 0 | click cmdAddBioware, click cmdCancel |
| `frmCareer#cmdAddCyberware_Click` | failed-plan | failed-plan: both sides, action 4 `waitFor:Additional Discount:` (timeout) | clear | 0 / 0 | not-admitted | failed-plan, yield 0 | click cmdAddCyberware, click cmdCancel |
| `frmCareer#cmdAddExoticSkill_Click` | proven | executed | finding (select-exotic-skill, skills-after-exotic) | 4 / 2 | admitted | proven, yield 6 | click cmdAddExoticSkill, click cmdCancel |
| `frmCareer#cmdAddLifestyle_Click` | proven | executed | finding (select-lifestyle-dialog) | 14 / 2 | admitted | proven, yield 16 | click cmdAddLifestyle, click cmdCancel |

##### live-6: `disc-20261130T010012Z-e6ba89eb`, exit 0

- Printed: `Discovery: 659 targets, 10 selected, rank done; 6 proven; capture run 20261130T010748Z-aaf2e098 status 0, coverage valid, 0 failures; rows 12 passed, 0 failed; controls observed 240 -> 317 of 1982, interactions exercised 0 -> 4 of 1053; registry 23 -> 29 entries (6 admitted, 0 duplicates); targets 618 feasible untried, 33 tried, 8 infeasible`
- Execution: capture run `20261130T010748Z-aaf2e098`, status 0, coverage valid, 0 failures; canonical capture cache 0 hits, 6 misses, 6 stored, so every canonical side ran live.
- Visual: rows 12 passed, 0 failed.

| Target | Plan outcome | Execution | Visual | Proved (controls / bindings) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `PetControl/-` | invalid-plan | not captured: `action 4 (waitFor): 'Add Pet' is not a known label` | none | none | none | invalid-plan, yield 0 | click cmdAddPet |
| `PetControl#txtName_TextChanged` | invalid-plan | not captured: `action 4 (waitFor): 'Add Pet' is not a known label`; `action 7 (setValue): frmSelectAttribute or frmSelectItem or frmSelectMentorSpirit or frmSelectNumber or frmSelectSide or frmSelectSkill or frmSelectSkillGroup or frmSelectSpell or frmSelectText or frmSelectWeaponCategory has no control 'txtContactName'`; `action 8 (waitFor): 'Add Pet' is not a known label` | none | none | none | invalid-plan, yield 0 | click cmdAddPet, setValue txtContactName |
| `PowerControl/-` | proven | executed | clear | 15 / 0 | admitted | proven, yield 15 | saveReload |
| `SpiritControl/-` | proven | executed | clear | 35 / 1 | admitted | proven, yield 36 | click cmdAddSpirit |
| `frmCreate#cboSkillFilter_SelectedIndexChanged` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | selectItem cboSkillFilter |
| `frmCreate#cmdAddKnowledgeSkill_Click` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | click cmdAddKnowledgeSkill |
| `frmCreate#cmdAddPet_Click` | invalid-plan | not captured: `action 4 (waitFor): 'Add Pet' is not a known label`; `action 8 (waitFor): 'Add Pet' is not a known label` | none | none | none | invalid-plan, yield 0 | click cmdAddPet |
| `frmCreate#cmdAddSpirit_Click` | proven | executed | clear | 35 / 1 | admitted | proven, yield 36 | click cmdAddSpirit |
| `frmCreate#cmdAddSprite_Click` | proven | executed | clear | 37 / 1 | admitted | proven, yield 38 | click cmdAddSprite |
| `PetControl#cmdDelete_Click` | invalid-plan | not captured: `action 8 (click): frmSelectAttribute or frmSelectItem or frmSelectMentorSpirit or frmSelectNumber or frmSelectSide or frmSelectSkill or frmSelectSkillGroup or frmSelectSpell or frmSelectText or frmSelectWeaponCategory has no control 'cmdDelete'` | none | none | none | invalid-plan, yield 0 | click cmdAddPet, click cmdDelete, answerMessageBox Yes |

##### live-7: `disc-20261130T011432Z-f9fd58b0`, exit 1

- Printed: `Discovery: 652 targets, 10 selected, rank done; 8 proven; capture run 20261130T012408Z-7025d8bd status 2, coverage invalid, 2 failures; rows 14 passed, 5 failed; controls observed 240 -> 337 of 1982, interactions exercised 0 -> 9 of 1053; registry 29 -> 37 entries (8 admitted, 0 duplicates); targets 607 feasible untried, 37 tried, 8 infeasible`
- Execution: capture run `20261130T012408Z-7025d8bd`, status 2, coverage invalid, 2 failures (each reason a failure of one side of a `failed-plan` scenario: 1 scenarios × 2 sides); canonical capture cache 0 hits, 9 misses, 8 stored, so every canonical side ran live.
- Visual: rows 14 passed, 5 failed.

| Target | Plan outcome | Execution | Visual | Proved (controls / bindings) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer/tabCalendar` | proven | executed | clear | 5 / 0 | admitted | proven, yield 5 | none |
| `frmCareer/tabKarma` | proven | executed | clear | 12 / 0 | admitted | proven, yield 12 | none |
| `frmCareer/tabNotes` | proven | executed | clear | 2 / 0 | admitted | proven, yield 2 | none |
| `frmCareer#chkPhysicalCM_CheckedChanged` | proven | executed | clear | 43 / 1 | admitted | proven, yield 44 | click chkPhysicalCM3 |
| `frmCareer#chkStunCM_CheckedChanged` | invalid-plan | not captured: `action 8 (click): frmSelectAttribute or frmSelectItem or frmSelectMentorSpirit or frmSelectNumber or frmSelectSide or frmSelectSkill or frmSelectSkillGroup or frmSelectSpell or frmSelectText or frmSelectWeaponCategory has no control 'chkStunCM1'` | none | none | none | invalid-plan, yield 0 | click chkStunCM1, click chkStunCM1 |
| `frmCareer#cmdAddImprovement_Click` | proven | executed | finding (create-improvement-dialog) | 17 / 2 | admitted | proven, yield 19 | click cmdAddImprovement, click cmdCancel |
| `frmCareer#cmdAddWeek_Click` | proven | executed | finding (calendar-start-dialog) | 14 / 2 | admitted | proven, yield 16 | click cmdAddWeek, click cmdOK |
| `frmCareer#cmdChangeStartWeek_Click` | proven | executed | finding (change-start-dialog) | 14 / 2 | admitted | proven, yield 16 | click cmdAddWeek, click cmdOK, click cmdChangeStartWeek, click cmdCancel |
| `frmCareer#cmdKarmaGained_Click` | proven | executed | finding (karma-gained-expense) | 21 / 2 | admitted | proven, yield 23 | click cmdKarmaGained, click cmdCancel |
| `frmCareer#cmdKarmaSpent_Click` | failed-plan | failed-plan: both sides, action 6 `setValue:nudAmount=1` (no-change) | finding (karma-spent-dialog) | 0 / 0 | not-admitted | failed-plan, yield 0 | click cmdKarmaSpent, setValue nudAmount, click cmdOK |

##### live-8: `disc-20261130T012958Z-d2d01b12`, exit 2

- Printed: `Discovery: 640 targets, 0 selected, rank failed; 0 proven; no capture run; controls observed 240 -> 240 of 1982, interactions exercised 0 -> 0 of 1053; registry 37 -> 37 entries (0 admitted, 0 duplicates)`
- Rank job failed: `rank: invalid_output: The answer is not valid: ranking of frmCareer#chkActiveCommlink_CheckedChanged: 'career-hacker' is not a fixture case; ranking of frmCareer#nudResponse_ValueChanged: 'career-hacker' is not a fixture case`

##### live-9: `disc-20261130T013738Z-12666718`, exit 0

- Printed: `Discovery: 640 targets, 10 selected, rank done; 8 proven; capture run 20261130T014922Z-0067756e status 2, coverage invalid, 2 failures; rows 12 passed, 0 failed; controls observed 240 -> 329 of 1982, interactions exercised 0 -> 3 of 1053; registry 37 -> 45 entries (8 admitted, 0 duplicates); targets 580 feasible untried, 40 tried, 20 infeasible`
- Execution: capture run `20261130T014922Z-0067756e`, status 2, coverage invalid, 2 failures (each reason a failure of one side of a `failed-plan` scenario: 1 scenarios × 2 sides); canonical capture cache 0 hits, 9 misses, 8 stored, so every canonical side ran live.
- Visual: rows 12 passed, 0 failed.

| Target | Plan outcome | Execution | Visual | Proved (controls / bindings) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCreate/tabOtherInfo` | proven | executed | clear | 39 / 0 | admitted | proven, yield 39 | none |
| `frmCreate/tabStreetGear/tabGear` | proven | executed | clear | 25 / 0 | admitted | proven, yield 25 | none |
| `frmCreate/tabStreetGear/tabPets` | proven | executed | clear | 3 / 0 | admitted | proven, yield 3 | none |
| `frmCareer/tabAdept` | proven | executed | clear | 5 / 0 | admitted | proven, yield 5 | none |
| `frmCreate#cboStream_SelectedIndexChanged` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | selectItem cboStream |
| `frmCreate#cboTradition_SelectedIndexChanged` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | selectItem cboTradition |
| `frmCreate#chkArmorEquipped_CheckedChanged` | invalid-plan | not captured: `action 8 (click): frmSelectAttribute or frmSelectItem or frmSelectMentorSpirit or frmSelectNumber or frmSelectSide or frmSelectSkill or frmSelectSkillGroup or frmSelectSpell or frmSelectText or frmSelectWeaponCategory has no control 'chkArmorEquipped'` | none | none | none | invalid-plan, yield 0 | selectItem treArmor, click chkArmorEquipped |
| `frmCreate#cmdAddEnemy_Click` | failed-plan | failed-plan: both sides, action 3 `waitFor:Connection:` (timeout) | clear | 0 / 0 | not-admitted | failed-plan, yield 0 | click cmdAddEnemy |
| `frmCreate#treArmor_AfterSelect` | proven | executed | clear | 6 / 1 | admitted | proven, yield 7 | selectItem treArmor |
| `frmCreate#treGear_AfterSelect` | proven | executed | clear | 34 / 0 | admitted | proven, yield 34 | selectItem treGear |

##### live-10: `disc-20261130T015423Z-90c543f6`, exit 0

- Printed: `Discovery: 634 targets, 10 selected, rank done; 8 proven; capture run 20261130T020400Z-f3722048 status 2, coverage invalid, 2 failures; rows 13 passed, 0 failed; controls observed 240 -> 314 of 1982, interactions exercised 0 -> 5 of 1053; registry 45 -> 53 entries (8 admitted, 0 duplicates); targets 560 feasible untried, 44 tried, 30 infeasible`
- Execution: capture run `20261130T020400Z-f3722048`, status 2, coverage invalid, 2 failures (each reason a failure of one side of a `failed-plan` scenario: 1 scenarios × 2 sides); canonical capture cache 0 hits, 9 misses, 8 stored, so every canonical side ran live.
- Visual: rows 13 passed, 0 failed.

| Target | Plan outcome | Execution | Visual | Proved (controls / bindings) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cboStream_SelectedIndexChanged` | proven | executed | clear | 29 / 1 | admitted | proven, yield 30 | selectItem cboStream |
| `frmCareer/tabTechnomancer` | proven | executed | clear | 29 / 0 | admitted | proven, yield 29 | none |
| `frmCareer#cboComplexFormAttribute_SelectedIndexChanged` | abstained | not captured | none | none | none | abstained, yield 0 | none |
| `frmCareer#cboComplexFormSkill_SelectedIndexChanged` | proven | executed | clear | 29 / 1 | admitted | proven, yield 30 | selectItem cboComplexFormSkill |
| `frmCareer#cboTradition_SelectedIndexChanged` | proven | executed | clear | 25 / 1 | admitted | proven, yield 26 | selectItem cboTradition |
| `frmCareer#treArmor_AfterSelect` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | selectItem treArmor, selectItem treArmor |
| `frmCareer#treComplexForms_AfterSelect` | proven | executed | clear | 29 / 0 | admitted | proven, yield 29 | selectItem treComplexForms |
| `frmCareer#treGear_AfterSelect` | proven | executed | clear | 12 / 1 | admitted | proven, yield 13 | selectItem treGear |
| `frmCareer#treLifestyles_AfterSelect` | proven | executed | clear | 8 / 0 | admitted | proven, yield 8 | selectItem treLifestyles |
| `frmCareer#treQualities_AfterSelect` | failed-plan | failed-plan: both sides, action 0 `waitFor:Qualities` (timeout) | none | 0 / 0 | not-admitted | failed-plan, yield 0 | selectItem treQualities |

##### live-11: `disc-20261130T020930Z-4c91b217`, exit 2

- Printed: `Discovery: 628 targets, 0 selected, rank failed; 0 proven; no capture run; controls observed 240 -> 240 of 1982, interactions exercised 0 -> 0 of 1053; registry 53 -> 53 entries (0 admitted, 0 duplicates)`
- Rank job failed: `rank: invalid_output: The answer is not valid: ranking of frmCareer#chkActiveCommlink_CheckedChanged: 'career-hacker? no' is not a fixture case`

##### live-12: `disc-20261130T021740Z-3fa25dae`, exit 0

- Printed: `Discovery: 628 targets, 10 selected, rank done; 8 proven; capture run 20261130T022617Z-b789e9d1 status 0, coverage valid, 0 failures; rows 14 passed, 0 failed; controls observed 240 -> 493 of 1982, interactions exercised 0 -> 6 of 1053; registry 53 -> 61 entries (8 admitted, 0 duplicates); targets 572 feasible untried, 49 tried, 7 infeasible`
- Execution: capture run `20261130T022617Z-b789e9d1`, status 0, coverage valid, 0 failures; canonical capture cache 0 hits, 8 misses, 8 stored, so every canonical side ran live.
- Visual: rows 14 passed, 0 failed.

| Target | Plan outcome | Execution | Visual | Proved (controls / bindings) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#treCyberware_AfterSelect` | proven | executed | clear | 30 / 1 | admitted | proven, yield 31 | selectItem treCyberware |
| `frmCareer#treSpells_AfterSelect` | proven | executed | clear | 9 / 1 | admitted | proven, yield 10 | selectItem treSpells |
| `frmCareer#treVehicles_AfterSelect` | proven | executed | clear | 84 / 0 | admitted | proven, yield 84 | selectItem treVehicles |
| `frmCareer#treWeapons_AfterSelect` | proven | executed | clear | 15 / 0 | admitted | proven, yield 15 | selectItem treWeapons |
| `frmCreate#treCyberware_AfterSelect` | proven | executed | clear | 30 / 1 | admitted | proven, yield 31 | selectItem treCyberware |
| `frmCreate#treLifestyles_AfterSelect` | invalid-plan | not captured: `action 8 (selectItem): frmSelectAttribute or frmSelectItem or frmSelectMentorSpirit or frmSelectNumber or frmSelectSide or frmSelectSkill or frmSelectSkillGroup or frmSelectSpell or frmSelectText or frmSelectWeaponCategory has no control 'treLifestyles'` | none | none | none | invalid-plan, yield 0 | selectItem treLifestyles, selectItem treLifestyles |
| `frmCreate#treSpells_AfterSelect` | proven | executed | clear | 9 / 1 | admitted | proven, yield 10 | selectItem treSpells |
| `frmCreate#treVehicles_AfterSelect` | proven | executed | clear | 62 / 1 | admitted | proven, yield 63 | selectItem treVehicles |
| `frmCreate#treWeapons_AfterSelect` | proven | executed | clear | 14 / 1 | admitted | proven, yield 15 | selectItem treWeapons |
| `PowerControl#cmdDelete_Click` | invalid-plan | not captured: `action 4 (click): frmCreate has no control 'cmdDelete'`; `action 5 (answerMessageBox): no acting action before it since the last tab selection can show a message box` | none | none | none | invalid-plan, yield 0 | click cmdDelete, answerMessageBox No |

##### live-13: `disc-20261130T023154Z-6024066f`, exit 1

- Printed: `Discovery: 620 targets, 10 selected, rank done; 4 proven; capture run 20261130T023947Z-5f937713 status 2, coverage invalid, 2 failures; rows 10 passed, 4 failed; controls observed 240 -> 274 of 1982, interactions exercised 0 -> 5 of 1053; registry 61 -> 65 entries (4 admitted, 0 duplicates); targets 561 feasible untried, 53 tried, 6 infeasible`
- Execution: capture run `20261130T023947Z-5f937713`, status 2, coverage invalid, 2 failures (each reason a failure of one side of a `failed-plan` scenario: 1 scenarios × 2 sides); canonical capture cache 0 hits, 6 misses, 5 stored, so every canonical side ran live.
- Visual: rows 10 passed, 4 failed.

| Target | Plan outcome | Execution | Visual | Proved (controls / bindings) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `SkillControl#cboSpec_TextChanged` | invalid-plan | not captured: `action 3 (setValue): frmCreate has no control 'nudSkill'`; `action 5 (setValue): frmCreate has no control 'cboSpec'` | none | none | none | invalid-plan, yield 0 | setValue nudSkill, setValue cboSpec |
| `SkillControl#nudSkill_ValueChanged` | invalid-plan | not captured: `action 3 (setValue): frmCreate has no control 'nudSkill'` | none | none | none | invalid-plan, yield 0 | setValue nudSkill |
| `frmCreate#cmdAddArmor_Click` | failed-plan | failed-plan: both sides, action 6 `waitFor:Markup:` (timeout) | clear | 0 / 0 | not-admitted | failed-plan, yield 0 | click cmdAddArmor, click cmdCancel |
| `frmCreate#cmdAddGear_Click` | proven | executed | finding (select-gear-dialog) | 0 / 1 | admitted | proven, yield 1 | click cmdAddGear, click cmdCancel |
| `frmCreate#cmdAddLifestyle_Click` | proven | executed | finding (select-lifestyle-dialog) | 0 / 1 | admitted | proven, yield 1 | click cmdAddLifestyle, click cmdCancel |
| `frmCreate#cmdAddVehicle_Click` | proven | executed | finding (select-vehicle-dialog) | 34 / 2 | admitted | proven, yield 36 | click cmdAddVehicle, click cmdCancel |
| `frmCreate#cmdAddWeapon_Click` | proven | executed | finding (select-weapon-dialog) | 0 / 1 | admitted | proven, yield 1 | click cmdAddWeapon, click cmdCancel |
| `frmCreate#txtAlias_TextChanged` | not-proven | executed | clear | 0 / 0 | not-admitted | not-proven, yield 0 | setValue txtAlias |
| `ContactControl#txtContactName_TextChanged` | invalid-plan | not captured: `action 2 (setValue): frmCreate has no control 'txtContactName'` | none | none | none | invalid-plan, yield 0 | setValue txtContactName |
| `PowerControl#chkDiscountedGeas_CheckedChanged` | invalid-plan | not captured: `action 8 (click): frmSelectPower has no control 'chkDiscountedGeas'` | none | none | none | invalid-plan, yield 0 | click cmdAddPower, selectItem lstPowers, click cmdOK, click chkDiscountedGeas |

##### live-14: `disc-20261130T024407Z-9105c5fc`, exit 1

- Printed: `Discovery: 615 targets, 10 selected, rank done; 9 proven; capture run 20261130T025315Z-bfe3b3b4 status 2, coverage invalid, 2 failures; rows 15 passed, 1 failed; controls observed 240 -> 250 of 1982, interactions exercised 0 -> 7 of 1053; registry 65 -> 74 entries (9 admitted, 0 duplicates); targets 526 feasible untried, 59 tried, 30 infeasible`
- Execution: capture run `20261130T025315Z-bfe3b3b4`, status 2, coverage invalid, 2 failures (each reason a failure of one side of a `failed-plan` scenario: 1 scenarios × 2 sides); canonical capture cache 0 hits, 10 misses, 9 stored, so every canonical side ran live.
- Visual: rows 15 passed, 1 failed.

| Target | Plan outcome | Execution | Visual | Proved (controls / bindings) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cmdImproveAGI_Click` | proven | executed | clear | 2 / 1 | admitted | proven, yield 3 | click cmdImproveAGI, answerMessageBox OK |
| `frmCareer#cmdImproveBOD_Click` | proven | executed | clear | 2 / 0 | admitted | proven, yield 2 | click cmdImproveBOD, answerMessageBox OK |
| `frmCareer#cmdImproveCHA_Click` | proven | executed | clear | 2 / 0 | admitted | proven, yield 2 | click cmdImproveCHA, answerMessageBox OK |
| `frmCareer#cmdImproveEDG_Click` | proven | executed | clear | 2 / 1 | admitted | proven, yield 3 | click cmdImproveEDG, answerMessageBox OK |
| `frmCareer#cmdImproveINT_Click` | failed-plan | failed-plan: both sides, action 0 `waitFor:Intuition` (timeout) | none | 0 / 0 | not-admitted | failed-plan, yield 0 | click cmdImproveINT, answerMessageBox OK |
| `frmCareer#cmdImproveLOG_Click` | proven | executed | clear | 2 / 1 | admitted | proven, yield 3 | click cmdImproveLOG, answerMessageBox OK |
| `frmCareer#cmdImproveREA_Click` | proven | executed | clear | 2 / 1 | admitted | proven, yield 3 | click cmdImproveREA, answerMessageBox OK |
| `frmCareer#cmdImproveSTR_Click` | proven | executed | clear | 2 / 1 | admitted | proven, yield 3 | click cmdImproveSTR, answerMessageBox OK |
| `frmCareer#cmdImproveWIL_Click` | proven | executed | clear | 2 / 0 | admitted | proven, yield 2 | click cmdImproveWIL, answerMessageBox OK |
| `frmCareer#cmdAddComplexForm_Click` | proven | executed | finding (select-program) | 8 / 2 | admitted | proven, yield 10 | click cmdAddComplexForm, click cmdCancel |

##### live-15: `disc-20261130T025936Z-2dbece7c`, exit 1

- Printed: `Discovery: 608 targets, 10 selected, rank done; 7 proven; capture run 20261130T030644Z-3948f6c4 status 1, coverage valid, 0 failures; rows 14 passed, 2 failed; controls observed 240 -> 251 of 1982, interactions exercised 0 -> 8 of 1053; registry 74 -> 81 entries (7 admitted, 0 duplicates); targets 539 feasible untried, 63 tried, 6 infeasible`
- Execution: capture run `20261130T030644Z-3948f6c4`, status 1, coverage valid, 0 failures; canonical capture cache 0 hits, 7 misses, 7 stored, so every canonical side ran live.
- Visual: rows 14 passed, 2 failed.

| Target | Plan outcome | Execution | Visual | Proved (controls / bindings) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cmdAddPower_Click` | proven | executed | finding (select-power-dialog) | 10 / 2 | admitted | proven, yield 12 | click cmdAddPower, click cmdCancel |
| `PowerControl#chkDiscounted_CheckedChanged` | invalid-plan | not captured: `action 4 (click): frmCareer has no control 'chkDiscountedAdeptWay'` | none | none | none | invalid-plan, yield 0 | click chkDiscountedAdeptWay |
| `PowerControl#nudRating_ValueChanged` | abstained | not captured | none | none | none | abstained, yield 0 | none |
| `SkillControl#cmdImproveSkill_Click` | invalid-plan | not captured: `action 4 (click): frmCareer has no control 'cmdImproveSkill'`; `action 5 (answerMessageBox): no acting action before it since the last tab selection can show a message box` | none | none | none | invalid-plan, yield 0 | click cmdImproveSkill, answerMessageBox OK |
| `frmCareer#chkActiveCommlink_CheckedChanged` | proven | executed | clear | 1 / 1 | admitted | proven, yield 2 | selectItem treGear, click chkActiveCommlink |
| `frmCareer#chkGearEquipped_CheckedChanged` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | selectItem treGear, click chkGearEquipped |
| `frmCareer#cmdAddImprovementGroup_Click` | proven | executed | finding (add-group-dialog) | 0 / 1 | admitted | proven, yield 1 | click cmdAddImprovementGroup, setValue txtValue, click cmdOK |
| `frmCareer#cmdAddLocation_Click` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | click cmdAddLocation, setValue txtValue, click cmdOK |
| `frmCareer#cmdAddSpell_Click` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | click cmdAddSpell, answerMessageBox OK |
| `frmCareer#cmdAddSpirit_Click` | proven | executed | clear | 0 / 1 | admitted | proven, yield 1 | click cmdAddSpirit |

##### live-16: `disc-20261130T054205Z-d1e857fe`, exit 2

- Printed: `Discovery: 599 targets, 6 selected, rank done; 5 proven; capture run 20261130T055003Z-45a9bafe status 2, coverage invalid, 1 failures; rows 9 passed, 1 failed; controls observed 240 -> 260 of 1982, interactions exercised 0 -> 4 of 1053; registry 81 -> 86 entries (5 admitted, 0 duplicates); targets 372 feasible untried, 45 tried, 182 infeasible`, then `Discovery thread disc-20261130T054205Z-d1e857fe finished: exit 2.`
- Rank: `6 targets selected: frmCareer#cmdAddMartialArt_Click (0.55), frmCareer#cmdAddMetamagic_Click (0.55), frmCareer#cmdAddVehicle_Click (0.55), frmCareer#chkInitiationGroup_CheckedChanged (0.5), frmCareer#chkInitiationOrdeal_CheckedChanged (0.5), frmCareer#chkJoinGroup_CheckedChanged (0.5)`. None had been tried.
- Execution: capture run `20261130T055003Z-45a9bafe`, status 2, coverage invalid, 1 failure: `failure:career-Шпала - карьера@frmcareer-cmdaddmartialart-click-7ba2f940/canonical`. The canonical side of that scenario failed at action 0 with kind `timeout`: `TimeoutException: Tab 'Martial Arts' was not selected within 5 s. MSAA state=3145728, native current index=0, expected index=2, control=57345408, foreground=18290544`. Its candidate side performed all 9 actions and 3 captures. A failure of one side only is not a plan problem, so the scenario is `execution-failed`, and the discovery's exit status is 2. Canonical capture cache: 0 hits, 6 misses, 5 stored, so every canonical side ran live; the failed side was not stored.
- Classifying the failure (live-17): the same case alone, re-run once with both sides live, run `20261130T055440Z-688b59ca`: exit 1, `Coverage: valid; 2 sides, 18 actions, 0 failed`, `Performed=9` on both sides. Visual: `select-martial-art` failed (visual difference), `martial-arts-before` and `martial-arts-after` passed. The timeout did not recur, so it is recorded as a failure that happened once in live-16. The re-run changes neither live-16's outcome nor its `attempts.json` record.
- Visual: rows 9 passed, 1 failed (`select-vehicle-dialog`).

| Target | Plan outcome | Execution | Visual | Proved (controls / bindings) | Admission | Yield label | Acting actions |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `frmCareer#cmdAddMartialArt_Click` | execution-failed | execution-failed: canonical side only, action 0 `selectTab:Martial Arts` (timeout) | none | 0 / 0 | not-admitted | execution-failed, yield none | click cmdAddMartialArt, click cmdCancel |
| `frmCareer#cmdAddMetamagic_Click` | proven | executed | clear | 16 / 1 | admitted | proven, yield 17 | click cmdAddMetamagic, answerMessageBox No |
| `frmCareer#cmdAddVehicle_Click` | proven | executed | finding (select-vehicle-dialog) | 4 / 1 | admitted | proven, yield 5 | click cmdAddVehicle, click cmdCancel |
| `frmCareer#chkInitiationGroup_CheckedChanged` | proven | executed | clear | 16 / 1 | admitted | proven, yield 17 | click chkInitiationGroup |
| `frmCareer#chkInitiationOrdeal_CheckedChanged` | proven | executed | clear | 16 / 0 | admitted | proven, yield 16 | click chkInitiationOrdeal |
| `frmCareer#chkJoinGroup_CheckedChanged` | proven | executed | clear | 16 / 1 | admitted | proven, yield 17 | click chkJoinGroup, answerMessageBox Yes |

#### What the earlier runs showed

- **A scenario that opens a dialog: admitted.** The first was live-3. `frmCareer#cmdAddArmor_Click`, `frmCareer#cmdAddGear_Click` and `frmCareer#cmdAddWeapon_Click` each click the add button in `career-facemage_Sam_career`, capture the opened selection dialog (`frmSelectArmor`, `frmSelectGear`, `frmSelectWeapon`) and close it with `cmdCancel`. Each proved the opener's `Click` and the dialog's `cmdCancel.Click` and 26, 31 and 33 of the dialog's controls (yields 28, 33, 35). Later discoveries admitted further dialog scenarios: the armor bundle text prompt, `frmSelectExoticSkill`, `frmSelectLifestyle`, `frmCreateImprovement`, `frmSelectCalendarStart` twice, `frmExpense`, the vehicle, program and power dialogs, and the improvement group prompt.
- **A career scenario that spends karma through its confirmation: admitted in live-16.** `frmCareer#chkJoinGroup_CheckedChanged`, case `career-Шпала - карьера@frmcareer-chkjoingroup-checkedchanged-db329eb6`: `selectTab Initiation`, `waitFor Initiate Grade:`, `capture initiation-before`, `click chkJoinGroup`, `answerMessageBox Yes`, `waitFor Initiate Grade:`, `wait 500`, `capture initiation-left-group`. The character is a group member, so the click clears `Joined Group`. `chkJoinGroup_CheckedChanged` then charges `KarmaLeaveGroup` (1) and asks `Message_ConfirmKarmaExpenseLeaveGroup` with Yes and No through `ConfirmKarmaExpense`, because `confirmkarmaexpense` is `True` in the settings. Both sides performed all 8 actions with no failure (`coverage.json`). On the canonical side, `initiation-before` shows `Joined Group` checked and `Karma: 12` in the status bar. `initiation-left-group` shows it cleared, `Karma: 11`, and the title marked as changed (`*`). Both rows passed, so the candidate's captures match within the threshold. The scenario proved `frmCareer.chkJoinGroup.CheckedChanged` and 16 controls of the Initiation tab (yield 17) and was admitted.
- In live-1 to live-15 every karma plan used a character without karma and answered `OK`; live-16 held only the career fixture with the most karma.
- **Visual differences of the dialogs.** Every admitted dialog capture differs between the sides in its size: the candidate's dialog is 5 pixels taller (for example `select-armor-dialog` 586×405 on the canonical side, 586×410 on the candidate side). Three dialogs are also narrower on the candidate: the two text prompts by 9 pixels (`bundle-dialog` and `add-group-dialog`, 345×125 against 336×130) and `create-improvement-dialog` by 3 (712×251 against 709×256). One full-window capture, `skills-after-exotic` of `frmCareer#cmdAddExoticSkill_Click`, differs in 0.0436% of its pixels. These are visual results of executed scenarios. The scenarios were admitted, and a default `npm start` captures them in its suite. They were not triaged or diagnosed in this task.
- A green workflow thread (live-1) discovered in its stage, and fifteen discovery threads ran from it on the desktop with every canonical side live.
- A career scenario spent karma through its confirmation: `frmCareer#chkJoinGroup_CheckedChanged` answered `Message_ConfirmKarmaExpenseLeaveGroup` with `Yes`, and the karma went from 12 to 11 on the canonical side, with the candidate's captures matching (live-16). Scenarios opened dialogs and were admitted from live-3 on (`frmSelectArmor`, `frmSelectGear`, `frmSelectWeapon` and later ones, `frmSelectVehicle` in live-16).
- The app accepted acting plans on both sides: `setValue` on text boxes and numeric up-downs, `click` on buttons and check boxes, `selectItem` on combo boxes and tree views, `answerMessageBox` with `OK`, `Yes` (live-16, `chkJoinGroup`) and `No` (live-16, `cmdAddMetamagic`), `saveReload` once (live-6, `PowerControl/-`, admitted with 15 controls), and `contextMenu` once (`frmCareer#ContextMenu_Opening`, `Sell Item` on `cmdDeleteGear`, executed, `not-proven` without a capture before it). Dialogs were opened and closed with `cmdCancel` or `cmdOK`. Three plans typed into a text prompt (`setValue` on `txtValue`) before `cmdOK`, and two proved `frmSelectCalendarStart.cmdOK.Click` and `frmSelectCalendarStart.cmdCancel.Click`. Their captures proved 1067 new controls and 76 bindings.
- `failed-plan` happened live, with the same kind at the same action on both sides (`wrong-type`, `no-change` and `timeout`). It was kept out of the discoveries' execution failures and recorded on its target in `attempts.json`.
- `execution-failed` happened live once: in live-16 the canonical side alone timed out selecting a tab. The scenario was `execution-failed`, was not admitted, was recorded in `attempts.json`, and the discovery exited with 2. Re-run once alone (live-17), the case executed on both sides.
- `attempts.json` was written after every register step, also when nothing was admitted. Later discoveries selected targets not yet tried, and no target got a second attempt.
- Every one of the 130 scenario records has its yield label (read from the store): 84 `proven` with a yield above 0; 12 `not-proven`, 13 `failed-plan`, 18 `invalid-plan` and 2 `abstained`, each with yield 0; and 1 `execution-failed` with no yield.

Discovery wrote `parity/discovery/registry.json`, `parity/cases/discovered.json` and `parity/discovery/attempts.json` into the working tree. They were reviewed and are committed together. The 84 new entries use only the existing fixtures of `parity/fixtures/characters/`. Their typed values and selected items are character data: an age, an alias, attribute ratings, a nuyen amount, gear, armor, weapon, vehicle and lifestyle names, a tradition, a stream, and group and location names. live-16's five entries type and select nothing: they select tabs, click and answer message boxes.


## 5.3 Archive

Tasks 1.1 to 5.2 were checked off and each has its section above, with what remains unverified.

### Commands

- `npm run openspec:validate` before the archive: `Totals: 19 passed, 0 failed (19 items)`.
- `openspec archive expand-discovery-reach --yes` (a global installation of the pinned version, 1.13.2; the worktree had no `node_modules` yet): `Task status: ✓ Complete`, `Totals: + 7, ~ 14, - 0, → 0`, `Specs updated successfully.`, `Change 'expand-discovery-reach' archived as '2026-11-30-expand-discovery-reach'.`
- The 5.3 box was checked before the archive command ran, so that `✓ Complete` includes this task. The evidence the task names, the validation after the archive, was produced afterwards and is committed together with the box.
- `npm run openspec:validate` after the archive: `Totals: 18 passed, 0 failed (18 items)`.
- `npm run workflow:typecheck`: exit 0.
- `npm run workflow:test`, first run: exit 1, 843 tests, 842 passed, 1 failed:

```
not ok 460 - two desktop commands run on two lanes at the same time, and a third waits for one of them
  failureType: 'unhandledRejection'
  error: "EPERM: operation not permitted, open '<temp>\workflow-lanes-cGOylv\b.lock'"
  code: 'EPERM'
  stack: |-
    async open (node:internal/fs/promises:639:25)
    async DesktopLane.tryCreate (workflow\src\host\desktop-lane.ts:206:16)
    async Object.next (workflow\src\host\desktop-lane.ts:113:15)
    async LanePool.acquire (workflow\src\lanes\lane-pool.ts:109:25)
```

- `node --import tsx --test workflow/tests/lanes.test.ts`, re-run of the failing file once: 8 tests, 8 passed, 0 failed.
- `npm run workflow:test`, second run: exit 0, 843 tests, 843 passed, 0 failed.

The archive changes no code. The failure did not recur in either re-run; its cause was not investigated.

### Unverified

- The cause of the one `EPERM` failure of the lanes test.
