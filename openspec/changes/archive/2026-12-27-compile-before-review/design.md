# Design

## Decisions

- **Compiling runs nothing of the change.** The review comes first because the checks execute the change on a person's PC. A build does not: a change may touch no project file, package or generator, and a refused line or file ends the round before this step. So the build may come before the review; running tests may not.
- **Both compilers in one go.** A round is a model job, so it learns the messages of both. The build of the window tests stands on the same tools and is left out when those do not build.
- **The machine is told apart.** When the parity tools do not build without the change either, the work ends as cut short, as in the checks.
- **The checks still compile.** They run the tests in a tree of their own, whose build they need. The added minutes of the machine cost less than a review.

## Risks

- A round takes a few minutes longer when it changes C#.
