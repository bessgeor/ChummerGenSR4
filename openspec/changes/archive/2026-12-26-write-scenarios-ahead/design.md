# Design

- **For the running thread, not the one after it.** Its discovery has not started, so nobody else chooses targets or writes the registry meanwhile, and the batch is never more than one.
- **The same graph.** A discovery thread `disc-<thread>-ahead` with the option `ahead` prepares without building tools and concludes after validating. So it is checkpointed, resumable and recorded like any other, and its jobs see the contexts they would see later.
- **Answers are taken, contexts are not.** The thread seals its own contexts from its own inventory and validates the plans against them. The answers' records keep the contexts they were asked with, and get the labels.
- **A rank is taken only when it ranks every target of the thread**; targets covered since are left out. Otherwise the rank is asked anew, and the written scenarios still count for the targets it does not call infeasible.
- **The lock says whether someone writes.** A thread that arrives early waits for the writer, which is faster than asking again. The lock ends with the writer's process, so a killed one holds nobody up. Each side makes its folder before it looks for the other's, so both cannot start unseen.
- **A usage limit ends the writing** instead of waiting it out, as the thread would wait for it. The thread takes what was finished by then.
- **The model time of the answers** counts for the thread that takes them, so both share its budget.
