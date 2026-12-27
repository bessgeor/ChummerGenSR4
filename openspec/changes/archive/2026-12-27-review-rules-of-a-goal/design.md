# Design

- **Only a part of the prompt.** The reviewer checks the change against the rules like against the rest of its prompt and sends findings back. It answers nothing per rule, and no approval is refused for a missing answer.
- **By files.** The reviewer gets the rules of the files the change touches. The developer's files are not known before it writes, so it gets those of the folders it may change.
- **From approval on.** A rule is in force once a person approved its goal, whichever goal or repair changes the files. Once the repository records the goal as met, only lasting rules stay.
- **Read from the project's checkout.** Goal files are out of every agent's reach, so no change can soften the rule it is reviewed by.
- **Not part of the goal's hash.** The hash says what a met goal was measured by. A rule measures nothing, so a person can add one to a met goal without measuring it again.
- **Not for a try that nobody reviews.** With `--fix-changes` a planned repair has no reviewer, and one without review rounds has none either. Both prompts stay without rules there.
- **Pull requests that people open** get no reviewer from the harness, so the rules do not reach them.
