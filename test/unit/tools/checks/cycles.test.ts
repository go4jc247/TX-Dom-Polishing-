import assert from "node:assert/strict";
import { test } from "node:test";
import { cycleProblems, importCycles } from "../../../../tools/checks/cycles.ts";
import type { Import } from "../../../../tools/checks/imports.ts";

const to = (target: string, typeOnly = false): Import => ({ target, line: 1, typeOnly });

test("files that import each other in a circle are one group", () => {
  const graph = new Map<string, Import[]>([
    ["a.ts", [to("b.ts")]],
    ["b.ts", [to("c.ts")]],
    ["c.ts", [to("a.ts"), to("d.ts")]],
    ["d.ts", []],
  ]);
  assert.deepEqual(importCycles(graph), [["a.ts", "b.ts", "c.ts"]]);
});

test("a chain without a way back is no cycle, and type-only imports never make one", () => {
  const graph = new Map<string, Import[]>([
    ["a.ts", [to("b.ts")]],
    ["b.ts", [to("a.ts", true)]],
  ]);
  assert.deepEqual(importCycles(graph), []);
});

test("a cycle's problem names the loop and the rule", () => {
  const graph = new Map<string, Import[]>([
    ["x.ts", [to("y.ts")]],
    ["y.ts", [to("x.ts")]],
  ]);
  const [problem] = cycleProblems(graph);
  assert.equal(problem?.file, "x.ts");
  assert.match(problem?.message ?? "", /x\.ts -> y\.ts -> x\.ts/);
  assert.match(problem?.message ?? "", /Rule: no import cycles/);
});
