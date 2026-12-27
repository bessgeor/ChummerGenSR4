# Design

- **A copy of the adapter instead of an invented one.** With other names in the adapter 46 more test files fail, because they name Chummer's folders and forms in what they expect. Making them neutral belongs to the milestone that sorts Chummer's concepts. The copy is compared with the original in CI.
- **Files, not tests, have a side.** The planner of CI runs whole test files and knows what each one reads, so a test that needs the project stands in a file apart from those that don't.
- **`projectRoot` in a test counts as locating the checkout.** A file that uses it must say in `CHECKOUT_READS` what it reads there, or it runs on every change.
