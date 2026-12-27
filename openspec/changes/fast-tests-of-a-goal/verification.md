# Verification

- On CI's Windows machine with the app's own tests (branch `prototype/fast-tests-trial`, run 52152892575): the tests without a window run 125 of the library's 1,961 methods. An edit of `AppArguments.Require` in the app is the only change the comparison lists, and the tests that compile that file are seen to run it. The same build compared with itself lists nothing. It adds about seven seconds to a step's check.
- The first trial failed, since a .NET program loads only what its `deps.json` lists and the probe was not in it. The copy lists it now.
- On Linux: two builds of the library around a commit that changes a comment list nothing. The tests of the new tool, of the goals, the loop and the retros pass, and the type check.
- With scripted agents: a step goes back until its library method and then its app method are run, and a window's method is not asked for.
- Not checked: a step by a real model under the rule, so how many more rounds and lines it costs is not known.
