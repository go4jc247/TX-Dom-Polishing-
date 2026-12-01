import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { codeFiles, ruleProblems, testFileRule } from "../../../tools/check-rules.ts";

const ROOT = mkdtempSync(join(tmpdir(), "tx-dom-rules-"));
after(() => rmSync(ROOT, { recursive: true, force: true }));

function write(path: string, text: string): void {
  mkdirSync(dirname(join(ROOT, path)), { recursive: true });
  writeFileSync(join(ROOT, path), text);
}

write(
  "ARCHITECTURE.md",
  [
    "## Modules",
    "",
    "| Module | Its one job | May depend on |",
    "|---|---|---|",
    "| `src/engine/` | Rules. | nothing |",
    "| `src/host/` | Rooms. | `src/engine/` |",
    "| `test/` | Tests. | everything |",
    "",
  ].join("\n"),
);
write("src/engine/tiles.ts", 'import { room } from "../host/room.ts";\nexport const tiles = room;\n');
write("src/host/room.ts", 'import "../engine/tiles.ts";\nexport const room = 1;\n');
write("src/host/style.css", `/* ${["prettier", "ignore"].join("-")} */\n`);
write("test/unit/host/room.test.ts", 'import { room } from "../../../src/host/room.ts";\nvoid room;\n');
write("node_modules/pkg/index.ts", "export {};\n");

test("the code files of a folder are found, without what git ignores", () => {
  assert.deepEqual(codeFiles(ROOT, "src"), ["src/engine/tiles.ts", "src/host/room.ts", "src/host/style.css"]);
  assert.deepEqual(codeFiles(ROOT, "missing"), []);
});

test("the project rules report boundary breaches, cycles and suppressions", () => {
  const messages = ruleProblems(ROOT).map((problem) => `${problem.file}: ${problem.message}`);
  assert.equal(messages.length, 3, messages.join("\n"));
  assert.match(messages[0] ?? "", /^src\/engine\/tiles\.ts: src\/engine\/tiles\.ts imports src\/host\/room\.ts/);
  assert.match(messages[1] ?? "", /^src\/engine\/tiles\.ts: These files import each other in a circle/);
  assert.match(messages[2] ?? "", /^src\/host\/style\.css: .* switches a check off/);
});

test("the test-file rule reports the modules no test imports", () => {
  assert.deepEqual(
    testFileRule(ROOT).map((problem) => problem.file),
    ["src/engine/tiles.ts"],
  );
});
