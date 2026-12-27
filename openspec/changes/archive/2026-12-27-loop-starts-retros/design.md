# Design

## Decisions

- **Where.** `BesideRound` already runs one job beside the threads, with the limits on memory, subscription, pause and stop. A retro is one more kind of such a job; it uses neither the checkout nor the screen.
- **Order.** An ability waits for CI or a person and blocks others, so it goes first. A retro takes minutes and is rare, so it goes before the scenarios written ahead, which are due in almost every thread and would starve it.
- **Which job kind.** The one whose last retro is the longest ago. A kind with many runs is due often, and would otherwise hold up the others.
- **What is due** is decided by the same functions as `npm run retro -- counts`. A kind whose new runs are all of the hidden half is not due, because its retro would have nothing to read.
- **A synchronous read.** `BesideRound` asks for due work in one step, so that two looks never start two jobs. The store's search is asynchronous in its interface only; a method `items` reads the same rows at once.
- **No answer.** The record of the failed retro says when it was. For a day after it the kind is not due. A usage limit is waited for, and a retro that the machine or the end of the loop cut short is due again, after the rest of an hour that holds for all such work.
