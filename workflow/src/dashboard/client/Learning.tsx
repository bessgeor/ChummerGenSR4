import { useEffect, useState } from "react";
import type { CostGroup, CostReport } from "../../retro/cost-report.js";
import type { LearningView, RetroView } from "../learning-view.js";
import { fetchLearning } from "./api.js";
import { formatUsd } from "./format.js";

/** The numbers change only when a job ends, and adding them up takes longer than a snapshot. */
const pollMs = 60_000;

const periods = [
  { days: null, name: "all time" },
  { days: 1, name: "last day" },
  { days: 7, name: "last 7 days" },
  { days: 30, name: "last 30 days" },
] as const;

function CostTable({ title, piece, groups }: {
  title: string;
  /** What the median is of. */
  piece: string;
  groups: readonly CostGroup[];
}) {
  return (
    <section className="panel">
      <h3>{title}</h3>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th className="num">Jobs</th>
              <th className="num">Median {piece}</th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => (
              <tr key={group.name}>
                <td>
                  {group.name}
                  {group.unknown > 0 ? (
                    <small className="muted"> · cost of {group.unknown} not known</small>
                  ) : null}
                </td>
                <td className="num">{group.jobs}</td>
                <td className="num">{formatUsd(group.medianUsd)}</td>
                <td className="num">
                  {formatUsd(group.unknown === group.jobs ? null : group.usd)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Total({ costs: { total, computedUsd } }: { costs: CostReport }) {
  if (total.jobs === 0) return <p className="muted">No model job ended in this time.</p>;
  return (
    <p>
      <b>{formatUsd(total.unknown === total.jobs ? null : total.usd)}</b> for {total.jobs}{" "}
      {total.jobs === 1 ? "job" : "jobs"} at API prices, of which {formatUsd(computedUsd)} is worked
      out from tokens. On a subscription nobody pays it.
      {total.unknown > 0 ? ` The cost of ${total.unknown} is not known and left out.` : ""}
    </p>
  );
}

function NextRetros({ jobs, tasks }: Pick<LearningView, "jobs" | "tasks">) {
  return (
    <section className="panel">
      <h3>Next retros</h3>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Job or task</th>
              <th className="num">All</th>
              <th className="num">Counted</th>
              <th className="num">Next retro</th>
            </tr>
          </thead>
          <tbody>
            {[...jobs, ...tasks].map(({ topic, all, counted, nextAt }) => (
              <tr key={topic}>
                <td>{topic}</td>
                <td className="num">{all}</td>
                <td className="num">{counted}</td>
                <td className="num">{counted >= nextAt ? "due" : `at ${nextAt}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        A run or task counts once all that follows from it has ended. A new prompt version or model
        starts the count of a job again. The last rows are tasks: fix, goal-step, discovery and
        harness-change.
      </p>
    </section>
  );
}

function Retro({ retro }: { retro: RetroView }) {
  const { retroId, topic, trial, endedUtc, runs, reason, findings } = retro;
  return (
    <section className="panel" id={retroId}>
      <h3>
        {topic}
        {trial ? " (trial)" : ""}: {findings.length === 0 ? "nothing found" : findings.length}
        {findings.length === 0 ? "" : findings.length === 1 ? " finding" : " findings"}
      </h3>
      <p className="muted small">
        {new Date(endedUtc).toLocaleString()} · {runs} looked at ·{" "}
        <span className="mono">{retroId}</span>
      </p>
      <p>{reason}</p>
      {findings.map((finding) => (
        <div className="finding" key={finding.title}>
          <b>{finding.title}</b>
          <p>{finding.problem}</p>
          <p className="muted">{finding.extent}</p>
          <p>
            <b>{finding.exit}:</b> {finding.proposal}
          </p>
          {finding.success === null ? null : (
            <p>
              <b>success:</b> {finding.success}
            </p>
          )}
          {finding.tools.map((tool, index) => (
            <p key={index}>
              <b>built for the goal {tool.goal}:</b> {tool.title || "not planned yet"},{" "}
              {tool.outcome.replaceAll("_", " ")}
              {tool.pullRequest === null ? null : (
                <>
                  {" "}
                  <a href={tool.pullRequest}>pull request</a>
                </>
              )}
            </p>
          ))}
          <ul className="small">
            {finding.runs.map((shown) => (
              <li key={shown.record}>
                <span className="mono wrap">{shown.record}</span>: {shown.why}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** What the model jobs cost, when each kind looks back on its runs, and what that found. */
export function Learning() {
  const [days, setDays] = useState<number | null>(null);
  const [view, setView] = useState<LearningView | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    let left = false;
    const read = () => {
      if (document.hidden) return;
      fetchLearning(days).then(
        (found) => {
          if (left) return;
          setView(found);
          setFailure(null);
        },
        (error: Error) => {
          if (!left) setFailure(`The costs and retros cannot be read: ${error.message}`);
        },
      );
    };
    read();
    const id = setInterval(read, pollMs);
    document.addEventListener("visibilitychange", read);
    return () => {
      left = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", read);
    };
  }, [days]);
  return (
    <>
      <div className="controls">
        <label className="small">
          Costs of{" "}
          <select
            id="cost-days"
            value={days ?? ""}
            onChange={(event) => {
              setView(null);
              setDays(event.target.value === "" ? null : Number(event.target.value));
            }}
          >
            {periods.map((period) => (
              <option key={period.name} value={period.days ?? ""}>
                {period.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {failure === null ? null : <p className="error">{failure}</p>}
      {view === null ? (
        failure === null ? <p className="muted">Adding up the costs…</p> : null
      ) : (
        <>
          <Total costs={view.costs} />
          <div className="cols">
            <CostTable title="By goal" piece="job" groups={view.costs.byGoal} />
            <CostTable title="By block" piece="block" groups={view.costs.byBlock} />
            <CostTable title="By job" piece="job" groups={view.costs.byJob} />
            <NextRetros jobs={view.jobs} tasks={view.tasks} />
          </div>
          <h2>Retros</h2>
          {view.retros.length === 0 ? <p className="muted">No retro has run yet.</p> : null}
          {view.retros.map((retro) => (
            <Retro key={retro.retroId} retro={retro} />
          ))}
        </>
      )}
    </>
  );
}
