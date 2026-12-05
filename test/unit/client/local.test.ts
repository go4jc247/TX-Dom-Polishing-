// Single player: the client controller over the in-page transport and a real room host, as the page runs it. A game
// plays to its end; a seat taken on another connection is closed by the host, and the transport opens a new one; a
// reloaded page, with the room and the seat kept in storage, carries on the same game.

import assert from "node:assert/strict";
import test from "node:test";
import { chooseAction } from "../../../src/engine/ai/bot.ts";
import type { GameEvent, GameId, SeatView } from "../../../src/engine/games.ts";

import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import { Rooms } from "../../../src/host/rooms.ts";
import { inlineThinker } from "../../../src/host/sources.ts";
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
  readonly clock: FakeClock;
  readonly rooms: Rooms;
  readonly client: GameClient;
  #readyHand = -1;

  /** `startAt` is the time the page opens at, for a page opened again much later. */
  constructor(storage: MapStorage, startAt = 0) {
    const clock = new FakeClock(startAt);
    this.clock = clock;
    const store = new LocalStore(storage, ROOM_KEY);
    const deps = { timers: clock, random: new CountingRandomness(), pacing: PACING, store, log: () => {} };
    this.rooms = new Rooms({ ...deps, thinker: inlineThinker });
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
  const { phase, handNo, trick, tricks, handCounts, contract, shown } = table;
  const scores =
    table.game === "moon"
      ? // The bid winner's view shows the widow while they choose, though no event has: the view brings it.
        { scores: table.scores, widow: table.widowShown ? table.widow : null, widowShown: table.widowShown }
      : { points: table.points, marks: table.marks, sittingOut: table.sittingOut };
  return { phase, handNo, trick, tricks, handCounts, contract, shown, ...scores };
}

/**
 * Follows the page's game as the screen does: each batch of events steps the table, which must land on the view the
 * batch ends on. Collects the kinds of card the player was shown, and the events.
 */
function follow(page: Page): { readonly kinds: Set<string>; readonly events: GameEvent[] } {
  let table: Table | null = null;
  const kinds = new Set<string>();
  const events: GameEvent[] = [];
  page.client.subscribe((state, change) => {
    const view = state.view;
    if (view === null) return;
    if (change?.kind === "events" && table !== null) {
      const stepped = change.events.reduce(step, table);
      assert.deepEqual(drawn(stepped), drawn(fromView(view)), `after ${change.events.map((e) => e.type).join(",")}`);
      events.push(...change.events);
    }
    table = fromView(view);
    const panel = panelOf(table, state.room, true);
    if (panel !== null) kinds.add(panel.kind);
  });
  return { kinds, events };
}

test("a single player plays a whole Tennessee 51 game against five bots, the table and cards following it", () => {
  const page = soloGame(new MapStorage(), "tn51");
  const { kinds } = follow(page);
  page.playUntil(() => page.client.state.room?.phase === "over");
  const view = page.client.state.view;
  assert.equal(view?.game, "tn51");
  assert.equal(view?.handCounts.length, 6, "six seats");
  assert.equal(page.client.state.room?.seats.length, 6);
  assert.ok(kinds.has("bid") && kinds.has("teamEnd") && kinds.has("gameEnd"), [...kinds].join(","));
  assert.equal(page.client.state.problem, null);
});

test("a Texas 42 room's next game deals from no marks: the table followed into it shows none from the last game", () => {
  const page = soloGame();
  follow(page);
  page.playUntil(() => page.client.state.room?.phase === "over");
  const won = page.client.state.view;
  assert.ok(won?.game === "t42" && won.marks.some((marks) => marks > 0), "the first game was won on marks");
  assert.equal(page.client.start(), true);
  page.playUntil(() => page.client.state.view?.handNo === 2);
  assert.equal(page.client.state.problem, null);
});

test("a single player plays a whole Texas Moon game against two bots, the table and cards following it", () => {
  const page = soloGame(new MapStorage(), "moon");
  const { kinds, events } = follow(page);
  // Bots shoot the moon often, and a made shoot ends the game, so one game may never pass the player a choice of the
  // widow or a hand's end: games are played in the room until every card has been seen.
  const wanted = ["bid", "widow", "contract", "handEnd", "gameEnd"];
  let games = 0;
  while (games < 30 && !wanted.every((kind) => kinds.has(kind))) {
    if (games > 0) assert.equal(page.client.start(), true);
    page.playUntil(() => page.client.state.room?.phase === "over");
    games += 1;
    const view = page.client.state.view;
    assert.ok(view?.game === "moon" && view.scores.some((score) => score >= 21), "someone reached 21");
    assert.equal(view?.handCounts.length, 3, "three seats");
  }
  assert.equal(page.client.state.room?.seats.length, 3);
  assert.ok(
    events.some((e) => e.type === "widowShown"),
    "the widow turned face up",
  );
  for (const kind of wanted) assert.ok(kinds.has(kind), `${[...kinds].join(",")} after ${games} games`);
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

/** Plays a single player's game of `game` until `until`, reloads the page, and plays the same game on to its end. */
function reloadsAndPlaysOn(game: GameId, until: (view: SeatView) => boolean): void {
  const storage = new MapStorage();
  const first = soloGame(storage, game);
  first.playUntil(() => {
    const view = first.client.state.view;
    return view !== null && until(view);
  });
  const before = first.client.state;
  first.client.stop();
  first.rooms.stop();

  const second = new Page(storage);
  assert.deepEqual(second.client.state.seating, before.seating);
  assert.deepEqual(second.client.state.view, before.view);
  assert.equal(second.client.state.next, before.next);
  second.playUntil(() => second.client.state.room?.phase === "over");
}

test("a reloaded page carries on the same game from storage, sent the view only", () => {
  reloadsAndPlaysOn("t42", (view) => view.trick.length > 0);
});

test("a reloaded page carries on a Texas Moon hand from storage: while the widow is chosen, and mid-trick", () => {
  reloadsAndPlaysOn("moon", (view) => view.phase === "widow");
  reloadsAndPlaysOn("moon", (view) => view.trick.length > 0);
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

test("a page opened long after its stored room was last left empty resumes the game rather than closing it", () => {
  const storage = new MapStorage();
  const first = midHand("t42", storage);
  first.client.stop();
  first.rooms.stop();
  const stored = JSON.parse(storage.map.get(ROOM_KEY) ?? "null") as Record<string, unknown>;
  storage.map.set(ROOM_KEY, JSON.stringify({ ...stored, emptySince: 0 }));

  const second = new Page(storage, 3 * PACING.idleMs);
  second.clock.advance(2 * PACING.idleMs);
  second.queue.drain();
  assert.equal(second.rooms.size, 1, "the page's own player came back at once, so the room stays");
  assert.equal(second.client.state.room?.phase, "playing");
  assert.ok(second.takeTurn(), "and the game goes on");
});

/** A single-player game of `game` a few moves into its first hand, as the page plays it. */
function midHand(game: GameId, storage = new MapStorage()): Page {
  const page = soloGame(storage, game);
  for (let i = 0; i < 6; i++) {
    page.queue.drain();
    if (!page.takeTurn()) page.clock.step();
  }
  page.queue.drain();
  assert.equal(page.client.state.room?.phase, "playing");
  return page;
}

for (const game of ["t42", "tn51", "moon"] as const) {
  test(`${game}: the menu's New Game mid-hand closes the old room in the page; none of its timers is left`, () => {
    const page = midHand(game);
    const old = page.client.state.room?.code;
    // What the app's New Game does: give up the seat, then create the new room.
    page.client.leave();
    page.client.create("Ann", game, DEFAULT_OPTIONS);
    page.queue.drain();
    assert.equal(page.rooms.size, 1, "only the new room is open");
    assert.notEqual(page.client.state.room?.code, old);
    assert.equal(page.clock.pending, 0, "the new room waits in its lobby, and no bot of the old one is timed");
  });

  test(`${game}: Home mid-hand keeps the game in the page; bots play to the player's turn, then nothing is timed`, () => {
    const page = midHand(game);
    // The app's Home only changes the screen: the single-player client stays connected to the room in the page, so
    // running the clock with the player making no move is what the room sees.
    for (let i = 0; i < 100 && page.clock.step(); i++) page.queue.drain();
    page.queue.drain();
    assert.equal(page.clock.pending, 0);
    assert.equal(page.rooms.size, 1, "the game is kept for Resume");
    assert.ok(page.takeTurn(), "it is the player's move when they come back");
  });
}
