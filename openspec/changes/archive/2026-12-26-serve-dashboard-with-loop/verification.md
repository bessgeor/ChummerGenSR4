# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `loop-dashboard.test.ts` and one test of `dashboard.test.ts` (real processes): the dashboard starts once, ends when stopped and is followed by a new one; a crash is printed and the next start replaces it; it ends within seconds after the process that started it is killed; the supervisor starts it before each process of the loop and renews it with a changed program; a port in use is waited for and a dashboard told from another server; the real dashboard serves its page and ends with its channel.
- The loop and its dashboard open the store at the same moment. On a new database that failed with `database is locked` in 16 of 80 openings; the new test of it fails in 4 of 4 runs without the change of `sqlite-store.ts` and passes in 4 of 4 with it. On existing databases it failed in none of 240.
- The whole workflow suite on Linux: 6 tests failed, the count this branch's base is known to fail there (they need Windows). CI runs it on Windows.
- `npm run loop` by hand on Linux with a paused loop: the page showed the loop, with and without `--self-repair`; after `kill -9` of the supervisor the dashboard was gone within 2 seconds; with `npm run dashboard` already on the port the loop named it, started no other, and it was still there after Ctrl+C in the loop.
- Memory on Linux with an empty `out/`: 145 MB, unchanged by 40 reads of the page; esbuild's process ends once the page is built.
- Not verified live: closing the console window on Windows, and the memory beside a long loop's documents.
