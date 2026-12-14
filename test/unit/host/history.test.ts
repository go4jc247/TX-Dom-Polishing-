// The game history (R-086): a game becomes one entry, with who sat where (a player's name, hidden tag and device; a
// bot's profile), every move marked by who made it, the bots' moves with their reasons, every deal and the score;
// saved again as each round ends (John, 2026-12-14), never while a round is played.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { HistoryEntry } from "../../../src/host/history.ts";
import type { Why } from "../../../src/engine/ai/why.ts";
import { historyEntry, historyId, HistoryStore, readChecks } from "../../../src/host/history.ts";
import type { Deal, Move } from "../../../src/host/match.ts";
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

test("a finished game is kept with its players, bots, moves, reasons, deals and final score", () => {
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
  const entry = kept.at(-1);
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

test("a game is kept again as each round ends, as one game, unfinished until the last (John, R-095)", () => {
  const kept: HistoryEntry[] = [];
  const t = keepingTable(kept);
  const ann = new Client(t.rooms);
  ann.say({ t: "create", name: "Ann", options: undefined });
  ann.say({ t: "start" });
  playToEnd(t, [ann]);
  const last = kept.at(-1);
  if (last === undefined) return assert.fail("nothing kept");
  assert.ok(kept.length > 1 && last.finished, "a round before the last, which is the finished game");
  assert.ok(
    kept.slice(0, -1).every((e) => !e.finished && e.id === last.id),
    "each round before, as one game",
  );
  assert.equal(new Set(kept.map((e) => e.moves.length)).size, kept.length, "once a round, however often it is saved");
  for (const e of kept.slice(0, -1)) assert.equal(e.deals.length, e.moves.filter((m) => "deal" in m).length + 1);
});

test("no entry while the first round is played: its reasons would tell of the hands", () => {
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

test("a bidder's belief about a team-mate's double is checked against the deal, once a hand, in the team-mate's words (R-087)", () => {
  const why = (seat: number, double: string): Why => ({
    basic: "read",
    advanced: [{ basic: "belief", detail: { belief: { seat, double, chance: 0.8 } } }],
  });
  const hands = [["55"], [], ["66"], [], [], []] as unknown as Deal["hands"];
  const deals: Deal[] = [
    { handNo: 1, dealer: 0, hands },
    { handNo: 2, dealer: 1, hands: [[], [], [], [], [], []] as unknown as Deal["hands"] },
  ];
  const moves: Move[] = [
    { seat: 0, action: { type: "pass" }, by: "bot", why: why(2, "66") },
    { seat: 0, action: { type: "pass" }, by: "bot", why: why(2, "66") },
    { seat: 0, action: { type: "pass" }, by: "bot", why: why(4, "55") },
    { deal: [1, 2, 3, 4] },
    { seat: 1, action: { type: "pass" }, by: "bot", why: why(3, "44") },
  ];
  assert.deepEqual(readChecks(moves, deals), [
    {
      hand: 1,
      bidder: "P1",
      teamMate: "P3",
      double: "6-6",
      chance: 0.8,
      right: true,
      said: "P3: I had the 6-6: you were right",
    },
    {
      hand: 1,
      bidder: "P1",
      teamMate: "P5",
      double: "5-5",
      chance: 0.8,
      right: false,
      said: "P5: I didn't have the 5-5: you were wrong",
    },
    {
      hand: 2,
      bidder: "P2",
      teamMate: "P4",
      double: "4-4",
      chance: 0.8,
      right: false,
      said: "P4: I didn't have the 4-4: you were wrong",
    },
  ]);
});
