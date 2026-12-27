import { deepEqual, equal, throws } from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { appLinesIn, check, indexLines, isExcepted, isOwn, linksIn } from "../app-lines.mjs";

const app = [["App/Engine.cs", [
  "using System;",
  "namespace App",
  "    int intTotal = objRocket.Fuel * objRocket.Stages;",
  '    lblFuel.Text = "Fuel: " + objRocket.Fuel.ToString();',
  "    lblFuel.Text = strEmpty;",
  "    lblFuel.Text = strEmpty; // no fuel left",
  "    return true;",
].join("\r\n")]];
const index = indexLines(app);
const found = (text) => appLinesIn(text, index).map(({ number, place }) => [number, place]);

test("a line of the app is found, whatever its spaces", () => {
  deepEqual(found("a\n\tint  intTotal = objRocket.Fuel * objRocket.Stages;\n"), [[2, "App/Engine.cs:3"]]);
});

test("a line quoted in a string is found, with its quotation marks and line breaks escaped", () => {
  deepEqual(found(String.raw`const code = "{\n    lblFuel.Text = \"Fuel: \" + objRocket.Fuel.ToString();\n}";`), [[1, "App/Engine.cs:4"]]);
  deepEqual(found("x(`int intTotal = objRocket.Fuel * objRocket.Stages;`, `lblFuel.Text = strEmpty;`)"), [[1, "App/Engine.cs:3"], [1, "App/Engine.cs:5"]]);
});

test("of two lines that start the same the longest is named", () => {
  deepEqual(found("lblFuel.Text = strEmpty; // no fuel left"), [[1, "App/Engine.cs:6"]]);
});

test("a line that is anybody's, one of a language's words or of few names, is not the app's own", () => {
  for (const line of ["using System.Collections.Generic;", "return true;", "public static class Program", "protected override void Dispose(bool disposing)",
    "for (int i = 0; i < items.Count; i++)", "Application.EnableVisualStyles();", "/// <summary>"]) equal(isOwn(line), false, line);
  for (const line of ["lblFuel.Text = strEmpty;", "private void cmdLaunch_Click(object sender, EventArgs e)"]) equal(isOwn(line), true, line);
  deepEqual(found("using System;\nnamespace App\nreturn true;\nint total = rocket.Fuel * rocket.Stages;"), []);
});

test("an exception covers a file, a folder, or one line of a file", () => {
  const exceptions = [{ path: "tools/a.ts" }, { path: "samples/" }, { path: "tools/b.ts", line: "one" }];
  const covered = [["tools/a.ts", "x"], ["samples/deep/c.ts", "x"], ["tools/b.ts", "one"], ["tools/b.ts", "two"], ["tools/a.tsx", "x"]];
  deepEqual(covered.map(([file, line]) => isExcepted(exceptions, file, line)), [true, true, true, false, false]);
});

test("a project that links the app, its files or its tests is found, and one that links the harness is not", () => {
  const project = String.raw`<Project>
  <ProjectReference Include="..\..\src\Tool\Tool.csproj" />
  <ProjectReference Include="..\..\..\App\App.csproj" />
  <Compile Include="..\..\..\App\Engine.cs" Link="App\Engine.cs" />
  <PackageReference Include="App" Version="1.0.0" />
  <Compile Include="../../../tests/App.Tests/Fake.cs" />`;
  deepEqual(linksIn("parity/tests/Tool.Tests/Tool.Tests.csproj", project, ["App", "tests"]).map(({ number, place }) => [number, place]),
    [[3, "App/App.csproj"], [4, "App/Engine.cs"], [6, "tests/App.Tests/Fake.cs"]]);
});

test("a line of the app planted in the harness is found, and nothing to compare with is a failure", () => {
  const root = mkdtempSync(join(tmpdir(), "app-lines-"));
  try {
    const write = (path, text) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    };
    write("workflow/adapter.json", JSON.stringify({ compiledFolders: ["App"] }));
    write("ci/app-lines-exceptions.json", JSON.stringify([{ path: "workflow/tests/known.test.ts", reason: "r" }]));
    write("ci/ownership.json", JSON.stringify({ harness: ["ci/", "docs/", "workflow/"], project: ["App/", "workflow/adapter.json", "workflow/evals/"] }));
    write(...app[0]);
    for (const path of ["docs/notes.md", "workflow/tests/known.test.ts", "workflow/tests/planted.test.ts", "workflow/evals/benchmark/item.json"]) write(path, 'a\n"lblFuel.Text = strEmpty;"\n');
    execFileSync("git", ["init", "-q"], { cwd: root });
    execFileSync("git", ["add", "-A"], { cwd: root, stdio: "ignore" });
    deepEqual(check(root), ["docs/notes.md", "workflow/tests/planted.test.ts"].map((file) => ({ file, number: 2, line: "lblFuel.Text = strEmpty;", place: "App/Engine.cs:5" })));
    const other = join(root, "other");
    mkdirSync(join(other, "workflow"), { recursive: true });
    mkdirSync(join(other, "Engine"));
    writeFileSync(join(other, "workflow", "adapter.json"), JSON.stringify({ compiledFolders: ["Engine"] }));
    writeFileSync(join(other, "Engine", "Valve.cs"), "    lblValve.Text = strPressure;\n");
    for (const args of [["init", "-q"], ["add", "-A"]]) execFileSync("git", args, { cwd: other, stdio: "ignore" });
    deepEqual(check(root, other), [], "the lines are those of the project it is given");
    write("docs/valve.md", "`lblValve.Text = strPressure;`\n");
    execFileSync("git", ["add", "docs"], { cwd: root });
    deepEqual(check(root, other).map(({ file, place }) => [file, place]), [["docs/valve.md", "Engine/Valve.cs:1"]]);
    write("workflow/adapter.json", JSON.stringify({ compiledFolders: ["Gone"] }));
    throws(() => check(root), /nothing could be compared/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
