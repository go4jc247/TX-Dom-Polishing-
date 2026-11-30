// Single player: the client controller over the in-page transport and a real room host, as the page runs it. A game
// plays to its end; a seat taken on another connection is closed by the host, and the transport opens a new one; a
// reloaded page, with the room and the seat kept in storage, carries on the same game.

import assert from "node:assert/strict";
import test from "node:test";
import { chooseAction } from "../../../src/engine/ai/bot.ts";
import type { GameId } from "../../../src/engine/games.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import { Rooms } from "../../../src/host/rooms.ts";
import { LocalStore } from "../../../src/client/net/local-store.ts";
import { LocalTransport } from "../../../src/client/net/local-transport.ts";
import { GameClient } from "../../../src/client/state/client.ts";
import { storedSeat } from "../../../src/client/state/memory.ts";
import { panelOf } from "../../../src/client/ui/panels.ts";
import type { Table } from "../../../src/client/ui/table.ts";
import { fromView, step } from "../../../src/client/ui/table.ts";
import { Client, CountingRandomness, FakeClock, PACING } from "../host/harness.ts";
import { MapStorage } from "./fakes.ts";

const ROOM_KEY = "tx42.solo.room";
const SEAT_KEY = "tx42.solo.seat";

/** Runs deferred calls when the test drains it, as the page's microtasks would run after each call. */
class Queue {
  readonly #runs: (() => void)[] = [];
  readonly defer = (run: () => void): void => void this.#runs.push(run);

  drain(): void {
    for (let i = 0; i < 10_000; i++) {
      const run = this.#runs.shift();
      if (run === undefined) return;
      run();
    }
    assert.fail("deferred calls never ran out");
  }
}

/** One page: a host in the page, its transport and a client, with storage that outlives the page. */
class Page {
  readonly queue = new Queue();
  readonly clock = new FakeClock();
  readonly rooms: Rooms;
  readonly client: GameClient;
  #readyHand = -1;

  constructor(storage: MapStorage) {
    const clock = this.clock;
    const store = new LocalStore(storage, ROOM_KEY);
    this.rooms = new Rooms({ timers: clock, random: new CountingRandomness(), pacing: PACING, store, log: () => {} });
    this.rooms.restore(store.load());
    this.client = new GameClient(new LocalTransport(this.rooms, this.queue.defer), storedSeat(storage, SEAT_KEY));
    this.queue.drain();
  }

  /** Takes the player's turn, or says ready after a hand; false if there was nothing to do. */
  takeTurn(): boolean {
    const view = this.client.state.view;
    if (view === null) return false;
    if (view.phase === "handOver") {
      if (this.#readyHand === view.handNo) return false;
      this.#readyHand = view.handNo;
      return this.client.ready();
    }
    const action = chooseAction(view);
    return action !== null && this.client.act(action);
  }

  /** Plays on (the player's turns, then the bots' timers) until `done`, draining deferred calls after each step. */
  playUntil(done: () => boolean): void {
    for (let i = 0; i < 20_000; i++) {
      this.queue.drain();
      if (done()) return;
      if (this.takeTurn()) continue;
      assert.ok(this.clock.step(), "the game stalled");
    }
    assert.fail("never got there");
  }
}

function soloGame(storage = new MapStorage(), game: GameId = "t42"): Page {
  const page = new Page(storage);
  assert.equal(page.client.state.link, "online");
  assert.equal(page.client.create("Ann", game, DEFAULT_OPTIONS), true);
  page.queue.drain();
  assert.equal(page.client.start(), true);
  page.queue.drain();
  return page;
}

test("a single player plays a whole game against three bots through the in-page host", () => {
  const page = soloGame();
  let events = 0;
  let resets = 0;
  page.client.subscribe((_, change) => {
    if (change?.kind === "events") events += change.events.length;
    if (change?.kind === "reset") resets += 1;
  });
  page.playUntil(() => page.client.state.room?.phase === "over");
  assert.ok(events > 100, "the game came as events the UI can animate");
  assert.equal(resets, 0, "no update ever skipped or repeated events");
  assert.equal(page.client.state.problem, null);
});

/** The parts of a table the screen draws from, to compare a stepped table with the view it ends on. */
function drawn(table: Table): unknown {
  const { phase, handNo, trick, tricks, points, marks, handCounts, sittingOut, contract, shown } = table;
  return { phase, handNo, trick, tricks, points, marks, handCounts, sittingOut, contract, shown };
}

test("a single player plays a whole Tennessee 51 game against five bots, the table and cards following it", () => {
  const page = soloGame(new MapStorage(), "tn51");
  let table: Table | null = null;
  const kinds = new Set<string>();
  page.client.subscribe((state, change) => {
    const view = state.view;
    if (view === null) return;
    // The screen animates a batch by stepping the table through its events; it must land on the view it ends on.
    if (change?.kind === "events" && table !== null) {
      const stepped = change.events.reduce(step, table);
      assert.deepEqual(drawn(stepped), drawn(fromView(view)), `after ${change.events.map((e) => e.type).join(",")}`);
    }
    table = fromView(view);
    const panel = panelOf(table, state.room, true);
    if (panel !== null) kinds.add(panel.kind);
  });
  page.playUntil(() => page.client.state.room?.phase === "over");
  const view = page.client.state.view;
  assert.equal(view?.game, "tn51");
  assert.equal(view?.handCounts.length, 6, "six seats");
  assert.equal(page.client.state.room?.seats.length, 6);
  assert.ok(kinds.has("bid") && kinds.has("handEnd") && kinds.has("gameEnd"), [...kinds].join(","));
  assert.equal(page.client.state.problem, null);
});

test("what the client sends is copied when sent, as a socket would, so changing it later changes nothing", () => {
  const page = soloGame();
  page.playUntil(() => (page.client.state.view?.legal.length ?? 0) > 0);
  const view = page.client.state.view;
  const chosen = view === null ? null : chooseAction(view);
  if (chosen === null) throw new Error("no move to make");
  const action: Record<string, unknown> = { ...chosen };
  const next = page.client.state.next ?? 0;
  assert.equal(page.client.act(action as typeof chosen), true);
  action["type"] = "nonsense";
  page.queue.drain();
  assert.equal(page.client.state.problem, null, "the host got the move as it was sent");
  assert.ok((page.client.state.next ?? 0) > next);
});

test("a seat taken back on another connection is closed by the host; the transport opens a new one that waits", () => {
  const page = soloGame();
  const seating = page.client.state.seating;
  if (seating === null) throw new Error("not seated");
  const other = new Client(page.rooms);
  other.say({ t: "resume", code: seating.code, token: seating.token, after: null });
  const links: string[] = [];
  page.client.subscribe((state) => void links.push(state.link));
  page.queue.drain();
  assert.equal(page.client.state.replaced, true);
  assert.deepEqual(links.slice(-2), ["connecting", "online"], "the closed connection went down and a new one opened");
  assert.equal(other.seat, seating.seat, "the other connection keeps the seat");

  page.client.takeBack();
  page.queue.drain();
  assert.equal(page.client.state.replaced, false);
  assert.equal(other.last("error").reason, "replaced", "taking it back here replaced the other one");
});

test("a reloaded page carries on the same game from storage, sent the view only", () => {
  const storage = new MapStorage();
  const first = soloGame(storage);
  first.playUntil(() => (first.client.state.view?.trick.length ?? 0) > 0);
  const before = first.client.state;
  first.client.stop();
  first.rooms.stop();

  const second = new Page(storage);
  assert.deepEqual(second.client.state.seating, before.seating);
  assert.deepEqual(second.client.state.view, before.view);
  assert.equal(second.client.state.next, before.next);
  second.playUntil(() => second.client.state.room?.phase === "over");
});

test("a room that closes is removed from storage, and the player goes home", () => {
  const storage = new MapStorage();
  const page = soloGame(storage);
  assert.ok(storage.map.has(ROOM_KEY));
  assert.ok(storage.map.has(SEAT_KEY));
  page.client.leave();
  page.queue.drain();
  assert.equal(page.client.state.seating, null);
  assert.equal(storage.map.has(SEAT_KEY), false);
  assert.equal(page.rooms.size, 0, "the only player left, so the room closed");
  assert.equal(storage.map.has(ROOM_KEY), false);
});

test("a game plays on with storage turned off, and simply isn't kept", () => {
  const storage = new MapStorage();
  storage.broken = true;
  const page = soloGame(storage);
  page.playUntil(() => page.client.state.room?.phase === "over");
  storage.broken = false;
  assert.equal(storage.map.size, 0);
});
