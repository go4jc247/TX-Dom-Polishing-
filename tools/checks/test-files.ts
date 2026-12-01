// The test-file check: every source module under src/ is imported by at least one file under test/unit/ (a test, or
// a helper the tests share), so each module has tests of its own. Declaration files (.d.ts) describe code and
// aren't checked.

import type { Problem } from "./problem.ts";
import type { Import } from "./imports.ts";

const TESTS = "test/unit/";

/** The source modules (project paths under src/) that no file under test/unit/ imports. */
export function untestedModules(graph: ReadonlyMap<string, readonly Import[]>): string[] {
  const tested = new Set<string>();
  for (const [file, imports] of graph) {
    if (file.startsWith(TESTS)) for (const imported of imports) tested.add(imported.target);
  }
  return [...graph.keys()]
    .filter((file) => file.startsWith("src/") && !file.endsWith(".d.ts") && !tested.has(file))
    .sort();
}

/** One problem per source module with no test file. */
export function testFileProblems(graph: ReadonlyMap<string, readonly Import[]>): Problem[] {
  return untestedModules(graph).map((file) => ({
    file,
    line: 1,
    message:
      `No test imports ${file}. Rule: every source module has unit tests: a test file under ${TESTS} (in the ` +
      "folder matching the module's, e.g. test/unit/engine/t42/ for src/engine/t42/) that imports the module and " +
      "tests what it does. Write real tests of its behaviour; don't add an empty one.",
  }));
}
