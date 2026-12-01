import assert from "node:assert/strict";
import { test } from "node:test";
import { suppressionIn, suppressionProblems } from "../../../../tools/checks/suppressions.ts";

// The markers are built here so this file doesn't carry them itself.
const marker = (...parts: string[]): string => parts.join("");
const ESLINT = marker("eslint", "-disable");
const PRETTIER = marker("prettier", "-ignore");

test("every comment that switches a check off is found", () => {
  assert.equal(suppressionIn(`// ${ESLINT}-next-line no-var`), ESLINT);
  assert.equal(suppressionIn(`/* ${ESLINT} */`), ESLINT);
  assert.equal(suppressionIn(`// ${PRETTIER}`), PRETTIER);
  assert.equal(suppressionIn(`/* ${PRETTIER} */`), PRETTIER);
  for (const kind of ["ignore", "nocheck", "expect-error"]) {
    assert.equal(suppressionIn(`// ${marker("@ts-", kind)}`), marker("@ts-", kind));
  }
  assert.equal(suppressionIn(`// ${marker("jscpd", ":ignore")}-start`), marker("jscpd", ":ignore"));
});

test("ordinary code and comments are not suppressions", () => {
  assert.equal(suppressionIn("// the linter checks this file; reportUnusedDisableDirectives is off"), null);
  assert.equal(suppressionIn("const ignore = true; // @ts types are checked"), null);
});

test("each suppression is reported on its line, with the rule", () => {
  const problems = suppressionProblems("src/a.ts", `const a = 1;\r\n// ${ESLINT}\nconst b = 2;\n`);
  assert.equal(problems.length, 1);
  assert.equal(problems[0]?.line, 2);
  assert.match(problems[0]?.message ?? "", /Rule: no comment may turn off the linter, the formatter or the type check/);
});
