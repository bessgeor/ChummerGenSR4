# Verification

## 2.1 Call graph, reachable classes and unsafe bindings

Fixture-tested scope only: this task has no live run. Nothing below is live capture evidence, and the canonical executable was not launched.

### Commands

- `npm run workflow:typecheck`: exit 0, no output from `tsc`.
- `npm run openspec:validate`: exit 0, `Totals: 19 passed, 0 failed (19 items)`.
- `npm run workflow:test`, four runs:
  - Run 1 failed: `# tests 727`, `# pass 726`, `# fail 1`. The failing test and its output:

    ```
    not ok 314 - the manifest records tuples, observations, proven tab changes and deferrals
      location: 'workflow\\tests\\inventory-manifest.test.ts:1:5619'
      failureType: 'testCodeFailure'
      error: |-
        Expected values to be strictly deep-equal:
        + actual - expected
        ... Skipped lines

          {
            activeClasses: 3,
            classes: 4,
            controls: {
              active: 10,
        ...
            },
        +   reachableClasses: 0,
            tuples: {
              'not-captured': 1,
              'not-run': 1,
              'optional-absent': 0,
              'skipped-optional': 0,

      code: 'ERR_ASSERTION'
      name: 'AssertionError'
    ```

    The manifest's totals gained `reachableClasses`, which the test's expected totals did not list; the expectation was updated.
  - Run 2 passed: `# tests 740`, `# pass 740`, `# fail 0`.
  - Run 3, after the review fixes (constructors, event subscribers, calls on other receivers), passed: `# tests 743`, `# pass 743`, `# fail 0`.
  - Run 4, with `base.Close()`, object initializers, the form's own context menu, the reachable count on the `Inventory:` line and the error for schema version 1 documents, passed: `# tests 745`, `# pass 745`, `# fail 0`.

### Evidence by the task's line (`workflow/tests/inventory-call-graph.test.ts` unless noted)

| Evidence | Test |
|---|---|
| An effect three calls deep | `an effect three calls away from the handler is the binding's effect`: `tsbSave_Click` → `mnuFileSave_Click` → `SaveCharacter` → `SaveCharacterAs`, which shows the designer's `SaveFileDialog`, gives `unsafe: SaveFileDialog` |
| An effect in another class | `an effect in another class is followed by the method's name` (`_objViewModel.Print()` creates a `frmViewer`); `a call resolves to the calling class's own method of that name first, a call on another object to every class's` |
| `Close()` on the form | `closing the main form or a character form is an effect; a dialog closing itself is not` |
| A network call | `an effect in another class …`: `cmdCheckUpdate_Click` reaches `Updater.Download`, which uses `HttpWebRequest` |
| A menu assigned to tree nodes in code | `a menu the code assigns to tree nodes belongs to every tree view of the class, not one the code assigns to a control`; `a menu assigned in code goes to a class's only tree view, and the form's own menu to none` |
| A reachable dialog | `a dialog a provable, safe binding opens is reachable, and the unsafe bindings are deferred with their reason`: `frmExpense` is `reachable` with the entry `frmCareer.cmdKarmaGained.Click`, `frmNotes` through the node menu item `tsQualityNotes`, and their controls count as active |
| A refused deferral | `a reachable class deferred because no case opens it is refused, naming it and a binding that opens it` |
| A binding that opens a deferred class | `frmMain.mnuHelpAbout.Click` (a main menu item, which no action can raise) is `unsafe: opens frmAbout`; `an unsafe binding opens nothing reachable, and a dialog only an unsafe binding opens stays deferred` |
| The inventory of the app's own source | `the app's own source: effects, prompts, opened dialogs, node menus and the committed scope's reachable classes` |

Further tests: constructors (`creating an object runs its constructors, but not the designer's layout method`), event subscribers (`raising an event the app declares runs the methods the code subscribes to it`), the parser (`the code parser reads methods, expression bodies, nested classes and fields, and fails an unbalanced brace`, `a handler the code parser cannot find fails the inventory`), `base.Close()` and object initializers (`base.Close() closes the form, and an object initializer runs the constructor`), baseline documents of schema version 1 (`workflow/tests/discovery-graph.test.ts`: `baseline documents of schema version 1 are a setup error that says to start a new thread`) and known labels (`workflow/tests/discovery-targets.test.ts`: `a reachable class's designer texts are known labels, a deferred class's are not`).

### The app's own source

`npm run inventory -- --out out/inventory/call-graph` (no capture runs, the committed `parity/inventory/scope.json`): exit 0, `Inventory: 69 classes (10 active, 42 reachable), controls observed 0/1982, interactions exercised 0/1053, tuples observed 0/250, unresolved 0`.

The figures below were printed from the two documents it wrote by this command:

```bash
node -e '
const fs = require("fs");
const d = "out/inventory/call-graph/";
const s = JSON.parse(fs.readFileSync(d + "source-inventory.json"));
const m = JSON.parse(fs.readFileSync(d + "coverage-manifest.json"));
console.log(JSON.stringify(s.totals));
console.log(JSON.stringify({ activeClasses: m.totals.activeClasses, reachableClasses: m.totals.reachableClasses, controls: m.totals.controls, interactions: m.totals.interactions }));
console.log("unsafe", m.interactions.filter((i) => i.status === "deferred" && i.reason.startsWith("unsafe: ")).length);
for (const id of ["frmCareer.tsbSave.Click", "frmCareer.mnuFileClose.Click", "frmCareer.cmdKarmaGained.Click"]) {
  const b = s.classes.flatMap((c) => c.interactions).find((i) => i.id === id);
  console.log(id, JSON.stringify({ opens: b.opens, prompts: b.prompts, effects: b.effects, reason: m.interactions.find((i) => i.id === id).reason ?? null }));
}
console.log("deferred", m.classes.filter((c) => c.scope === "deferred").map((c) => c.name).join(", "));
'
```

```
{"classes":69,"controls":2807,"interactions":1295}
{"activeClasses":10,"reachableClasses":42,"controls":{"active":1982,"observed":0,"windowless":425,"deferred":400},"interactions":{"active":1053,"exercised":0,"deferred":242}}
unsafe 93
frmCareer.tsbSave.Click {"opens":[],"prompts":false,"effects":["SaveFileDialog"],"reason":"unsafe: SaveFileDialog"}
frmCareer.mnuFileClose.Click {"opens":[],"prompts":false,"effects":["Close"],"reason":"unsafe: Close"}
frmCareer.cmdKarmaGained.Click {"opens":["frmExpense","frmSelectAttribute","frmSelectItem","frmSelectMentorSpirit","frmSelectNumber","frmSelectSide","frmSelectSkill","frmSelectSkillGroup","frmSelectSpell","frmSelectText","frmSelectWeaponCategory"],"prompts":true,"effects":[],"reason":null}
deferred frmAbout, frmCreateCyberwareSuite, frmCreatePACKSKit, frmDiceHits, frmExport, frmHistory, frmLifestyleNuyen, frmMetatype, frmOptions, frmPrintMultiple, frmSelectBP, frmSelectCyberwareSuite, frmSelectPACKSKit, frmSelectSetting, frmTest, frmUpdate, frmViewer
```

The scope file as it is on `master` fails the check. `git show master:parity/inventory/scope.json > out/inventory/scope-master.json`, then `npm run inventory -- --scope out/inventory/scope-master.json --out out/inventory/old-scope`: exit 3, with a `Setup error:` that begins `The scope file out/inventory/scope-master.json defers classes because no case opens them, but a binding of an active or reachable class opens them: frmSelectAttribute (opened by ContactControl.cmdDelete.Click), frmSelectItem (opened by ContactControl.cmdDelete.Click), …`. In the committed scope file the 42 reachable classes instead give the reason that they are reached from the bindings that open them.

### Unverified

- No capture run read the new manifest: whether the reachable dialogs' controls are observed when a plan opens them is not shown here.
