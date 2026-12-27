# Design

## Decisions

- **A price list from a package, not a table of our own.** `@pydantic/genai-prices` is under MIT, has no dependencies, knows the models of all roles and works offline with prices by date. A table of our own would be wrong with the next price change. `ccusage` (MIT) reads the CLI's logs by day and session and knows neither blocks nor goals. Langfuse (MIT, enterprise parts apart) would need six services on the owner's PC.
- **Worked out when read, not stored.** A record keeps what the provider said. A better price list then corrects old costs, too, and nothing that judges by a reported cost sees a computed one.
- **A job is priced as a small part of itself.** Some models charge more for a long request, and a record holds the tokens of a whole job, which is many requests. Priced in one piece it could look like one very long request. So long requests are priced a little too low instead.
- **An unknown cost stays unknown.** A failed job without tokens, the CLI's default model and a model without a price add nothing to a sum, and the output says how many there are.
- **A goal is read from the thread.** `outcome.json` names the goal and whether its coverage goal was met, which covers the records that exist already. A discovery, and an ability built because cases cannot reach something, count for the coverage goal while it is unmet; everything else of the thread for the thread's goal. A thread that still runs or was cut off has none recorded.
- **Tokens written to the cache are kept from now on.** For older jobs without a reported cost they count as plain input, which makes those costs slightly low.
- **One function adds up two runs of a job.** The CLI adapter and the fallback had one each.

## What proves it

Tests with made-up records prove prices, sums, goals and the command's lines. The adapters' tests prove the new count from recorded answers.
