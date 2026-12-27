# Design

## Decisions

- **The same functions as the commands.** The tab shows what `npm run retro -- costs` and `counts` compute, so the two cannot disagree.
- **Apart from the snapshot.** The page asks for its snapshot every two seconds. Costs are added up over all records and change only when a job ends, so they have an address of their own, asked once a minute while the tab is open.
- **All records, not the shown loop's.** A goal takes several loops, and a retro counts runs across them.
- **Without the agents' answers.** The records stay in memory until the store changes, and the answers are most of their size. Neither costs nor counts need them.
- **Unknown is never zero.** A cost that is not known is a dash, and the page says how many a sum leaves out.
- **Tables, no charts.** The questions are how much and what is due; a history can follow when there is one worth showing.

## What proves it

A test asks the real server for made-up records and retros. The page was looked at in a browser, wide and narrow, with the same kind of data.
