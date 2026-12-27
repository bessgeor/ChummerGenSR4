# Design

## Decisions

- **Examples beside the patterns.** A regular expression is hard to read for a job, and a rule in words goes out of date unnoticed. The examples are in the same file as the patterns, and a test holds each against them.
- **The modules come from one list,** which also makes the pattern of allowed imports.
- **A repair gets no C# rules,** as it may not change C#.

## Risks

- The examples are not complete, and say so ("and what is like them"). The program still decides.
