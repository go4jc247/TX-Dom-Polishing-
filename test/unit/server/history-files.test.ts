// The online games' history on the server (R-086): each finished game one file in the data folder's history/, named by
// its id and written over itself if kept again; the version read from the served page.

import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { historyFiles, servedVersion } from "../../../src/server/history-files.ts";
import type { HistoryEntry } from "../../../src/host/history.ts";

test("each finished game is one file named by its id, kept again over itself", () => {
  const dir = mkdtempSync(join(tmpdir(), "history-"));
  const logs: string[] = [];
  const keep = historyFiles(dir, (line) => void logs.push(line));
  const game = { id: "BCDFG-01", game: "t42" } as unknown as HistoryEntry;
  keep(game);
  keep(game);
  assert.deepEqual(readdirSync(join(dir, "history")), ["BCDFG-01.json"]);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "history", "BCDFG-01.json"), "utf8")), game);
  assert.deepEqual(logs, []);
});

test("a game that can't be written is logged, never thrown", () => {
  const dir = mkdtempSync(join(tmpdir(), "history-"));
  writeFileSync(join(dir, "history"), "a file where the folder should be");
  const logs: string[] = [];
  historyFiles(dir, (line) => void logs.push(line))({ id: "X" } as unknown as HistoryEntry);
  assert.equal(logs.length, 1);
});

test("the version is the served page's stamp, or unknown without one", () => {
  const dir = mkdtempSync(join(tmpdir(), "dist-"));
  assert.equal(servedVersion(dir), "unknown");
  writeFileSync(join(dir, "index.html"), '<meta name="tx42-version" content="9e5a48b6f3191128" />');
  assert.equal(servedVersion(dir), "9e5a48b6f3191128");
});
