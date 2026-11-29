// A bug in one room, hit from a message or from one of its timers, closes that room alone: its players are told and
// cut off, its saved record goes, the error is logged, and every other room plays on.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { RoomRecord } from "../../../src/host/room-record.ts";
import type { Client, Table } from "./harness.ts";
import { host, joiner, MemoryStore, playToEnd, table } from "./harness.ts";

/** A store that throws when it saves the room named in `breaks`, standing in for any bug inside a room. */
class BreakingStore extends MemoryStore {
  breaks: string | null = null;

  override save(record: RoomRecord): void {
    if (record.code === this.breaks) throw new Error("broken on purpose");
    super.save(record);
  }
}

function assertClosedAlone(t: Table, store: BreakingStore, broken: Client, other: Client): void {
  const code = store.breaks;
  assert.deepEqual(broken.received.at(-1), { t: "error", reason: "roomClosed", message: "this room has closed" });
  assert.ok(broken.closedByHost, "its connection is closed");
  assert.equal(t.rooms.size, 1, "only the other room is still open");
  assert.equal(code !== null && store.records.has(code), false, "its saved record is gone");
  assert.equal(t.logs.length, 1);
  assert.match(t.logs[0] ?? "", new RegExp(`^room ${code} closed after an error: Error: broken on purpose`));
  playToEnd(t, [other]);
  assert.equal(other.view.phase, "gameOver", "the other room plays its game to the end");
}

function twoRooms(): { t: Table; store: BreakingStore; ann: Client; bo: Client } {
  const store = new BreakingStore();
  const t = table(store);
  const ann = host(t);
  const bo = host(t, undefined, "Bo");
  ann.say({ t: "start" });
  bo.say({ t: "start" });
  return { t, store, ann, bo };
}

test("an error while a room handles a message closes that room alone", () => {
  const { t, store, ann, bo } = twoRooms();
  while (ann.view.legal.length === 0) assert.ok(t.clock.step());
  store.breaks = ann.room.code;
  assert.doesNotThrow(() => ann.takeTurn());
  assertClosedAlone(t, store, ann, bo);
});

test("an error in a room's timer closes that room alone", () => {
  const { t, store, ann, bo } = twoRooms();
  while (ann.view.legal.length > 0) assert.ok(ann.takeTurn());
  store.breaks = ann.room.code;
  const before = ann.received.length;
  while (ann.received.length === before) assert.doesNotThrow(() => assert.ok(t.clock.step()));
  assertClosedAlone(t, store, ann, bo);
});

test("a player coming in when the room errors is told it closed, with the players already there", () => {
  const { t, store } = twoRooms();
  const cy = host(t, undefined, "Cy");
  store.breaks = cy.room.code;
  const di = joiner(t, cy.room.code, "Di");
  for (const c of [cy, di]) {
    assert.deepEqual(c.received.at(-1), { t: "error", reason: "roomClosed", message: "this room has closed" });
    assert.ok(c.closedByHost, "its connection is closed");
  }
  assert.equal(t.rooms.size, 2, "the other two rooms are still open");
});
