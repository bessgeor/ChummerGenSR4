# Design

- **Count the ways in, not the values.** Whether an `object` holds a control is only known while the app runs. That the model takes one in without saying its type is in the compiled code, gives the same number every time, and is what a step can remove. A check of the running model is a separate tool.
- **Only what comes in counts.** An event's `object sender` and what the model passes to an interface leave the model. Methods the framework prescribes have no other form.
- **An interface counts where the model names it**, so taking its use out of one member is progress. What stands behind it is searched through helper classes and through types in between, else one more class would hide it.
- **Allowed by name, in the goal file.** Four interfaces only tell the app something or ask it for a plain answer, and a model has to do that somehow. If such an interface starts to give the model an `object` or another interface with a window behind it, that counts again.
- **Not seen: a callback of plain values**, such as an `Action` that a window gives the model. In compiled code it looks the same as a proper notification.
- **Existing tools** (ArchUnitNET, NetArchTest) check names of types only and find none of the planted ones that name nothing.
