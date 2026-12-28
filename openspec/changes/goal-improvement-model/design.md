# Design

- The goal names no goal in `after`: it is to run before coverage is complete. So it compares each step in the cases its thread is given, and saves every test character. The other cases are compared when the goal `character-model` starts, which needs all of them alike.
- Without `after` no sentence can be kept by an earlier goal. What must stay the same is therefore in `acceptance.comparison`, which every step is held to, and not in `statements`.
- `targetFramework` is `.NET`, which .NET Framework and .NET Standard both start with. A narrower value would make this goal, once met, forbid the .NET Standard library that `character-model` asks for.
- The forbidden namespaces are those of `character-model`, so XML cannot be swapped for another of them.
- The program in this repository only checks goal files here; the loop runs from bessgeor/harness. It gets the one field it lacks and nothing of the engine.
