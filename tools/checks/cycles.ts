// The import-cycle check (Palladium's ARCH-002, the same logic as its import-cycles tool): no group of files imports
// each other in a circle. Type-only imports don't count: they are erased before the code runs.

import type { Problem } from "./problem.ts";
import type { Import } from "./imports.ts";

/** The groups of files that import each other in a cycle (strongly connected components of two or more files). */
export function importCycles(graph: ReadonlyMap<string, readonly Import[]>): string[][] {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const groups: string[][] = [];
  const next = (file: string): string[] =>
    (graph.get(file) ?? []).filter((imported) => !imported.typeOnly).map((imported) => imported.target);

  const visit = (file: string): void => {
    index.set(file, index.size);
    low.set(file, index.size - 1);
    stack.push(file);
    onStack.add(file);
    for (const target of next(file)) {
      if (!index.has(target)) {
        visit(target);
        low.set(file, Math.min(low.get(file) ?? 0, low.get(target) ?? 0));
      } else if (onStack.has(target)) {
        low.set(file, Math.min(low.get(file) ?? 0, index.get(target) ?? 0));
      }
    }
    if (low.get(file) === index.get(file)) closeGroup(file);
  };
  // The files on the stack down to `file` form one group.
  const closeGroup = (file: string): void => {
    const group: string[] = [];
    for (let member = stack.pop(); member !== undefined; member = stack.pop()) {
      onStack.delete(member);
      group.push(member);
      if (member === file) break;
    }
    if (group.length > 1) groups.push(group.sort());
  };

  for (const file of [...graph.keys()].sort()) if (!index.has(file)) visit(file);
  return groups;
}

/** One problem per import cycle. */
export function cycleProblems(graph: ReadonlyMap<string, readonly Import[]>): Problem[] {
  return importCycles(graph).map((group) => ({
    file: group[0] ?? "",
    line: 1,
    message:
      `These files import each other in a circle: ${[...group, group[0]].join(" -> ")}. Rule: no import cycles, ` +
      "because files tied in a circle can't be changed or tested alone. Move what they share into one file both " +
      "can import, or pass it in.",
  }));
}
