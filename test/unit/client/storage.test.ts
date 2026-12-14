// What the page keeps in the browser's storage: the single-player room (in the server's save format) and the seat
// the client holds. Anything unreadable there counts as nothing, and storage that throws never stops the game.

import assert from "node:assert/strict";
import test from "node:test";
import { gameLog, LocalStore } from "../../../src/client/net/local-store.ts";
import { storedSeat } from "../../../src/client/state/memory.ts";
import type { RoomRecord } from "../../../src/host/room-record.ts";
import type { Match } from "../../../src/host/match.ts";
import { dealNext, playMove, startMatch, viewOf } from "../../../src/host/match.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import { host, table } from "../host/harness.ts";
import { MapStorage } from "./fakes.ts";

const KEY = "room";
/** A token of the right shape: 32 lowercase hex digits. */
const TOKEN = "ab".repeat(16);

/** A real room record, as the host saves it, for a room with code `code`. */
function record(code: string): RoomRecord {
  const t = table();
  t.random.codes.push(code);
  host(t).say({ t: "start" });
  const rec = t.store.records.get(code);
  if (rec === undefined) throw new Error("the host saved no room");
  return rec;
}

test("the stored room loads back as it was saved", () => {
  const storage = new MapStorage();
  const store = new LocalStore(storage, KEY);
  const rec = record("BCDFG");
  store.save(rec);
  const loaded = store.load();
  assert.equal(loaded.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(loaded[0])), JSON.parse(JSON.stringify(rec)));
});

test("the game log (R-067) has the game, rules, names and match that replay it, and no seat tokens", () => {
  const storage = new MapStorage();
  const rec = record("BCDFG");
  assert.notEqual(rec.match, null, "the host started a game");
  new LocalStore(storage, KEY).save(rec);
  const stored = storage.map.get(KEY) ?? null;
  const text = gameLog(stored, "v1");
  if (text === null) throw new Error("no game log for a started game");
  assert.equal(text.includes(TOKEN), false, "no token");
  for (const player of rec.players) if (player !== null) assert.equal(text.includes(player.token), false, "no token");
  const log = JSON.parse(text) as Record<string, unknown>;
  const saved = JSON.parse(stored ?? "") as Record<string, unknown>;
  assert.equal(log.version, "v1");
  for (const key of ["format", "code", "game", "options", "match"]) assert.deepEqual(log[key], saved[key], key);
  assert.deepEqual(
    log.players,
    rec.players.map((player) => player?.name ?? null),
  );
  assert.equal(log.deals, undefined, "no deals while the game is played: they would show the other hands");
});

/** A Texas 42 game played to its end: every seat bids the least it may, or plays its first legal tile. */
function finished(): { match: Match; dealt: number } {
  let match = startMatch({ game: "t42", options: DEFAULT_OPTIONS, seed: [1, 2, 3, 4], firstEvent: 0 }).match;
  let dealt = 1;
  while (match.game.phase !== "gameOver") {
    if (match.game.phase === "handOver") {
      match = dealNext(match, [dealt, 7, 7, 7]).match;
      dealt += 1;
      continue;
    }
    const seat = match.game.turn;
    const legal = viewOf(match, seat).legal;
    const step = playMove(match, seat, legal.find((a) => a.type === "bid") ?? legal[0]);
    if ("ok" in step) throw new Error(step.message);
    match = step.match;
  }
  return { match, dealt };
}

test("once the game is over, its log lists every hand's deal, plain to read (John)", () => {
  const storage = new MapStorage();
  const { match, dealt } = finished();
  new LocalStore(storage, KEY).save({ ...record("BCDFG"), match });
  const text = gameLog(storage.map.get(KEY) ?? null, "v1");
  if (text === null) throw new Error("no game log for a finished game");
  const log = JSON.parse(text) as { deals?: { handNo: number; hands: string[][] }[] };
  assert.equal(log.deals?.length, dealt);
  const first = startMatch({ game: "t42", options: DEFAULT_OPTIONS, seed: [1, 2, 3, 4], firstEvent: 0 }).match;
  assert.deepEqual(log.deals[0]?.hands, first.game.hands);
  assert.deepEqual(
    log.deals.map((d) => d.handNo),
    log.deals.map((_, i) => i + 1),
  );
});

test("while a game goes on, its log shows each finished round's deal and the bots' reasons, never the round played", () => {
  const why = { basic: "a reason", advanced: [] };
  let match = startMatch({ game: "t42", options: DEFAULT_OPTIONS, seed: [1, 2, 3, 4], firstEvent: 0 }).match;
  const step = (): void => {
    const seat = match.game.turn;
    const legal = viewOf(match, seat).legal;
    const next = playMove(match, seat, legal.find((a) => a.type === "bid") ?? legal[0], { by: "bot", why });
    if ("ok" in next) throw new Error(next.message);
    match = next.match;
  };
  while (match.game.phase !== "handOver") step();
  match = dealNext(match, [9, 7, 7, 7]).match;
  step();
  step();
  const storage = new MapStorage();
  new LocalStore(storage, KEY).save({ ...record("BCDFG"), match });
  const text = gameLog(storage.map.get(KEY) ?? null, "v1");
  if (text === null) throw new Error("no game log for a game going on");
  const log = JSON.parse(text) as { deals?: unknown[]; match: { moves: { deal?: unknown; why?: unknown }[] } };
  assert.equal(log.deals?.length, 1, "the finished round's deal only");
  const moves = log.match.moves;
  const dealAt = moves.findIndex((m) => m.deal !== undefined);
  assert.ok(
    moves.slice(0, dealAt).every((m) => m.why !== undefined),
    "the finished round's reasons",
  );
  assert.ok(
    moves.slice(dealAt + 1).every((m) => m.why === undefined),
    "none from the round being played",
  );
});

test("there is no game log with nothing stored, a room that doesn't load, or no game started", () => {
  const storage = new MapStorage();
  const rec = record("BCDFG");
  new LocalStore(storage, KEY).save({ ...rec, match: null });
  assert.equal(gameLog(storage.map.get(KEY) ?? null, "v1"), null, "no game started");
  assert.equal(gameLog(null, "v1"), null, "nothing stored");
  assert.equal(gameLog("{", "v1"), null, "not JSON");
  assert.equal(gameLog("{}", "v1"), null, "not a room");
});

test("nothing stored loads as no room", () => {
  assert.deepEqual(new LocalStore(new MapStorage(), KEY).load(), []);
});

test("a stored room that doesn't load is removed; text that isn't JSON loads as no room", () => {
  const storage = new MapStorage();
  storage.map.set(KEY, JSON.stringify({ format: 999 }));
  assert.deepEqual(new LocalStore(storage, KEY).load(), []);
  assert.equal(storage.map.has(KEY), false);
  storage.map.set(KEY, "{not json");
  assert.deepEqual(new LocalStore(storage, KEY).load(), []);
});

test("a room that closes is removed only if it is the one stored", () => {
  const storage = new MapStorage();
  const store = new LocalStore(storage, KEY);
  store.save(record("BCDFG"));
  store.remove("HJKLM");
  assert.ok(storage.map.has(KEY), "another room's closing leaves it");
  store.remove("BCDFG");
  assert.equal(storage.map.has(KEY), false);
  store.remove("BCDFG");
});

test("storage that throws is ignored: saves are lost and loads find nothing", () => {
  const storage = new MapStorage();
  const store = new LocalStore(storage, KEY);
  storage.broken = true;
  store.save(record("BCDFG"));
  store.remove("BCDFG");
  assert.deepEqual(store.load(), []);
  const seat = storedSeat(storage, "seat");
  seat.save({ code: "BCDFG", token: "t", seat: 1 });
  seat.save(null);
  assert.equal(seat.load(), null);
});

test("the seat is kept under its key and forgotten when cleared", () => {
  const storage = new MapStorage();
  const seat = storedSeat(storage, "seat");
  assert.equal(seat.load(), null);
  seat.save({ code: "BCDFG", token: TOKEN, seat: 2 });
  assert.deepEqual(storedSeat(storage, "seat").load(), { code: "BCDFG", token: TOKEN, seat: 2 });
  assert.equal(storedSeat(storage, "other").load(), null, "each key holds its own seat");
  seat.save(null);
  assert.equal(storage.map.has("seat"), false);
});

test("a stored seat that isn't one loads as no seat", () => {
  const storage = new MapStorage();
  const seat = storedSeat(storage, "seat");
  const stored = (fields: object): string => JSON.stringify({ code: "BCDFG", token: TOKEN, seat: 1, ...fields });
  const bad = [
    "{oops",
    "null",
    "7",
    stored({ seat: undefined }),
    stored({ seat: 6 }),
    stored({ code: "bcdfg" }),
    stored({ code: "ABCDEF" }),
    stored({ token: "t" }),
    stored({ token: TOKEN.toUpperCase() }),
  ];
  for (const text of bad) {
    storage.map.set("seat", text);
    assert.equal(seat.load(), null, text);
  }
  storage.map.set("seat", stored({}));
  assert.deepEqual(seat.load(), { code: "BCDFG", token: TOKEN, seat: 1 }, "a well-formed seat loads");
});

test("while the game is played its log has no bot reasons, which would tell of the bots' hands (R-086)", () => {
  const t = table();
  t.random.codes.push("BCDFG");
  const ann = host(t);
  ann.say({ t: "start" });
  const moved = (): boolean => t.store.records.get("BCDFG")?.match?.moves.some((m) => "why" in m) ?? false;
  for (let i = 0; i < 40 && !moved(); i++) if (!ann.takeTurn()) t.clock.step();
  const rec = t.store.records.get("BCDFG");
  if (rec === undefined) throw new Error("the host saved no room");
  assert.ok(
    rec.match?.moves.some((m) => "why" in m),
    "the bots have moved, with their reasons",
  );
  const storage = new MapStorage();
  new LocalStore(storage, KEY).save(rec);
  assert.ok((storage.map.get(KEY) ?? "").includes('"why"'), "the stored room keeps them");
  const text = gameLog(storage.map.get(KEY) ?? null, "v1");
  assert.ok(text !== null && !text.includes('"why"'), "the log leaves them out");
});
