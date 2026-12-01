import assert from "node:assert/strict";
import { test } from "node:test";
import type { Import } from "../../../../tools/checks/imports.ts";
import { testFileProblems, untestedModules } from "../../../../tools/checks/test-files.ts";

const to = (target: string): Import => ({ target, line: 1, typeOnly: false });
const GRAPH = new Map<string, Import[]>([
  ["src/engine/tiles.ts", []],
  ["src/engine/seats.ts", [to("src/engine/tiles.ts")]],
  ["src/engine/rng.ts", []],
  ["src/client/web/assets.d.ts", []],
  ["test/unit/engine/tiles.test.ts", [to("src/engine/tiles.ts")]],
  ["test/unit/engine/fixtures.ts", [to("src/engine/rng.ts")]],
]);

test("a module counts as tested when a test, or a helper the tests share, imports it", () => {
  assert.deepEqual(untestedModules(GRAPH), ["src/engine/seats.ts"]);
});

test("being imported by other source code doesn't count, and declaration files aren't checked", () => {
  assert.ok(!untestedModules(GRAPH).includes("src/client/web/assets.d.ts"));
  assert.ok(untestedModules(GRAPH).includes("src/engine/seats.ts"));
});

test("a module with no test is reported with the rule", () => {
  const [problem] = testFileProblems(GRAPH);
  assert.equal(problem?.file, "src/engine/seats.ts");
  assert.match(problem?.message ?? "", /Rule: every source module has unit tests/);
});
