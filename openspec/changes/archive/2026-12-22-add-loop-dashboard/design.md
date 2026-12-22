# Design

## Context

Every graph of the loop is a LangGraph `StateGraph`, the workflow graph made of one subgraph per stage, checkpointed in its own SQLite file: the loop graph (`out/loop/checkpoints.sqlite`), the workflow graph (`out/workflow/checkpoints.sqlite`), the discovery graph (`out/discovery/checkpoints.sqlite`) and the tuning graph (`out/evals/tuning/checkpoints.sqlite`). Each graph's builder compiles from step objects that are only called when a node runs. Model jobs leave eval records in `out/workflow/store.sqlite`. Each workflow thread writes `triage.json` and `outcome.json` in its folder. The loop driver keeps, per loop, `loop.json` (its status, iterations and threads in order), `control.json` (the pause flags), `state.json` (paused, pausing, each lane's flag and the task it runs, written only when it changes), `activity.jsonl` (one line per finished task, from the graphs' `tasks` stream, with its stage and namespace) and `run.lock` (held by the process that runs the loop). The dashboard reads and writes them with the loop driver's own schemas, readers and pause command.

## Goals / Non-Goals

**Goals:**

- Show the loop as people think about it (the stages of the loop diagram) without losing LangGraph's own view of each graph.
- Take every live fact from LangGraph's APIs or from the documents the loop already writes; add no second record of what runs.
- Pause and resume the loop and each lane from the page, with the same effect as the loop driver's CLI.
- Keep every failure visible.

**Non-Goals:**

- No LangGraph Studio or LangGraph server: Studio runs graphs in its own in-memory server and its UI needs a hosted account, so it cannot watch our runs.
- No control besides pause and resume: the page never starts, stops or resumes a thread, and never changes options.
- No access from other machines: the server listens on 127.0.0.1 only.

## Decisions

### Read-only graphs

The server compiles each graph's builder with the inert step objects the loop driver draws its graphs with, and a `SqliteSaver` on that graph's checkpoint file, opened read-only once it exists, and only calls `getGraphAsync()`, `getState()` and the saver's `getTuple()` on it, so no node runs. A missing checkpoint file means the graph has no threads yet.

### Stages are LangGraph subgraphs

The workflow graph's stages are real LangGraph subgraphs (`start`, `capture`, `discovery`, `diagnose`, `repair`, `widen`, `conclude`; the loop graph's `tune` node is the compiled tuning graph), with stable IDs exported as a constant by the workflow. The dashboard groups by these IDs and keeps no table of its own: a stage is the subgraph a node belongs to, a discovery thread's nodes are the `discovery` stage and a tuning thread's the `tune` stage. The stage view draws the loop diagram with one box per stage ID; a test fails when the workflow exports a stage ID the diagram has no box for.

### Node view

`getGraphAsync({ xray: true })` lists each subgraph's nodes as `<stage>:<node>`, and LangGraph's `drawMermaid()` draws each stage as a subgraph. The page shows that drawing as LangGraph returns it, adding only the marks on running nodes. LangGraph draws a stage of a single node (`start`, `conclude`) as that one node under the stage's ID, so the page marks a running node by its `<stage>_<node>` ID when the drawing has it and by its stage's ID otherwise.

### Running tasks

For each thread that may be running, `getState(config, { subgraphs: true })` returns the thread's next tasks, and for a running stage that stage's own state and tasks. A task has finished once the checkpoint's pending writes hold a write of it other than its error, interrupt or resume value; any other task is open since its checkpoint's `createdAt`. LangGraph keeps a task's interrupt and error until its step ends, also while the task runs again after an unpause or a resume, so neither says what the task does now, and the loop's flag and state decide: every open task runs while the loop is not paused and waits once it is paused; while it is pausing, a task with an interrupt waits unless a lane is busy with it. Two moments are therefore shown imprecisely: a task that has just failed is shown as running until the tasks beside it end, and a task without a lane that stopped at an earlier pause is shown as paused while a later pause waits for it. LangGraph leaves the subgraph's state out of a failed stage's task, so it is read by the stage's namespace. A pushed task's path names the index of its pending send in its checkpoint's `__pregel_tasks` (read with the saver's `getTuple()` in the stage's namespace), whose arguments name its cluster (`clusterId`), its case (`index` into `plan`) or its discovery target. Threads that may be running are the loop's own and those of its threads that have not ended. A node that runs another graph's thread (`run_thread`, `tune`, `discover`) is marked in its drawing, but only that thread's own tasks are listed and counted. Without a loop, the page lists the threads with pending tasks from the most recent checkpoints and says it cannot tell a running thread from an interrupted one; those tasks, and the tasks of an interrupted loop, are pending, not running.

### Loop status

`ended` (the status in `loop.json` is not `running`; the page shows it with the last decision's reasons), `interrupted` (it has not ended and no process holds its `run.lock`), else `paused` or `pausing` from the pause flag and `state.json`, or `running`. The age of `state.json` says nothing, because it is written only when it changes. The look at the lock is one read with a shared lock; the loop driver waits up to 0.5 s for the lock, so a look never keeps a loop from starting.

### Stats

- p80 is the nearest-rank 80th percentile of the stage's task durations from `activity.jsonl`, by the outermost stage of each line's namespace (the whole discovery graph is discovery and the whole tuning graph is tune), each `finishedUtc - startedUtc - pausedMs`. Left out are routing nodes (`route_*`, `prepare_*`, `finish_*`, `retry_*`), waits for a usage limit (`wait_for_*`), tasks that stopped at a pause, and tasks that run a stage subgraph or another graph's thread, whose own tasks are logged too. A stage with no logged task falls back to the `durationMs` of its succeeded eval records (hypothesis and challenge for diagnose, repair and review for repair, rank and scenario for discovery, tune for tune), and the page names the source. A tune record names its evaluation run and not its thread, so tune has this fallback only without a loop.
- Counts come from the loop's threads, or from every workflow and discovery thread without a loop: triage totals for discrepancies and clusters; scenario records with the discovery label `proven` for discoveries; records of succeeded hypothesis jobs that did not abstain, by check label; labelled repair records, grouped by thread and cluster with the records of a planned try's subtasks and of a reviewed try's revisions counted once, for rejected tries per cluster (a cluster may have several hypotheses and several tries side by side, and a record does not name its hypothesis); their widening labels for promotions and, over the groups that ended without a promotion, the mean number of widenings before the rejection; `outcome.json` dispositions for fixes merged and `merge_failed`; the loop's tuning threads, or the folders of `out/evals/tuning/cycles/` without a loop, for tunings run.

### Controls

`POST /api/control` with `{ loop, lane, paused }` (`lane` null for the whole loop) runs the loop driver's own pause command: it changes the flag under the control file's lock, keeps every other flag, and writes an agent lane's `paused.json`. The lanes are those of the profile, read at each control. It is refused for an ended loop and for a lane the loop does not have. Every request must name the server by its loopback address, come from its own page when the browser says where it comes from, and carry the page's random token, as the review page does.

### Client

The page is a React app in TypeScript under `workflow/src/dashboard/client/`, with its own `tsconfig.json` (DOM types, `jsx: react-jsx`) that `workflow:typecheck` also runs. The server bundles it with esbuild once at start and serves the bundle; Mermaid is bundled with it, so the page loads nothing from the network. The client polls `/api/snapshot` every 2 seconds while the page is visible, one read at a time. The server shares a snapshot between the pages that ask for it at once, reads the eval records again only when the store changed and keeps them without the agents' answers, and reads the activity log and the threads' documents again only when their files changed, so an open page costs little memory beside a loop. A control ends that sharing, so the page that asks after it sees its effect, and the client drops an answer older than the one it shows or of a loop no longer selected. The snapshot type is shared by server and client.

## What fixture tests prove and what only a live run can prove

Fixture tests prove the stage map, the live tasks read from a real SqliteSaver while a test graph runs, the stats from fixture records and documents, the control writes and refusals, and the routes. Only a live run on the Windows desktop proves that the page follows a real loop's threads and lanes and that its pause and resume stop and restart a real loop and lane. The dashboard never launches `bin/ChummerGenSR4.exe`; a live check that runs the loop records its SHA-256 before and after.

## Risks / Trade-offs

- On Windows a file cannot be replaced while another process reads it, so an open page could make the loop's own write of `loop.json` fail. The shared document writer tries the rename again at short intervals for about 5 s; reads take milliseconds every 2 seconds.
- `__pregel_tasks` is a LangGraph internal channel. If a LangGraph upgrade renames it, tasks show without their subject and the page says so; the test against a real SqliteSaver catches it.
- The page polls rather than streams; two seconds is enough for stages that take minutes.
