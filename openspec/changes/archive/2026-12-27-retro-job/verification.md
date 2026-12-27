# Verification

- `npm run workflow:typecheck`, `npm run openspec:validate` and `npm run ci:test` pass.
- `retro-job.test.ts`, with made-up records and a scripted agent: what followed a run; the table and its totals; the runs read in full; where each kind of job keeps its logs; refused answers; the job's folder, stored retro and record; what the next retro covers; trials; the hidden half of measured job kinds; usage limits and failures; the command and its options.
- `retro-counts.test.ts` still passes, and `counts` counts from the last retro on.
- The tests of the agents, tuning, dashboard, self-repair and abilities pass, except the one of agents that needs Windows. The full suite runs in CI on Windows.
- Not verified live: no retro ran on real records yet. The trial on runs from before two known fixes does that.
