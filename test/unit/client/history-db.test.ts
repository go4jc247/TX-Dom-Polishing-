// The game history kept on the device (R-086): the downloaded file holds every kept game, oldest first, stamped with
// the version; its name carries the day; and where IndexedDB can't be had nothing breaks and nothing is kept.

import assert from "node:assert/strict";
import test from "node:test";
import { HistoryDb, historyFile, historyFileName } from "../../../src/client/net/history-db.ts";
import type { HistoryEntry } from "../../../src/host/history.ts";
import { historyLabel } from "../../../src/client/screens/history-row.ts";

const entry = (id: string, endedAt: string): HistoryEntry => ({ id, endedAt }) as unknown as HistoryEntry;
const NOW = Date.UTC(2026, 11, 13, 21, 5);

test("the history file lists every kept game, oldest first, with the app's version and when it was made", () => {
  const file = JSON.parse(
    historyFile([entry("b", "2026-12-13T10:00:00.000Z"), entry("a", "2026-12-12T09:00:00.000Z")], "v9", NOW),
  ) as { app: string; version: string; exportedAt: string; games: { id: string }[] };
  assert.equal(file.app, "tx-dom");
  assert.equal(file.version, "v9");
  assert.equal(file.exportedAt, "2026-12-13T21:05:00.000Z");
  assert.deepEqual(
    file.games.map((g) => g.id),
    ["a", "b"],
  );
  assert.equal(historyFileName(NOW), "tx-dom-history-2026-12-13.json");
});

test("without IndexedDB nothing is kept and every answer is empty", async () => {
  const db = new HistoryDb(undefined);
  await db.keep(entry("a", "2026-12-12T09:00:00.000Z"));
  assert.equal(await db.count(), 0);
  assert.deepEqual(await db.all(), []);
  assert.equal(await db.tag(), null);
  await db.keepTag("AB12CD34EF");
});

test("Game Settings counts the kept games in words", () => {
  assert.equal(historyLabel(0), "Game history: 0 games saved");
  assert.equal(historyLabel(1), "Game history: 1 game saved");
  assert.equal(historyLabel(12), "Game history: 12 games saved");
});
