# Verification

- On the inventory of the last finished round, with every capture that showed something taken as matching, the new counting gives: controls 1,720 of 2,778, actions 358 of 1,284, tooltips 0 of 329. Of those missing, 798 controls, 525 actions and all tooltips are named as out of reach with what the harness lacks. Messages were not counted there, since that check did not read which captures showed them.
- The built library lists 1,961 methods and accessors. A call graph from the app's entry point, its static constructors and overrides, drawn from the current build and from the released app, names 230 of them that no code calls in either (two came with the restructuring and exist only in the current build). Those are the exceptions; each is named, so a new member is never left out with them.
- The parts of the build and career forms named as unused have no use in the released app's source beyond the designer's, except that the build form removes its Improvements page when it loads.
- Tests: the exceptions are checked against the source (10, 4, 3, 2 and 10 controls; 7, 3 and 1 actions), so a stale name or a loose pattern fails.
- Not verified: a whole round with the goal. The parity tools change, so the next round captures every case again; it is the first to write this `coverage.json`.
