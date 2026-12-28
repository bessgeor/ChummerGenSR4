ChummerGen
-------

"Chummer is a character generator for Shadowrun 4th Edition.
Not only can you create your character quickly and easily,
but you can also use Chummer during your character's shadowrunning career,
to accurately track your Karma, Nuyen, ammo, and everything else all in one place.
Chummer also includes support for a number of optional rules and house rules and even includes
support for critters and is useful for players and Game Masters alike!
It also supports four languages: English, French, German, and Japanese.

Chummer is continuously updated to address bugs and introduce new and interesting features suggested by the community.
If you have a bug to report or idea to suggest, please report them on the issue section by using the link in the menu."

This text is a copy (slightly modified) from http://chummergen.com/

Development
-------

This fork is being modernized in small, reviewable steps by AI coding agents. The released build, `bin/ChummerGenSR4.exe`, is the reference for correct behavior and is never modified.

The agents are run by the [harness](https://github.com/bessgeor/harness), a program in a repository of its own. It builds the app from the current source, compares every screen with the released build, fixes the differences, and works toward the goals in `workflow/goals/`. What it knows of this app and records about it lies here: `workflow/adapter.json`, the test cases and characters in `parity/`, the goals and evals in `workflow/`, and the record of each fix in `fixes/`.

`workflow/harness-version.json` names the harness that CI checks a change with. To run the harness on this repository, see its README. To run the app's own tests: `dotnet test tests/AppTests.slnx`.

License
-------

The repository is under the GNU GPL v3, as Chummer's author published it. [LICENSE.md](LICENSE.md) says what the license does not cover.
