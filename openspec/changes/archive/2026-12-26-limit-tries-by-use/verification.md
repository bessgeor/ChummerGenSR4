# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `ability-growth.test.ts`: the weekly limits of a report decide, not the session's; 60% is room and 61% is not; a report without them, a failed CLI and a killed one keep the limits; the CLI gets no API key; a day's limit goes with room, the others stay, and the subscription is asked only when a day's limit is reached, and once an hour at most; the loop's look between threads and the supervisor's both use the answer.
- `/usage` was tried on the loop's machine with its CLI (2.1.358): it reported each limit with 0 turns and no cost.
- Not verified live: a loop that goes on past a daily limit; a CLI that is signed out.
