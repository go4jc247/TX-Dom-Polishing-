// The game history (R-086): a finished game becomes one entry, once, with who sat where (a player's name, hidden tag
// and device; a bot's profile), every move marked by who made it, the bots' moves with their reasons, every deal and
// the final score; nothing before the game is over.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { HistoryEntry } from "../../../src/host/history.ts";
import { historyEntry, historyId, HistoryStore } from "../../../src/host/history.ts";
import { Rooms } from "../../../src/host/rooms.ts";
import { inlineThinker } from "../../../src/host/sources.ts";
import type { Table } from "./harness.ts";
import { Client, CountingRandomness, FakeClock, MemoryStore, PACING, playToEnd } from "./harness.ts";

const PLACE = { version: "abc123", where: "online" as const, now: () => Date.UTC(2026, 11, 13, 20, 0) };

/** A host whose store keeps each finished game in `kept`. */
function keepingTable(kept: HistoryEntry[]): Table {
  const clock = new FakeClock();
  const random = new CountingRandomness();
  const store = new MemoryStore();
  const history = new HistoryStore(store, PLACE, (entry) => void kept.push(entry));
  const rooms = new Rooms({
    timers: clock,
    random,
    pacing: PACING,
    store: history,
    log: () => {},
    thinker: inlineThinker,
  });
  return { clock, random, store, rooms, logs: [] };
}

test("a finished game is kept once, with its players, bots, moves, reasons, deals and final score", () => {
  const kept: HistoryEntry[] = [];
  const t = keepingTable(kept);
  const ann = new Client(t.rooms);
  ann.say({
    t: "create",
    name: "Ann",
    options: undefined,
    who: { tag: "AB12CD34EF", device: "iPhone · screen 393x852" },
  });
  ann.say({ t: "start" });
  playToEnd(t, [ann]);
  assert.equal(kept.length, 1, "kept once, however often the room is saved after");
  const [entry] = kept;
  if (entry === undefined) return;
  assert.equal(entry.version, "abc123");
  assert.equal(entry.where, "online");
  assert.equal(entry.endedAt, "2026-12-13T20:00:00.000Z");
  assert.deepEqual(entry.seats[0], {
    seat: 0,
    label: "P1",
    kind: "human",
    name: "Ann",
    tag: "AB12CD34EF",
    device: "iPhone · screen 393x852",
  });
  for (const seat of entry.seats.slice(1)) {
    assert.equal(seat.kind, "bot");
    if (seat.kind === "bot") assert.match(seat.bot, /Texas 42 bot/);
  }
  const plays = entry.moves.flatMap((m) => ("seat" in m ? [m] : []));
  const bots = plays.filter((m) => m.seat !== 0);
  assert.ok(bots.length > 0 && bots.every((m) => m.by === "bot"), "every bot move is marked");
  const silent = bots.filter((m) => (m.why?.basic ?? "") === "").map((m) => JSON.stringify(m.action));
  assert.deepEqual(silent, [], "and has a reason in words");
  assert.ok(
    bots.some((m) => (m.why?.advanced.length ?? 0) > 0),
    "with the steps behind it",
  );
  assert.ok(
    plays.filter((m) => m.seat === 0).every((m) => m.by === undefined),
    "a player's own move isn't marked",
  );
  assert.ok(entry.deals.length >= 1 && entry.deals.length === entry.moves.filter((m) => "deal" in m).length + 1);
  assert.ok("marks" in entry.final && entry.final.winner !== null);
  assert.equal(entry.id, historyId(entry.code, entry.seed));
});

test("no entry for a game not yet over", () => {
  const kept: HistoryEntry[] = [];
  const t = keepingTable(kept);
  const ann = new Client(t.rooms);
  ann.say({ t: "create", name: "Ann", options: undefined });
  ann.say({ t: "start" });
  assert.equal(kept.length, 0);
  const rec = t.store.records.get(ann.room.code);
  assert.ok(rec !== undefined && historyEntry(rec, PLACE) === null);
});

test("a game's id is its room's code and its first seed in hex", () => {
  assert.equal(historyId("BCDFG", [1, 255, 0, 4096]), "BCDFG-00000001000000ff0000000000001000");
});
