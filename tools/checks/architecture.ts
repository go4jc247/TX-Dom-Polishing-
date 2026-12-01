// Reads the module map in ARCHITECTURE.md: each module's folder and what it may import. The map is the one place the
// boundaries are written, so the boundary check always matches what the agents read.

/** One row of the module table. */
export interface ModuleRow {
  /** The module's folder ("src/engine/t42/"), or a single file. */
  path: string;
  /** The project files and folders it may import (the backticked `src/...` paths in its "May depend on" cell). */
  allowed: string[];
  /** "everything" in the cell: the module may import any file (the tests). */
  unlimited: boolean;
  /** The row's 1-based line in ARCHITECTURE.md. */
  line: number;
}

const TABLE_HEADING = "## Modules";
const PATH = /`((?:src|tools|test)\/[^`\s]*)`/g;

/** The table's lines, each row joined into one line even when it was wrapped. */
function tableRows(text: string): { row: string; line: number }[] {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === TABLE_HEADING);
  const rows: { row: string; line: number }[] = [];
  let open: { row: string; line: number } | null = null;
  for (let index = start + 1; start >= 0 && index < lines.length; index++) {
    const line = lines[index] ?? "";
    if (open === null && line.startsWith("## ")) break;
    if (open !== null) open.row += ` ${line.trim()}`;
    else if (line.startsWith("| `")) open = { row: line.trim(), line: index + 1 };
    if (open !== null && open.row.endsWith("|")) {
      rows.push(open);
      open = null;
    }
  }
  return rows;
}

/** The module rows of ARCHITECTURE.md's "## Modules" table. */
export function moduleRows(text: string): ModuleRow[] {
  return tableRows(text).map(({ row, line }) => {
    const first = row.slice(1, row.indexOf(" | ", 1));
    const last = row.slice(row.lastIndexOf(" | ") + 3, -1);
    const path = /`([^`]+)`/.exec(first)?.[1] ?? first.trim();
    const allowed = [...last.matchAll(PATH)].map((match) => match[1] ?? "");
    return { path, allowed, unlimited: last.trim() === "everything", line };
  });
}
