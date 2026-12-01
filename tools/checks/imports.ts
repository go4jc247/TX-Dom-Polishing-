// The project's own import graph, for the boundary, cycle and test-file checks: which project files each file imports,
// read with the TypeScript parser (so an import in a comment or a string is never counted).

import { readFileSync } from "node:fs";
import { posix, relative, resolve, sep } from "node:path";
import ts from "typescript";

/** One import of a project file. */
export interface Import {
  /** The imported file, relative to the project's top folder, with forward slashes. */
  target: string;
  /** The 1-based line of the import. */
  line: number;
  /** An `import type` or `export type`: erased when the code runs, so it loads nothing. */
  typeOnly: boolean;
}

/** A project file's path relative to the top folder, always with forward slashes. */
export function projectPath(root: string, file: string): string {
  return relative(root, file).split(sep).join("/");
}

/** Where a relative specifier written in `from` (a project path) points, as a project path; null for a package. */
export function resolveSpecifier(from: string, specifier: string): string | null {
  if (!specifier.startsWith("./") && !specifier.startsWith("../")) return null;
  return posix.normalize(posix.join(posix.dirname(from), specifier));
}

function lineOf(source: ts.SourceFile, node: ts.Node): number {
  return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
}

type Specifier = { text: string; typeOnly: boolean };

/** An `import ... from` or `export ... from` statement's specifier. */
function declaredSpecifier(node: ts.Node): Specifier | null {
  if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
    return { text: node.moduleSpecifier.text, typeOnly: node.importClause?.isTypeOnly === true };
  }
  if (ts.isExportDeclaration(node) && node.moduleSpecifier !== undefined && ts.isStringLiteral(node.moduleSpecifier)) {
    return { text: node.moduleSpecifier.text, typeOnly: node.isTypeOnly };
  }
  return null;
}

/** A dynamic `import("...")`'s specifier. */
function dynamicSpecifier(node: ts.Node): Specifier | null {
  if (!ts.isCallExpression(node) || node.expression.kind !== ts.SyntaxKind.ImportKeyword) return null;
  const argument = node.arguments[0];
  return argument !== undefined && ts.isStringLiteralLike(argument) ? { text: argument.text, typeOnly: false } : null;
}

function moduleSpecifier(node: ts.Node): Specifier | null {
  return declaredSpecifier(node) ?? dynamicSpecifier(node);
}

/** Every specifier a file's text imports (static, re-exported or dynamic), with its line. */
export function specifiersIn(fileName: string, text: string): { text: string; line: number; typeOnly: boolean }[] {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const found: { text: string; line: number; typeOnly: boolean }[] = [];
  const visit = (node: ts.Node): void => {
    const spec = moduleSpecifier(node);
    if (spec !== null) found.push({ ...spec, line: lineOf(source, node) });
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** The project files a file (a project path) imports. Imports of packages and of files outside `known` are left out. */
export function importsOf(path: string, text: string, known: ReadonlySet<string>): Import[] {
  const imports: Import[] = [];
  for (const spec of specifiersIn(path, text)) {
    const target = resolveSpecifier(path, spec.text);
    if (target !== null && known.has(target)) imports.push({ target, line: spec.line, typeOnly: spec.typeOnly });
  }
  return imports;
}

/** The import graph of the given project files: each file's imports of the others. */
export function importGraph(root: string, files: readonly string[]): Map<string, Import[]> {
  const known = new Set(files);
  const graph = new Map<string, Import[]>();
  for (const file of files) {
    graph.set(file, importsOf(file, readFileSync(resolve(root, file), "utf8"), known));
  }
  return graph;
}

/** The folder part of a project path ("src/engine/t42/game.ts" -> "src/engine/t42/"). */
export function folderOf(path: string): string {
  const folder = posix.dirname(path);
  return folder === "." ? "" : `${folder}/`;
}
