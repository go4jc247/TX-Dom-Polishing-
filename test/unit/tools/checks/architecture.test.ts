import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { moduleRows } from "../../../../tools/checks/architecture.ts";

const MAP = [
  "# Map",
  "",
  "## Modules",
  "",
  "| Module | Its one job | May depend on |",
  "|---|---|---|",
  "| `src/engine/` | The rules. | nothing |",
  "| `src/engine/t42/` | Texas 42, with `rulesets.ts` | `src/engine/`, `src/engine/tn51/` (its ruleset, in `rulesets.ts` only) |",
  "| `src/client/ui/` | Draws, `<a|b>` usage | `src/engine/` (types; `src/engine/ai/bot.ts` for the hint), the `Later` type |",
  "| `src/client/screens/` | The page's elements, wrapped",
  " over two lines. | `src/client/ui/` |",
  "| `test/` | Tests. | everything |",
  "",
  "## Rules for this project",
  "| `src/not/a/row/` | after the table | `src/x/` |",
].join("\n");

test("each row gives its module's path, the backticked project paths it may import, and its line", () => {
  assert.deepEqual(moduleRows(MAP), [
    { path: "src/engine/", allowed: [], unlimited: false, line: 7 },
    { path: "src/engine/t42/", allowed: ["src/engine/", "src/engine/tn51/"], unlimited: false, line: 8 },
    { path: "src/client/ui/", allowed: ["src/engine/", "src/engine/ai/bot.ts"], unlimited: false, line: 9 },
    { path: "src/client/screens/", allowed: ["src/client/ui/"], unlimited: false, line: 10 },
    { path: "test/", allowed: [], unlimited: true, line: 12 },
  ]);
});

test("a map without the module table has no rows", () => {
  assert.deepEqual(moduleRows("# Map\n\nNo table here.\n"), []);
});

test("the project's own ARCHITECTURE.md gives a row for every module folder", () => {
  const text = readFileSync(new URL("../../../../ARCHITECTURE.md", import.meta.url), "utf8");
  const paths = moduleRows(text).map((row) => row.path);
  for (const folder of [
    "src/engine/",
    "src/engine/t42/",
    "src/host/",
    "src/client/",
    "src/client/screens/",
    "tools/",
  ]) {
    assert.ok(paths.includes(folder), folder);
  }
});
