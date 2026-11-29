// What the page keeps in the browser's storage: the single-player room (in the server's save format) and the seat
// the client holds. Anything unreadable there counts as nothing, and storage that throws never stops the game.

import assert from "node:assert/strict";
import test from "node:test";
import { LocalStore } from "../../../src/client/net/local-store.ts";
import { storedSeat } from "../../../src/client/state/memory.ts";
import type { RoomRecord } from "../../../src/host/room-record.ts";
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
    stored({ seat: 4 }),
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
