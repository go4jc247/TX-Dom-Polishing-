// Rooms kept in the store and brought back after a restart: the saved form round-trips through JSON, damaged files are
// refused whole, players resume a restored game and finish it, and rooms nobody returns to close and leave the store.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SeatView } from "../../../src/engine/games.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import type { SavedRoom } from "../../../src/host/saved.ts";
import { fromSaved, toSaved } from "../../../src/host/saved.ts";
import type { Table } from "./harness.ts";
import { Client, host, joiner, MemoryStore, onDisk, PACING, playSome, playToEnd, restarted, table } from "./harness.ts";

type Json = Record<string, unknown>;

function resumer(t: Table, code: string, from: Client): Client {
  const client = new Client(t.rooms);
  client.say({ t: "resume", code, token: from.token, after: from.lastEvent });
  return client;
}

function midGame(): { t: Table; ann: Client; code: string } {
  const t = table();
  const ann = host(t);
  ann.say({ t: "start" });
  playSome(t, [ann], 40);
  assert.equal(ann.room.phase, "playing");
  return { t, ann, code: ann.room.code };
}

/** Ann and Bo a few moves into a game, and a host restarted from the room file as it is then. */
function twoThenRestart(): { t: Table; t2: Table; ann: Client; bo: Client; code: string } {
  const t = table();
  const ann = host(t);
  const bo = joiner(t, ann.room.code, "Bo");
  ann.say({ t: "start" });
  playSome(t, [ann, bo], 10);
  return { t, t2: restarted(t), ann, bo, code: ann.room.code };
}

test("a room's saved form reads back as the same room, game and all", () => {
  const { t, code } = midGame();
  const json = onDisk(t, code);
  const loaded = fromSaved(json);
  if (typeof loaded === "string") throw new Error(loaded);
  assert.deepEqual(loaded, t.store.records.get(code), "replaying the moves rebuilds the same record");
  assert.deepEqual(JSON.parse(JSON.stringify(toSaved(loaded))), json);
});

test("a lobby room with no game saves and loads too", () => {
  const t = table();
  const ann = host(t);
  joiner(t, ann.room.code, "Bo");
  const loaded = fromSaved(onDisk(t, ann.room.code));
  assert.deepEqual(loaded, t.store.records.get(ann.room.code));
});

test("a room file written in format 1 by the code before rooms named their game loads as that Texas 42 room", () => {
  const file = JSON.parse(readFileSync(new URL("format-1-room.json", import.meta.url), "utf8")) as Json;
  assert.equal(file.format, 1);
  const loaded = fromSaved(file);
  if (typeof loaded === "string") throw new Error(loaded);
  assert.equal(loaded.game, "t42");
  assert.deepEqual(
    loaded.players.map((p) => p?.name ?? null),
    ["Ann", null, "Bo", null],
  );
  assert.equal(loaded.match?.moves.length, 60, "every saved move replays");
  assert.equal(loaded.match?.game.game, "t42");
  // The file carries the "Nello is 1 mark until a 42 bid" setting R-046 removed: it loads, and the setting is dropped.
  const { nelloRestrictFirst, ...options } = file.options as Json;
  assert.equal(nelloRestrictFirst, true);
  assert.deepEqual(
    toSaved(loaded),
    {
      ...file,
      options: { ...options, botSignal: true },
      format: 2,
      game: "t42",
      emptySince: null,
      series: null,
      offer: null,
    },
    "saved again, only the format and game change, and it says nobody was away and no best-of match is on (the old file doesn't say); the bot setting it predates takes its default (R-087)",
  );
});

test("a room saved in format 1, before rooms named their game, loads as Texas 42 and replays", () => {
  const { t, code } = midGame();
  const { game, ...rest } = onDisk(t, code);
  assert.equal(game, "t42");
  const loaded = fromSaved({ ...rest, format: 1 });
  if (typeof loaded === "string") throw new Error(loaded);
  assert.equal(loaded.game, "t42");
  assert.deepEqual(loaded, t.store.records.get(code), "the same room, game and all");
  assert.equal(toSaved(loaded).format, 2, "it is saved again in the current format");
});

test("a damaged or out-of-date saved room is refused with a reason", () => {
  const { t, code } = midGame();
  const good = onDisk(t, code) as Json & { match: Json & { moves: Json[] } };
  const players = good.players as unknown[];
  const firstMove = good.match.moves[0];
  if (firstMove === undefined) throw new Error("no moves were made");
  const damaged: Json[] = [
    { ...good, format: 3 },
    { ...good, game: "tn51" },
    { ...good, game: undefined },
    { ...good, code: "AAAAA" },
    { ...good, options: { ...(good.options as Json), marksToWin: "seven" } },
    { ...good, players: players.slice(0, 3) },
    { ...good, players: [{ name: "Ann", token: "nope", covered: false }, ...players.slice(1)] },
    { ...good, players: [{ name: "", token: "0".repeat(32), covered: false }, ...players.slice(1)] },
    { ...good, leader: 2 },
    { ...good, leader: 4 },
    { ...good, ready: [4] },
    { ...good, ready: [6] },
    { ...good, emptySince: "an hour ago" },
    { ...good, emptySince: -1 },
    { ...good, match: { ...good.match, seed: [1, 2] } },
    { ...good, match: { ...good.match, firstEvent: -1 } },
    { ...good, match: { ...good.match, moves: [{ ...firstMove, action: { type: "bid", amount: 999 } }] } },
    { ...good, match: { ...good.match, moves: [{ deal: good.match.seed }] } },
    { ...good, match: { ...good.match, moves: [{ seat: 9, action: {} }] } },
  ];
  for (const [i, raw] of damaged.entries()) {
    assert.equal(typeof fromSaved(raw), "string", `damaged room ${i} was loaded`);
  }
  assert.equal(typeof fromSaved(null), "string");
  assert.equal(typeof fromSaved([good]), "string");
});

test("after a restart the player resumes the game, gets what they missed, and finishes it", () => {
  const { t, ann, code } = midGame();
  const t2 = restarted(t);
  assert.equal(t2.rooms.size, 1);
  const back = resumer(t2, code, ann);
  assert.equal(back.seat, ann.seat);
  assert.deepEqual(back.view, ann.view, "the restored game is where it was");
  playToEnd(t2, [back]);
  assert.equal(back.view.phase, "gameOver");
  const events = [...ann.events, ...back.events];
  events.forEach((e, i) => assert.equal(e.n, i, "event numbers carry on across the restart with no gap"));
});

test("a restored game waits for its players: a bot covers one who never comes back", () => {
  const { t2, ann, bo, code } = twoThenRestart();
  const back = resumer(t2, code, ann);
  t2.clock.advance(PACING.graceMs);
  const seat = back.room.seats[bo.seat];
  assert.ok(seat?.kind === "human" && seat.covered, "Bo didn't come back in time, so a bot covers the seat");
  playToEnd(t2, [back]);
  assert.equal(back.room.phase, "over");
});

test("a restored lobby nobody comes back to closes once the grace period ends, and leaves the store", () => {
  const t = table();
  const ann = host(t);
  joiner(t, ann.room.code, "Bo");
  const t2 = restarted(t);
  assert.equal(t2.store.records.size, 1);
  t2.clock.advance(PACING.graceMs);
  assert.equal(t2.rooms.size, 0);
  assert.equal(t2.store.records.size, 0);
});

test("a game nobody is connected to closes after the idle time, and leaves the store", () => {
  const { t, ann } = midGame();
  ann.drop();
  t.clock.advance(PACING.idleMs - 1);
  assert.equal(t.rooms.size, 1, "the room waits out the idle time");
  t.clock.advance(1);
  assert.equal(t.rooms.size, 0);
  assert.equal(t.store.records.size, 0);
  assert.equal(t.clock.pending, 0, "a closed room leaves no timers");
});

test("a player coming back before the idle time keeps the room open", () => {
  const { t, ann, code } = midGame();
  ann.drop();
  t.clock.advance(PACING.idleMs - 1);
  const back = resumer(t, code, ann);
  t.clock.advance(PACING.idleMs);
  assert.equal(t.rooms.size, 1);
  playToEnd(t, [back]);
});

test("the store always holds the room's latest record, and forgets the room when the last player leaves", () => {
  const t = table();
  const ann = host(t);
  const code = ann.room.code;
  assert.equal(t.store.records.get(code)?.players[0]?.name, "Ann");
  const bo = joiner(t, code, "Bo");
  assert.equal(t.store.records.get(code)?.players[bo.seat]?.name, "Bo");
  ann.say({ t: "leave" });
  bo.say({ t: "leave" });
  assert.equal(t.store.records.size, 0);
});

test("a saved room with nobody in it is dropped from the store, not opened", () => {
  const t = table();
  const ann = host(t);
  const saved = onDisk(t, ann.room.code) as unknown as SavedRoom;
  const empty = fromSaved({ ...saved, leader: null, players: [null, null, null, null] });
  if (typeof empty === "string") throw new Error(empty);
  const store = new MemoryStore();
  store.save(empty);
  const t2 = table(store);
  assert.equal(t2.rooms.size, 0);
  assert.equal(store.records.size, 0);
});

test("after a crash left the file behind, a player holding events it never had is sent the game afresh", () => {
  const { t, t2, ann, bo, code } = twoThenRestart();
  playSome(t, [ann, bo], 30);
  const annBack = resumer(t2, code, ann);
  const annFirst = annBack.all("update")[0];
  if (annFirst === undefined) throw new Error("Ann got no update");
  assert.ok(annFirst.n <= ann.lastEvent, "Ann's numbers past the file can't be carried on, so she is reset");
  for (let i = 0; i < 5_000 && annBack.lastEvent <= bo.lastEvent; i++) playSome(t2, [annBack], 1);
  assert.ok(annBack.lastEvent > bo.lastEvent, "the restored game has passed what Bo saw");
  const boBack = resumer(t2, code, bo);
  const boFirst = boBack.all("update")[0];
  if (boFirst === undefined) throw new Error("Bo got no update");
  assert.ok(boFirst.n <= bo.lastEvent, "Bo's events may differ from the restored game's, so he is reset too");
});

test("after a restart a reloaded page, holding no events, is sent the view alone, numbered from the next event", () => {
  const { t2, ann, code } = twoThenRestart();
  const back = new Client(t2.rooms);
  back.say({ t: "resume", code, token: ann.token, after: null });
  const first = back.all("update")[0];
  if (first === undefined) throw new Error("Ann got no update");
  assert.deepEqual(first.events, []);
  assert.equal(first.n, ann.lastEvent + 1, "the restored file holds every event Ann saw");
  assert.deepEqual(back.view, ann.view);
  playToEnd(t2, [back]);
  assert.equal(back.view.phase, "gameOver");
});

/** A game other than Texas 42 in a room: its seats and hand, the options it is made with, and how its game is won. */
interface OtherGame {
  readonly game: "tn51" | "moon";
  readonly name: string;
  readonly seats: number;
  readonly hand: number;
  readonly options: Json;
  readonly won: (view: SeatView) => boolean;
}

const OTHER_GAMES: readonly OtherGame[] = [
  {
    game: "tn51",
    name: "Tennessee 51",
    seats: 6,
    hand: 6,
    options: { marksToWin: 3 },
    won: (view) => view.game === "tn51" && Math.max(...view.marks) >= 3,
  },
  {
    // Texas Moon's bots (src/engine/ai/moon/) play its empty seats.
    game: "moon",
    name: "Texas Moon",
    seats: 3,
    hand: 7,
    options: { doublesFollowMe: "off" },
    won: (view) => view.game === "moon" && Math.max(...view.scores) >= 21,
  },
];

/** A room of `other`'s game Ann created and started, the bots in the other seats. */
function roomOf(other: OtherGame): { t: Table; ann: Client } {
  const t = table();
  const ann = new Client(t.rooms);
  ann.say({ t: "create", game: other.game, name: "Ann", options: other.options });
  ann.say({ t: "start" });
  return { t, ann };
}

for (const other of OTHER_GAMES) {
  test(`a ${other.name} room seats ${other.seats}, bots play the empty seats, and the game plays to its end`, () => {
    const { t, ann } = roomOf(other);
    assert.equal(ann.room.game, other.game);
    assert.equal(ann.room.seats.length, other.seats);
    assert.equal(ann.view.hand.length, other.hand);
    playToEnd(t, [ann]);
    assert.equal(ann.view.game, other.game);
    assert.ok(other.won(ann.view), "the game was won");
  });

  test(`a ${other.name} room saves in format 2 with its game, and resumes after a restart to the end`, () => {
    resumesAfterRestart(other);
  });
}

function resumesAfterRestart(other: OtherGame): void {
  const { t, ann } = roomOf(other);
  playSome(t, [ann], 60);
  const code = ann.room.code;
  const json = onDisk(t, code);
  assert.equal(json.format, 2);
  assert.equal(json.game, other.game);
  assert.equal((json.players as unknown[]).length, other.seats);
  assert.deepEqual(json.options, { ...DEFAULT_OPTIONS, ...other.options });
  const loaded = fromSaved(json);
  assert.deepEqual(loaded, t.store.records.get(code), "replaying the moves rebuilds the same room");
  const t2 = restarted(t);
  const back = resumer(t2, code, ann);
  playToEnd(t2, [back]);
  assert.equal(back.room.phase, "over");
}

test("who a player is and the bots' reasons are saved and read back with the room (R-086)", () => {
  const t = table();
  const ann = new Client(t.rooms);
  ann.say({ t: "create", name: "Ann", options: DEFAULT_OPTIONS, who: { tag: "AB12CD34EF", device: "iPhone" } });
  ann.say({ t: "start" });
  playSome(t, [ann], 30);
  const code = ann.room.code;
  const json = onDisk(t, code);
  const loaded = fromSaved(json);
  if (typeof loaded === "string") throw new Error(loaded);
  assert.deepEqual(loaded.players[0]?.who, { tag: "AB12CD34EF", device: "iPhone" });
  const botMoves = loaded.match?.moves.filter((m) => "seat" in m && m.by === "bot") ?? [];
  assert.ok(botMoves.length > 0 && botMoves.every((m) => "why" in m && m.why !== undefined));
  assert.deepEqual(loaded, t.store.records.get(code));
});
