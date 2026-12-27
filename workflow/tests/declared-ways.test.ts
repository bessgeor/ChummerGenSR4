import { equal, match } from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { PlannedCase } from "../src/cases/case-plan.js";
import {
  brokenWays,
  declareWays,
  type Reached,
  type ScreenItems,
  type WaysInput,
} from "../src/coverage/declared-ways.js";
import type { CoverageGoal } from "../src/goal/goal-file.js";
import { fixtureCoverageGoal } from "./goal-fixtures.js";
import { inventory, scratch } from "./inventory-fixtures.js";

const { measure } = fixtureCoverageGoal;
const all = Object.fromEntries(Object.keys(measure.atLeast).map((name) => [name, 100]));
const goal: CoverageGoal = {
  ...fixtureCoverageGoal,
  measure: { ...measure, atLeast: { ...measure.atLeast, ...all }, exceptions: [] },
};
const character = join(scratch(), "a.chum");
writeFileSync(character, "<character>\n</character>\n");

const planned = (name: string, actions: PlannedCase["actions"]): PlannedCase => ({
  name,
  characterFile: "a.chum",
  fixturePath: character,
  mode: "build",
  actions,
  startupDelaySeconds: 1,
  settleMilliseconds: 1,
  captureFilter: null,
});
const suite = [
  planned("build-a", [{ type: "click", control: "cmdAdd" }]),
  planned("build-a@more", [{ type: "capture", name: "shown" }]),
];
const none = new Map<string, string>();
const reached: Reached = {
  controls: new Map([["frmCreate.cmdAdd", "build-a"], ["frmCreate.other", "build-a@more"]]),
  actions: new Map([["frmCreate.cmdAdd.Click", "build-a"]]),
  messages: none,
  tooltips: none,
  methods: new Map([["Chummer.Gear.Save()", "build-a@more"]]),
  properties: none,
  characters: new Map([["build-a", "build-a"]]),
};
const items: ScreenItems = {
  controls: ["frmCreate.cmdAdd", "frmCreate.other"],
  actions: ["frmCreate.cmdAdd.Click"],
  messages: [],
  tooltips: [],
};
const ways = declareWays(goal, suite, reached);
const check = (change: Partial<WaysInput> = {}) =>
  brokenWays({ goal, ways, suite, inventory, items, ...change });

test("a goal is kept while each item has a case that still does what it did", () => {
  equal(check(), null);
  // An item that left the source needs no way.
  equal(check({ items: { ...items, controls: ["frmCreate.other"] } }), null);
  // Another checkout of the same character may end its lines otherwise.
  writeFileSync(character, "<character>\r\n</character>\r\n");
  equal(check(), null);
  writeFileSync(character, "<character>\n</character>\n");
});

test("something new in the source needs a way", () => {
  const messages = ["Sure?"];
  match(check({ items: { ...items, messages } })!, /1 of 1 messages have no way.*\n +Sure\?$/);
});

test("a case that is gone or changed is no way, for what no case shows by itself either", () => {
  const removed = check({ suite: suite.slice(0, 1) })!;
  match(removed, /case build-a@more is no way any more: no case file has it/);
  match(removed, /1 of 2 controls .*\n +frmCreate\.other\n/);
  match(removed, /1 of 1 methods .*\n +Chummer\.Gear\.Save\(\)$/);
  const changed = [planned("build-a", [{ type: "click", control: "cmdOK" }]), suite[1]!];
  match(check({ suite: changed })!, /its actions or its character changed/);
});

test("a case is no way once a control it uses left the source", () => {
  const classes = inventory.classes.map((item) => ({
    ...item,
    controls: item.controls.filter((control) => control.name !== "cmdAdd"),
  }));
  const broken = check({ inventory: { ...inventory, classes } })!;
  match(broken, /it uses cmdAdd, which the source does not have/);
  match(broken, /1 of 1 characters/);
});
