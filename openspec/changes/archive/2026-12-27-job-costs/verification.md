# Verification

- `npm run workflow:typecheck`, `npm run openspec:validate` and `npm run ci:test` pass.
- `retro-costs.test.ts`: reported, computed and unknown costs; prices of the three Claude models in use against the public price list, cached and cache-writing input included; a long job is not priced as one long request; the sums by job kind, block and goal; goals read from threads and abilities; the command's lines, `--days` and refusals.
- The adapters' tests: the tokens written to the cache are kept and added up over several answers.
- `npm audit` reports nothing for `@pydantic/genai-prices` 0.4.1.
- The full test suite runs in CI on Windows.
- Not verified live: the sums over the records on the owner's machine.
