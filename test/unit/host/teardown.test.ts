// A game ended part-way leaves nothing running (R-028), in every game. Bots are not processes or workers: a room's
// next bot move is one timer in that room, set only while someone is connected. So a room the last player leaves
// closes with no timer left, and a room kept for players who dropped makes no bot move and closes on its idle timer,
// counted from when they left, however often the server restarts in between.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { GameId } from "../../../src/engine/games.ts";
import { fromSaved } from "../../../src/host/saved.ts";
import type { Table } from "./harness.ts";
import { Client, MemoryStore, onDisk, PACING, playSome, restarted, table } from "./harness.ts";

const NAMES: Readonly<Record<GameId, string>> = { t42: "Texas 42", tn51: "Tennessee 51", moon: "Texas Moon" };

/** Steps of play that leave a hand of every game under way (a Texas Moon shoot can end the game at step 12). */
const MID_HAND = 6;

/** Ann's room of `game`, started with bots in the empty seats, and Bo with her if `withBo`, a few moves into a hand. */
function midHand(game: GameId, withBo: boolean): { t: Table; ann: Client; bo: Client | null; code: string } {
  const t = table();
  const ann = new Client(t.rooms);
  ann.say({ t: "create", game, name: "Ann", options: {} });
  const code = ann.room.code;
  const bo = withBo ? new Client(t.rooms) : null;
  bo?.say({ t: "join", code, name: "Bo" });
  ann.say({ t: "start" });
  playSome(t, bo === null ? [ann] : [ann, bo], MID_HAND);
  assert.equal(ann.room.phase, "playing");
  assert.notEqual(ann.view.phase, "handOver", "the hand is under way");
  return { t, ann, bo, code };
}

/** How many events the room's game has had, from the store: it says whether anyone moved while nobody watched. */
function eventsOf(t: Table, code: string): number {
  const match = t.store.records.get(code)?.match;
  if (match === undefined || match === null) throw new Error(`room ${code} has no game in the store`);
  return match.nextEvent;
}

function assertGone(t: Table, code: string): void {
  assert.equal(t.rooms.size, 0, "the room is closed");
  assert.equal(t.store.records.has(code), false, "and its saved record is gone");
  assert.equal(t.clock.pending, 0, "and no timer of it is left");
}

/** Moves the clock on by the idle time less one and checks nothing moved, then by one more and checks it closed. */
function assertIdleClose(t: Table, code: string): void {
  const events = eventsOf(t, code);
  t.clock.advance(PACING.idleMs - 1);
  assert.equal(t.rooms.size, 1, "the room is kept for the idle time");
  assert.equal(eventsOf(t, code), events, "no bot moved in a room with nobody connected");
  t.clock.advance(1);
  assertGone(t, code);
}

for (const game of Object.keys(NAMES) as GameId[]) {
  const name = NAMES[game];

  test(`${name}, single player: New Game mid-hand closes the old room at once and nothing of it runs on`, () => {
    const { t, ann, code } = midHand(game, false);
    ann.say({ t: "leave" });
    assertGone(t, code);
    const heard = ann.received.length;
    t.clock.advance(10 * PACING.idleMs);
    assert.equal(ann.received.length, heard, "nothing more came from the closed room");
  });

  test(`${name}: with the player connected but not moving, bots play up to the player's turn, then nothing is timed`, () => {
    const { t, ann } = midHand(game, false);
    for (let i = 0; i < 100 && t.clock.step(); i++);
    assert.equal(t.clock.pending, 0, "once it is the player's turn no bot timer is set");
    assert.equal(t.rooms.size, 1, "the game is kept to resume");
    assert.ok(ann.takeTurn(), "and the player has a move to make on coming back");
  });

  test(`${name}: with the only player's connection gone (tab closed), no bot moves and the room closes after the idle time`, () => {
    const { t, ann, code } = midHand(game, false);
    ann.drop();
    assertIdleClose(t, code);
  });

  test(`${name}, hosted room: the guest leaves from the menu, then the host does, and the room closes at once`, () => {
    const { t, ann, bo, code } = midHand(game, true);
    bo?.say({ t: "leave" });
    assert.deepEqual(ann.room.seats[1], { kind: "bot" }, "a bot plays the guest's seat while the host plays on");
    playSome(t, [ann], MID_HAND);
    ann.say({ t: "leave" });
    assertGone(t, code);
  });

  test(`${name}, hosted room: the guest leaves and the host's connection drops; bots stop and the room closes after the idle time`, () => {
    const { t, ann, bo, code } = midHand(game, true);
    bo?.say({ t: "leave" });
    ann.drop();
    assertIdleClose(t, code);
  });

  test(`${name}, hosted room: the guest drops and the host leaves; kept for the guest, bots wait, closed after the idle time`, () => {
    const { t, ann, bo, code } = midHand(game, true);
    bo?.drop();
    ann.say({ t: "leave" });
    assert.equal(t.rooms.size, 1, "the guest's seat is kept for them");
    assertIdleClose(t, code);
  });

  test(`${name}: a room nobody comes back to closes the idle time after they left, however often the server restarts`, () => {
    const first = midHand(game, true);
    first.bo?.drop();
    first.ann.drop();
    let t = first.t;
    for (let i = 0; i < 3; i++) {
      t.clock.advance(PACING.idleMs / 4);
      t = restarted(t);
      assert.equal(t.rooms.size, 1, "the room comes back while its idle time lasts");
    }
    t.clock.advance(PACING.idleMs / 4 - 1);
    assert.equal(t.rooms.size, 1);
    t.clock.advance(1);
    assertGone(t, first.code);
  });

  test(`${name}: a room whose idle time ran out while the server was down closes as soon as it loads`, () => {
    const { t, ann, code } = midHand(game, false);
    ann.drop();
    const back = restarted(t, PACING.idleMs);
    assert.ok(back.clock.step(), "its idle timer is due at once");
    assertGone(back, code);
  });
}

test("a room loaded after the clock was set back still closes within the idle time", () => {
  const { t, ann, code } = midHand("t42", false);
  ann.drop();
  const back = restarted(t, -PACING.idleMs);
  back.clock.advance(PACING.idleMs);
  assertGone(back, code);
});

test("a room file from before rooms kept when they emptied counts its idle time from when it is loaded", () => {
  const { t, ann, code } = midHand("t42", false);
  ann.drop();
  const { emptySince, ...older } = onDisk(t, code);
  assert.equal(typeof emptySince, "number", "a file now says since when nobody has been connected");
  const loaded = fromSaved(older);
  if (typeof loaded === "string") throw new Error(loaded);
  const store = new MemoryStore();
  store.save(loaded);
  assertIdleClose(table(store, t.clock.now() + 10 * PACING.idleMs), code);
});
