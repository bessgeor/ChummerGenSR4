import { useCallback, useEffect, useRef, useState } from "react";
import type { GraphDrawings, LaneView, LoopView, Snapshot, StageId, StageView, TaskView } from "../snapshot.js";
import { fetchGraphs, fetchSnapshot, postControl } from "./api.js";
import { formatCount, formatDuration, since } from "./format.js";
import { Learning } from "./Learning.js";
import { LoopGraph } from "./LoopGraph.js";
import { NodeView } from "./NodeView.js";

/** How often the page reads the snapshot. */
const pollMs = 2000;

const statusText: Readonly<Record<LoopView["status"], string>> = {
  running: "running", pausing: "pausing: running tasks finish first", paused: "paused", ended: "ended", interrupted: "interrupted: no process runs it",
};

function LoopHeader({ snapshot, selected, onSelect, onControl }: {
  snapshot: Snapshot; selected: string | null; onSelect: (loop: string | null) => void; onControl: (lane: string | null, paused: boolean) => void;
}) {
  const loop = snapshot.loop;
  const controllable = loop !== null && loop.status !== "ended";
  return (
    <header className="top">
      <div>
        <h2>{loop === null ? "No loop yet" : <>Loop <span className="mono">{loop.id}</span></>}</h2>
        <p className="muted small">
          {loop === null
            ? "Stats cover every workflow and discovery thread. Pending tasks may belong to an interrupted thread."
            : `${loop.threads.length} ${loop.threads.length === 1 ? "thread" : "threads"} · started ${since(loop.startedUtc, Date.now())} ago${loop.ended === null || loop.ended.reasons.length === 0 ? "" : ` · ended: ${loop.ended.reasons.join("; ")}`}`}
        </p>
      </div>
      <div className="controls">
        {snapshot.loops.length > 1 ? (
          <label className="small">Loop{" "}
            <select id="loop-select" value={selected ?? ""} onChange={(event) => onSelect(event.target.value === "" ? null : event.target.value)}>
              <option value="">newest</option>
              {snapshot.loops.map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
          </label>
        ) : null}
        {loop !== null ? <span className={`pill ${loop.status}`}>{loop.ended?.outcome ?? statusText[loop.status]}</span> : null}
        <button type="button" id="loop-toggle" disabled={!controllable} onClick={() => loop !== null && onControl(null, !loop.paused)}>
          {loop?.paused === true ? "Resume loop" : "Pause loop"}
        </button>
      </div>
    </header>
  );
}

function Lanes({ lanes, live, onControl, disabled }: { lanes: readonly LaneView[]; live: boolean; onControl: (lane: string, paused: boolean) => void; disabled: boolean }) {
  if (lanes.length === 0) return null;
  return (
    <section className="lanes" aria-label="Desktop lanes">
      {lanes.map((lane) => {
        const state = !live ? (lane.paused ? "paused · loop not running" : "loop not running") : lane.paused ? (lane.busy === null ? "paused" : "pausing after this capture") : lane.busy === null ? "idle" : "capturing";
        return (
          <div key={lane.name} className={`lane ${lane.paused ? "paused" : lane.busy === null ? "idle" : "busy"}`}>
            <div><b className="mono">{lane.name}</b> <span className="muted">{state}</span></div>
            <div className="muted small wrap">{lane.busy === null ? "no capture" : `${lane.busy.node} · ${lane.busy.subject ?? "–"} · ${lane.busy.thread}`}</div>
            <button type="button" id={`lane-${lane.name}`} disabled={disabled} onClick={() => onControl(lane.name, !lane.paused)}>{lane.paused ? "Resume lane" : "Pause lane"}</button>
          </div>
        );
      })}
    </section>
  );
}

function StageDetail({ stage, tasks }: { stage: StageView; tasks: readonly TaskView[] }) {
  const { duration } = stage.stats;
  const mine = tasks.filter((task) => task.stage === stage.id);
  return (
    <section className="panel detail" aria-live="polite">
      <header><h3>{stage.title}</h3></header>
      <dl className="stats">
        <div>
          <dt>p80 duration</dt>
          <dd>{formatDuration(duration.p80Ms)}<small>{duration.source === null ? "no finished tasks" : `${duration.samples} ${duration.source === "activity" ? "tasks in the activity log" : "jobs in the eval records"}`}</small></dd>
        </div>
        {stage.stats.counts.map((item) => (
          <div key={item.name}><dt>{item.name}</dt><dd>{formatCount(item.value)}{item.detail === null ? null : <small>{item.detail}</small>}</dd></div>
        ))}
      </dl>
      <div className="nodes">{stage.nodes.map((node) => <code key={node}>{node}</code>)}</div>
      <p className="muted small">{mine.length === 0 ? "Nothing runs in this stage now." : `${mine.length} ${mine.length === 1 ? "task" : "tasks"} ${mine.every((task) => task.state === "pending") ? "pending" : "now"}.`}</p>
    </section>
  );
}

function Tasks({ tasks, live, now }: { tasks: readonly TaskView[]; live: boolean; now: number }) {
  return (
    <section className="panel">
      <h3>{live ? "Running now" : "Pending tasks"}</h3>
      {tasks.length === 0 ? <p className="muted small">No task is running.</p> : (
        <div className="scroll">
          <table>
            <thead><tr><th>Node</th><th>Subject</th><th>Lane</th><th>Thread</th><th className="num">For</th></tr></thead>
            <tbody>
              {tasks.map((task, index) => (
                <tr key={`${task.thread}-${task.node}-${task.subject ?? index}`}>
                  <td className="mono">{task.node}{task.state === "running" ? "" : ` (${task.state})`}</td>
                  <td className="mono wrap">{task.subject ?? "–"}</td>
                  <td>{task.lane ?? "–"}</td>
                  <td className="mono wrap">{task.thread}</td>
                  <td className="num">{since(task.sinceUtc, now)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">From each thread's checkpoint through LangGraph's getState(); the lane from the loop's state.</p>
    </section>
  );
}

export function App() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [drawings, setDrawings] = useState<GraphDrawings | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // Apart from the reads' failure, which the next good read clears: a refusal stays until the next control or another loop.
  const [refusal, setRefusal] = useState<string | null>(null);
  const [drawingFailure, setDrawingFailure] = useState<string | null>(null);
  const [selectedLoop, setSelectedLoop] = useState<string | null>(null);
  const [stage, setStage] = useState<StageId>("capture");
  const [tab, setTab] = useState<"stages" | "nodes" | "learning">("stages");
  const [now, setNow] = useState(Date.now());

  // The latest read asked for and the latest one shown, and the loop to show: an answer that comes late, or is of a loop no longer selected, is dropped.
  const reads = useRef({ asked: 0, shown: 0 });
  const wanted = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    const turn = ++reads.current.asked;
    const outdated = () => {
      if (wanted.current !== selectedLoop || turn < reads.current.shown) return true;
      reads.current.shown = turn;
      return false;
    };
    try {
      const read = await fetchSnapshot(selectedLoop);
      if (outdated()) return;
      setSnapshot(read);
      setFailure(null);
    } catch (error) {
      if (outdated()) return;
      setFailure(`The dashboard cannot read its snapshot: ${(error as Error).message}`);
    }
  }, [selectedLoop]);

  useEffect(() => {
    // A page nobody sees asks for nothing, and one read ends before the next starts.
    let busy = false;
    const poll = async () => {
      if (busy || document.hidden) return;
      busy = true;
      await refresh();
      busy = false;
      setNow(Date.now());
    };
    void poll();
    const id = setInterval(() => { void poll(); }, pollMs);
    const shown = () => { void poll(); };
    document.addEventListener("visibilitychange", shown);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", shown); };
  }, [refresh]);
  useEffect(() => { fetchGraphs().then(setDrawings, (error: Error) => setDrawingFailure(`The graphs cannot be drawn: ${error.message}`)); }, []);

  const control = (lane: string | null, paused: boolean) => {
    if (snapshot?.loop === null || snapshot === null) return;
    setRefusal(null);
    postControl({ loop: snapshot.loop.id, lane, paused }).then(refresh, (error: Error) => setRefusal(`The control was refused: ${error.message}`));
  };

  if (snapshot === null) return <main><p className={failure === null ? "muted" : "error"}>{failure ?? "Reading the loop…"}</p></main>;
  const selected = snapshot.stages.find((item) => item.id === stage) ?? snapshot.stages[0]!;
  const tasks = snapshot.tasks.filter((task) => !task.hosting);
  const own = [failure, refusal, drawingFailure].filter((message) => message !== null);
  const problems = [...own.map((message) => ({ source: "dashboard", message })), ...snapshot.problems];
  return (
    <main className="app">
      <LoopHeader snapshot={snapshot} selected={selectedLoop} onSelect={(loop) => { wanted.current = loop; setRefusal(null); setSelectedLoop(loop); }} onControl={control} />
      {problems.length > 0 ? (
        <section className="problems" role="alert">
          {problems.map((problem, index) => <div key={index}><b>{problem.source}</b>: {problem.message}</div>)}
        </section>
      ) : null}
      <Lanes lanes={snapshot.loop?.lanes ?? []} live={snapshot.live} onControl={control} disabled={snapshot.loop === null || snapshot.loop.status === "ended"} />
      <div className="tabs" role="tablist">
        <button type="button" role="tab" id="tab-stages" aria-selected={tab === "stages"} onClick={() => setTab("stages")}>Stages</button>
        <button type="button" role="tab" id="tab-nodes" aria-selected={tab === "nodes"} onClick={() => setTab("nodes")}>LangGraph nodes</button>
        <button type="button" role="tab" id="tab-learning" aria-selected={tab === "learning"} onClick={() => setTab("learning")}>Costs and retros</button>
      </div>
      {tab === "learning" ? <Learning /> : <div className={tab === "stages" ? "grid" : "grid wide"}>
        {tab === "stages"
          ? <div className="fig"><LoopGraph stages={snapshot.stages} selected={stage} onSelect={setStage} /></div>
          : <NodeView drawings={drawings} tasks={snapshot.tasks} />}
        <div className="side">
          <StageDetail stage={selected} tasks={tasks} />
          <Tasks tasks={tasks} live={snapshot.live} now={now} />
        </div>
      </div>}
    </main>
  );
}
