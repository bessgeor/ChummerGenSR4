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
