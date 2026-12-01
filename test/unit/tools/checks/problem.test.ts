import assert from "node:assert/strict";
import { test } from "node:test";
import { formatProblem } from "../../../../tools/checks/problem.ts";

test("a problem prints where it is, then what is wrong", () => {
  assert.equal(formatProblem({ file: "src/a.ts", line: 4, message: "Wrong." }), "src/a.ts:4\n  Wrong.");
});
