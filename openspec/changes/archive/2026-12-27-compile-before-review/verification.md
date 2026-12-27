# Verification

- `npm run workflow:typecheck` and `npm run openspec:validate` pass.
- `self-repair.test.ts`: a change that does not compile gets a second round and only then a review; a change of the parity tools builds both test projects; a build that fails without the change, too, is a fault of the machine.
- Not verified live: the builds on the PC of the loop.
