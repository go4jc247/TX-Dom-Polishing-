// The project's own rules that ESLint can't express, run by `npm run check` (the `rules` script):
// - import boundaries: each module imports only what its row in ARCHITECTURE.md's module table allows;
// - ARCHITECTURE.md names no file or folder that doesn't exist;
// - no import cycles;
// - no comment switches a check off.
// `node tools/check-rules.ts --test-files` runs the test-file check instead (every source module has a test; not yet
// part of `npm run check`, see docs/LITE-NOTES.md). Each problem printed says what is wrong and what the rule is.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { moduleRows } from "./checks/architecture.ts";
import { boundaryProblems, stalePaths } from "./checks/boundaries.ts";
import { cycleProblems } from "./checks/cycles.ts";
import { importGraph, projectPath } from "./checks/imports.ts";
import type { Problem } from "./checks/problem.ts";
import { formatProblem } from "./checks/problem.ts";
import { suppressionProblems } from "./checks/suppressions.ts";
import { testFileProblems } from "./checks/test-files.ts";

const HERE = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(HERE), "..");
const CODE = /\.(?:ts|mts|cts|js|mjs|cjs|css)$/;
const SKIP = new Set(["node_modules", "dist", "data", "test-results", ".git", ".claude"]);

/** Every code file under a folder of the project, as project paths. */
export function codeFiles(root: string, folder: string): string[] {
  const found: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        if (!SKIP.has(name)) walk(path);
      } else if (CODE.test(name)) found.push(projectPath(root, path));
    }
  };
  if (existsSync(join(root, folder))) walk(join(root, folder));
  return found;
}

function typescriptFiles(root: string, folders: readonly string[]): string[] {
  return folders.flatMap((folder) => codeFiles(root, folder)).filter((file) => file.endsWith(".ts"));
}

/** The rules `npm run check` runs. */
export function ruleProblems(root: string): Problem[] {
  const rows = moduleRows(readFileSync(join(root, "ARCHITECTURE.md"), "utf8"));
  const graph = importGraph(root, typescriptFiles(root, ["src", "tools"]));
  const topFiles = readdirSync(root).filter((name: string) => CODE.test(name) && statSync(join(root, name)).isFile());
  const scanned = [...topFiles, ...["src", "tools", "test"].flatMap((folder) => codeFiles(root, folder))];
  return [
    ...stalePaths(rows, (path) => existsSync(join(root, path))),
    ...boundaryProblems(rows, graph),
    ...cycleProblems(graph),
    ...scanned.flatMap((file) => suppressionProblems(file, readFileSync(join(root, file), "utf8"))),
  ];
}

/** The test-file rule: every source module has a test. */
export function testFileRule(root: string): Problem[] {
  return testFileProblems(importGraph(root, typescriptFiles(root, ["src", "test"])));
}

// Run as a command, not imported by a test.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === HERE) {
  const testFiles = process.argv.includes("--test-files");
  const problems = testFiles ? testFileRule(ROOT) : ruleProblems(ROOT);
  for (const problem of problems) console.error(formatProblem(problem));
  const name = testFiles ? "test-file check" : "project rules";
  if (problems.length > 0) {
    console.error(`\n${problems.length} problem(s) with the ${name}. Fix the code; never weaken the rule.`);
    process.exitCode = 1;
  } else {
    console.log(`${name}: all pass`);
  }
}
