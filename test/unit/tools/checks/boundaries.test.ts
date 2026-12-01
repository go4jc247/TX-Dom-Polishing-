import assert from "node:assert/strict";
import { test } from "node:test";
import type { ModuleRow } from "../../../../tools/checks/architecture.ts";
import { boundaryProblems, ownerOf, stalePaths } from "../../../../tools/checks/boundaries.ts";
import type { Import } from "../../../../tools/checks/imports.ts";

const row = (path: string, allowed: string[] = [], unlimited = false): ModuleRow => ({
  path,
  allowed,
  unlimited,
  line: 1,
});
const ROWS = [
  row("src/engine/"),
  row("src/engine/core/", ["src/engine/tiles.ts"]),
  row("src/host/", ["src/engine/games.ts", "src/engine/ai/"]),
  row("src/client/ui/", ["src/engine/"]),
  row("test/", [], true),
];
const uses = (...targets: string[]): Import[] => targets.map((target) => ({ target, line: 3, typeOnly: false }));
const problemsOf = (file: string, imports: Import[]): string[] =>
  boundaryProblems(ROWS, new Map([[file, imports]])).map((problem) => problem.message);

test("a file belongs to the row with the longest path containing it", () => {
  assert.equal(ownerOf(ROWS, "src/engine/core/trick.ts")?.path, "src/engine/core/");
  assert.equal(ownerOf(ROWS, "src/engine/games.ts")?.path, "src/engine/");
  assert.equal(ownerOf(ROWS, "src/engine/ai/t42/weights.ts")?.path, "src/engine/");
  assert.equal(ownerOf(ROWS, "src/server/app.ts"), null);
});

test("a module may import its own folder and everything under it", () => {
  assert.deepEqual(problemsOf("src/engine/games.ts", uses("src/engine/tiles.ts", "src/engine/core/trick.ts")), []);
});

test("a listed folder allows everything under it; a listed file allows only that file", () => {
  assert.deepEqual(problemsOf("src/client/ui/hint.ts", uses("src/engine/ai/bot.ts", "src/engine/t42/play.ts")), []);
  assert.deepEqual(problemsOf("src/host/room.ts", uses("src/engine/games.ts", "src/engine/ai/bot.ts")), []);
  assert.equal(problemsOf("src/host/room.ts", uses("src/engine/t42/game.ts")).length, 1);
  assert.equal(problemsOf("src/engine/core/trick.ts", uses("src/engine/seats.ts")).length, 1);
});

test("a breach says which import broke which row, what the row allows, and the rule", () => {
  const [message] = problemsOf("src/engine/core/trick.ts", uses("src/host/room.ts"));
  assert.match(message ?? "", /src\/engine\/core\/trick\.ts imports src\/host\/room\.ts/);
  assert.match(message ?? "", /may import only its own folder and src\/engine\/tiles\.ts/);
  assert.match(message ?? "", /Rule: a module imports only/);
  const [none] = problemsOf("src/engine/tiles.ts", uses("src/host/room.ts"));
  assert.match(none ?? "", /may import nothing outside its own folder/);
});

test("a row marked everything may import anything", () => {
  assert.deepEqual(problemsOf("test/unit/host/play.test.ts", uses("src/host/room.ts", "tools/build.ts")), []);
});

test("a file in no row is a problem, even with no imports", () => {
  const [message] = problemsOf("src/server/app.ts", []);
  assert.match(message ?? "", /src\/server\/app\.ts is in no module of ARCHITECTURE\.md's module table/);
});

test("every path the table names must exist", () => {
  const exists = (path: string): boolean => path !== "src/engine/ai/";
  const problems = stalePaths(ROWS, exists);
  assert.equal(problems.length, 1);
  assert.match(problems[0]?.message ?? "", /names src\/engine\/ai\/, which doesn't exist/);
});
