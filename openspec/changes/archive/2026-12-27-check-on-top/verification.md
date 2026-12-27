# Verification

- With real git and a scripted GitHub: a change of the source during CI's check leads to a commit on top and a second check, which can refuse the fix; a later try finds that branch as its own and merges it; a change of the workflow alone leads to no second check; a conflict keeps the fix out.
- Another loop that merges is waited for.
- The other tests of the publications and the loop pass on Linux, but for those that fail there on master, too.
- Not checked: a second check on GitHub itself.
