# Design

- **From the sentence, not from a number.** For each sentence: which change would break it, and does the check fail on that change? "The model contains no XML" breaks with one use, which the measure finds in the build. "Stored cases reach everything" breaks when something new appears or a case goes, which a list and its declared ways find.
- **"The app behaves as before" is kept by the earlier goal.** It compares two versions of the app, so it is a condition on each step, checked in the cases of the coverage goal. After the last step what has to stay is that those cases still reach everything.
- **The list comes from the source each time.** The inventory that the discovery uses lists controls, actions, messages and tooltips in four seconds without a build. A list stored with the goal would not know what was added later.
- **One case for an item.** Naming every case that reaches it would make the file hundreds of times larger. A pull request that removes a case which others could stand in for has to have the goal measured again.
- **A way is tied to what the case did.** The hash covers its actions and its character, so a changed case is not taken for the one that was seen to reach the item.
- **Implemented means:** the case is in a case file, does what it did, every control it uses is in the source, and the tool performs every kind of action.
- **What it does not show.** That a case still shows the item when it runs. Only running it does, which the comparison of a step and of a build does. This check is the quick one in between.
- **Methods, properties and saved characters** are counted on the released app, which never changes. For them the declared cases have to stay.
