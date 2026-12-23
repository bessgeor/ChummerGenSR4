# Design

## Decisions

- **Only what was compared counts.** The inventory counts a control once it was on screen and an action once it was done. Here a control needs a capture that matched the released app's, and an action needs the next capture of its case to match, since a later one can hide what it did.
- **The character model has its own measure.** Windows show only part of what it does. `Parity.ModelReach` adds a call to the start of each method of a copy of the library; the copy runs every case beside the released app, and a method counts when a case that ran it matched. Accessors that only read or write a field and code the compiler wrote are left out, or they would hide the rest: 686 methods remain.
- **Saves are compared as files.** The test characters are renamed, saved and compared with the files the released app saves. All must match, since this is the direct test of the earlier split.
- **What cannot be covered stays visible.** Bindings that no case action can raise, dialogs out of scope and methods that only printing runs are listed with their reasons, not counted and not hidden. The goal file also lists what the measures cannot see, and the report repeats it.
- **Shares, not everything.** 95% of the controls, 90% of the actions, 80% of the messages, 85% of the methods, all saved characters. Some targets cannot be shown with the test characters there are, so 100% would hold the next goal for good. The numbers are in the goal file and are a person's to change.
- **A measured run is kept.** Results are stored by source, tools, machine, app data, case and character in `out/workflow/coverage/`, so a thread runs only the cases added since. A case that failed or differed is not kept and runs again.
- **Once met, it stays met.** Steps of the next goal change the source, and measuring all of it again after each would cost hours for nothing: a step has its own comparison. A changed goal file is measured anew.
- **The discovery does the work.** It already turns what is not covered into targets and cases. A held goal leaves the decision to go on to the discovery's own rule, so the loop ends when discovery is exhausted and says what is missing. It also runs beside a difference that no repair fixed: discovered cases that differ are common, and one of them would otherwise end the loop. Scenarios that only show a difference are not admitted then, or a difference on a common window would admit new ones for ever.

## Alternatives

- *Counting the branches or lines of a method*: more exact, but it needs the source positions of a Windows debug file and moves jumps in the code. It can replace the method count later.
- *A profiler for .NET Framework*: it needs a native library and registration on every desktop lane.
- *Letting single steps start where their code is covered*: a step's effects do not stay in the code it touches.

## Risks

- A difference that no repair fixes is diagnosed and repaired again in every thread of the loop, as before, which now can be many threads.
- 265 of the 306 messages belong to actions that also open a dialog. The proof of a message needs the capture right after the action, so they are listed and not asked for. Proving them needs another rule in the inventory.
- Discovery aims at windows. Methods that no window target reaches stay uncovered, and the loop then ends with them listed. They need targets of their own, which this change does not add.
- A method counts after one run, whichever branch it took.
- Only a desktop can show how long the instrumented run takes and that the copy behaves alike there; fixture tests cannot.
- `bin/ChummerGenSR4.exe` is read by the capture runner as before and never instrumented.
