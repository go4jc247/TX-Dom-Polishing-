// The import-boundary check: each module imports only what its row in ARCHITECTURE.md's module table allows.
//
// How the table is read (tools/checks/architecture.ts):
// - A file belongs to the row whose path is the longest one containing it ("src/engine/t42/game.ts" is t42's).
// - A row may import files of its own folder and everything under it (so the engine's games.ts may use the games),
//   and every path written in backticks (`src/...`, `tools/...`) in its "May depend on" cell: a folder with
//   everything under it, or one file. Words in brackets there are notes for people; they aren't checked.
// - "everything" in the cell means no limit (the tests); "nothing" or "—" means only the row's own folder.

import type { ModuleRow } from "./architecture.ts";
import type { Import } from "./imports.ts";
import type { Problem } from "./problem.ts";

const RULE =
  'Rule: a module imports only its own folder and what its row\'s "May depend on" column in ARCHITECTURE.md lists. ' +
  "Fix the import (move the code to the module it belongs in, or pass the value in). Only if John agreed to the new " +
  "dependency, add it to that row in ARCHITECTURE.md in the same change.";

function covers(entry: string, file: string): boolean {
  return entry.endsWith("/") ? file.startsWith(entry) : file === entry;
}

/** The row a file belongs to: the longest row path that covers it. */
export function ownerOf(rows: readonly ModuleRow[], file: string): ModuleRow | null {
  let best: ModuleRow | null = null;
  for (const row of rows) {
    if (covers(row.path, file) && (best === null || row.path.length > best.path.length)) best = row;
  }
  return best;
}

function allows(row: ModuleRow, target: string): boolean {
  return row.unlimited || covers(row.path, target) || row.allowed.some((entry) => covers(entry, target));
}

function describe(row: ModuleRow): string {
  return row.allowed.length === 0
    ? "nothing outside its own folder"
    : `only its own folder and ${row.allowed.join(", ")}`;
}

/** Every import that crosses a boundary the table doesn't allow, and every checked file the table has no row for. */
export function boundaryProblems(rows: readonly ModuleRow[], graph: ReadonlyMap<string, readonly Import[]>): Problem[] {
  const problems: Problem[] = [];
  for (const [file, imports] of graph) {
    const row = ownerOf(rows, file);
    if (row === null) {
      problems.push({
        file,
        line: 1,
        message:
          `${file} is in no module of ARCHITECTURE.md's module table. Rule: every source file lives in a module the ` +
          "table lists, so its boundaries are known. Move it into the module it belongs to, or add a row for it.",
      });
      continue;
    }
    for (const imported of imports) {
      if (allows(row, imported.target)) continue;
      problems.push({
        file,
        line: imported.line,
        message: `${file} imports ${imported.target}, but ARCHITECTURE.md (line ${row.line}) says ${row.path} may import ${describe(row)}. ${RULE}`,
      });
    }
  }
  return problems;
}

/** Every path the table names that doesn't exist: a stale map misleads the agents that read it. */
export function stalePaths(rows: readonly ModuleRow[], exists: (path: string) => boolean): Problem[] {
  const problems: Problem[] = [];
  for (const row of rows) {
    for (const path of [row.path, ...row.allowed]) {
      if (exists(path)) continue;
      problems.push({
        file: "ARCHITECTURE.md",
        line: row.line,
        message:
          `ARCHITECTURE.md's module table names ${path}, which doesn't exist. Rule: the module map is kept ` +
          "current; update the row in the same change that moves or removes a module.",
      });
    }
  }
  return problems;
}
