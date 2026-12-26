# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `discovery-ahead.test.ts`, on the real discovery graph with fake models: writing ahead calls the models and neither builds nor captures nor registers; the thread then runs the scenario without a model call, admits it and counts the model time; it asks only for a scenario that is missing; work cut short goes on where it stopped; a thread waits for a live writer and not for a killed one; answers for another source are left out.
- `beside-round.test.ts`: the limits, stop and end of the work beside a thread, which this shares.
- Not verified live: writing ahead beside a real thread.
