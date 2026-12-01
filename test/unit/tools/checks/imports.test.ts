import assert from "node:assert/strict";
import { test } from "node:test";
import { folderOf, importsOf, resolveSpecifier, specifiersIn } from "../../../../tools/checks/imports.ts";

test("static, re-exported and dynamic imports are found, with their lines and whether they are type-only", () => {
  const text = [
    'import { a } from "./a.ts";',
    'import type { B } from "../b.ts";',
    'export { c } from "./c.ts";',
    'export type { D } from "./d.ts";',
    'const e = await import("./e.ts");',
    'import fs from "node:fs";',
  ].join("\n");
  assert.deepEqual(specifiersIn("x.ts", text), [
    { text: "./a.ts", typeOnly: false, line: 1 },
    { text: "../b.ts", typeOnly: true, line: 2 },
    { text: "./c.ts", typeOnly: false, line: 3 },
    { text: "./d.ts", typeOnly: true, line: 4 },
    { text: "./e.ts", typeOnly: false, line: 5 },
    { text: "node:fs", typeOnly: false, line: 6 },
  ]);
});

test("an import written in a comment or a string is not an import", () => {
  const text = '// import { a } from "./a.ts";\nconst s = \'import { b } from "./b.ts"\';\n';
  assert.deepEqual(specifiersIn("x.ts", text), []);
});

test("relative specifiers resolve to project paths; packages resolve to nothing", () => {
  assert.equal(resolveSpecifier("src/client/ui/table.ts", "../../engine/games.ts"), "src/engine/games.ts");
  assert.equal(resolveSpecifier("src/engine/t42/game.ts", "./play.ts"), "src/engine/t42/play.ts");
  assert.equal(resolveSpecifier("src/server/app.ts", "ws"), null);
  assert.equal(resolveSpecifier("src/server/app.ts", "node:fs"), null);
});

test("only imports of known project files are kept", () => {
  const known = new Set(["src/engine/tiles.ts"]);
  const text = 'import { a } from "./tiles.ts";\nimport { b } from "./missing.ts";\nimport ws from "ws";\n';
  assert.deepEqual(importsOf("src/engine/seats.ts", text, known), [
    { target: "src/engine/tiles.ts", line: 1, typeOnly: false },
  ]);
});

test("a path's folder ends with a slash; a top-level file has none", () => {
  assert.equal(folderOf("src/engine/t42/game.ts"), "src/engine/t42/");
  assert.equal(folderOf("package.json"), "");
});
