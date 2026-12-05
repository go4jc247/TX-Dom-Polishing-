// Whole games through the room host: bots filling seats, every player seeing only their own hand, the same numbered
// events for everyone (and in Texas Moon the widow only once the rules show it), bot pacing, drops covered by a bot
// and taken back with the missed events, and the next game.

import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseAction } from "../../../src/engine/ai/bot.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import type { Action, GameEvent } from "../../../src/engine/games.ts";
import type { Thinker } from "../../../src/host/sources.ts";
import type { MoonState } from "../../../src/engine/moon/state.ts";
import type { ServerMessage } from "../../../src/protocol/messages.ts";
import { knownTo } from "../engine/moon/fixtures.ts";
import { tilesIn } from "../engine/random-play.ts";
import type { Table } from "./harness.ts";
import { Client, host, joiner, PACING, playToEnd, table } from "./harness.ts";

function eventList(client: Client): readonly GameEvent[] {
  return client.events.map((e) => e.event);
}

function assertNumberedFrom(client: Client, first: number): void {
  client.events.forEach((e, i) => assert.equal(e.n, first + i, "events arrive numbered, in order, with no gaps"));
}

function fourPlayers(t: Table): Client[] {
  const ann = host(t);
  return [ann, ...["Bo", "Cy", "Di"].map((name) => joiner(t, ann.room.code, name))];
}

test("one player and three bots play a whole game to its end", () => {
  const t = table();
  const ann = host(t);
  ann.say({ t: "start" });
  playToEnd(t, [ann]);
  assert.equal(ann.room.phase, "over");
  assert.equal(ann.view.phase, "gameOver");
  assert.equal(ann.events.at(-1)?.event.type, "gameEnded");
  assertNumberedFrom(ann, 0);
  assert.equal(t.clock.pending, 0, "nothing is left scheduled once the game ends");
});

test("a bot that may lay down out of turn does, and the game plays on (R-068)", () => {
  const outOfTurn: Action[] = [];
  const thinker: Thinker = {
    think(view, done) {
      const action = chooseAction(view);
      if (view.seat !== view.turn && action !== null) outOfTurn.push(action);
      done(action);
      return () => {};
    },
  };
  const t = table(undefined, 0, thinker);
  const ann = host(t);
  ann.say({ t: "start" });
  playToEnd(t, [ann]);
  assert.ok(outOfTurn.length > 0, "a bot was asked out of turn");
  assert.ok(
    outOfTurn.every((a) => a.type === "layDown"),
    "out of turn, a bot is asked only when it may lay down",
  );
  assert.ok(ann.events.some((e) => e.event.type === "laidDown"));
});

test("four players each get only their own hand and the same events", () => {
  const t = table();
  const players = fourPlayers(t);
  const [ann] = players;
  if (ann === undefined) throw new Error("no host");
  ann.say({ t: "start" });
  const hands = players.map((p) => p.view.hand);
  assert.ok(hands.every((hand) => hand.length === 7));
  assert.equal(new Set(hands.flat()).size, 28, "the four hands are the whole set, none shared");

  playToEnd(t, players);
  for (const p of players) {
    for (const update of p.all("update"))
      assert.equal(update.view.seat, p.seat, "a player only ever gets their own view");
    assert.deepEqual(eventList(p), eventList(ann));
  }
  assert.equal(t.clock.pending, 0, "no bots played: every seat had a person");
});

/** The room's game as the host holds it, which only its record has. */
function moonOf(t: Table, code: string): MoonState {
  const game = t.store.records.get(code)?.match?.game;
  if (game?.game !== "moon") throw new Error("the room holds no Texas Moon game");
  return game;
}

test("three Texas Moon players are sent no tile they may not know: the widow only once the rules show it", () => {
  const t = table();
  const ann = new Client(t.rooms);
  ann.say({ t: "create", game: "moon", name: "Ann", options: {} });
  const players = [ann, joiner(t, ann.room.code, "Bo"), joiner(t, ann.room.code, "Cy")];
  ann.say({ t: "start" });
  const checked = players.map(() => 0);
  let widowSeen = 0;
  // After every step, everything each player was sent since the last one shows only tiles the rules let them know.
  const checkSent = (): void => {
    const game = moonOf(t, ann.room.code);
    players.forEach((p, i) => {
      const known = knownTo(game, p.seat);
      for (const message of p.received.slice(checked[i])) {
        for (const tile of tilesIn(message, new Set())) assert.ok(known.has(tile), `seat ${p.seat} was sent ${tile}`);
        if (message.t === "update" && message.view.game === "moon" && message.view.phase === "widow")
          widowSeen += message.view.widow === null ? 0 : 1;
      }
      checked[i] = p.received.length;
    });
  };
  checkSent();
  for (let i = 0; i < 20_000 && ann.room.phase !== "over"; i++) {
    assert.ok(players.some((p) => p.takeTurn()) || t.clock.step(), "the game stalled");
    checkSent();
  }
  assert.equal(ann.room.phase, "over");
  assert.ok(widowSeen > 0, "the bid winners were shown the widow while choosing");
});

test("a bot waits before it moves, and longer after a trick so people can see it", () => {
  const t = table();
  const times: number[] = [];
  class TimedClient extends Client {
    override send(message: ServerMessage): void {
      if (message.t === "update") times.push(t.clock.now());
      super.send(message);
    }
  }
  const ann = new TimedClient(t.rooms);
  ann.say({ t: "create", name: "Ann", options: DEFAULT_OPTIONS });
  ann.say({ t: "start" });
  playToEnd(t, [ann]);

  const updates = ann.all("update");
  let botMoves = 0;
  updates.forEach((update, i) => {
    const first = update.events[0];
    const prevLast = updates[i - 1]?.events.at(-1);
    if (first === undefined || prevLast === undefined || !("seat" in first) || first.seat === ann.seat) return;
    if (first.type === "trickWon") return;
    botMoves += 1;
    const wait = prevLast.type === "trickWon" ? PACING.afterTrickMs : PACING.botMs;
    assert.equal((times[i] ?? 0) - (times[i - 1] ?? 0), wait, `update ${i} came after the bot's pause`);
  });
  assert.ok(botMoves > 20, "the game had bot moves to check");
});

test("moves out of turn and illegal moves are refused and change nothing", () => {
  const t = table();
  const players = fourPlayers(t);
  players[0]?.say({ t: "start" });
  const turn = players[0]?.view.turn;
  const mover = players.find((p) => p.seat === turn);
  const waiter = players.find((p) => p.seat !== turn);
  if (mover === undefined || waiter === undefined) throw new Error("no players");
  const before = mover.all("update").length;

  waiter.say({ t: "act", action: { type: "pass" } });
  assert.equal(waiter.last("error").reason, "notYourTurn");
  mover.say({ t: "act", action: { type: "play", tile: "66" } });
  assert.equal(mover.last("error").reason, "wrongPhase");
  mover.say({ t: "act", action: { type: "bid", bid: { points: 29, marks: 1, nello: false } } });
  assert.equal(mover.last("error").reason, "illegal");
  mover.say({ t: "act", action: "pass" });
  assert.equal(mover.last("error").reason, "illegal");
  assert.equal(mover.all("update").length, before);
});

test("the next hand is dealt only when every connected player is ready", () => {
  const t = table();
  const ann = host(t);
  const bo = joiner(t, ann.room.code, "Bo");
  const cy = joiner(t, ann.room.code, "Cy");
  ann.say({ t: "start" });
  for (let i = 0; i < 2000 && ann.view.phase !== "handOver"; i++) {
    if (![ann, bo, cy].some((c) => c.takeTurn())) t.clock.step();
  }
  assert.equal(ann.view.phase, "handOver");
  const handNo = ann.view.handNo;
  ann.say({ t: "ready" });
  bo.say({ t: "ready" });
  t.clock.advance(10 * PACING.graceMs);
  assert.equal(ann.view.handNo, handNo, "the hand waits for Cy");
  cy.drop();
  assert.equal(ann.view.handNo, handNo + 1, "nobody connected is left to wait for");
  assert.equal(ann.view.phase, "bidding");
});

test("a dropped player is covered by a bot after the grace period and takes the seat back with what they missed", () => {
  const t = table();
  const ann = host(t);
  const bo = joiner(t, ann.room.code, "Bo");
  ann.say({ t: "start" });
  for (let i = 0; i < 3; i++) if (![ann, bo].some((c) => c.takeTurn())) t.clock.step();
  bo.drop();
  assert.deepEqual(ann.room.seats[1], { kind: "human", name: "Bo", connected: false, covered: false });

  // Ann keeps playing; once Bo's grace runs out a bot plays for Bo.
  const start = t.clock.now();
  for (let i = 0; i < 400 && t.clock.now() < start + PACING.graceMs + 20_000; i++) if (!ann.takeTurn()) t.clock.step();
  assert.deepEqual(ann.room.seats[1], { kind: "human", name: "Bo", connected: false, covered: true });

  const back = new Client(t.rooms);
  back.say({ t: "resume", code: ann.room.code, token: bo.token, after: bo.lastEvent });
  assert.equal(back.seat, 1);
  assert.equal(back.last("update").n, bo.lastEvent + 1, "the missed events start right after Bo's last");
  assert.deepEqual(ann.room.seats[1], { kind: "human", name: "Bo", connected: true, covered: false });

  playToEnd(t, [ann, back]);
  assert.deepEqual([...eventList(bo), ...eventList(back)], eventList(ann), "together Bo saw every event once");
});

test("taking a seat back on a second connection closes the first", () => {
  const t = table();
  const ann = host(t);
  ann.say({ t: "start" });
  const second = new Client(t.rooms);
  second.say({ t: "resume", code: ann.room.code, token: ann.token, after: ann.lastEvent });
  assert.equal(ann.last("error").reason, "replaced");
  assert.ok(ann.closedByHost);
  assert.deepEqual(second.last("update").events, [], "nothing was missed");
  assert.deepEqual(second.view, ann.view);

  ann.say({ t: "chat", text: "still here?" });
  assert.equal(ann.last("error").reason, "notInRoom");
  ann.drop();
  const seat = second.room.seats[0];
  assert.equal(seat?.kind, "human");
  assert.ok(seat?.kind === "human" && seat.connected, "the old connection closing changes nothing");
});

test("a player resuming with no events (a reloaded page) is sent only the view, numbered from the next event", () => {
  const t = table();
  const ann = host(t);
  ann.say({ t: "start" });
  for (let i = 0; i < 12; i++) if (!ann.takeTurn()) t.clock.step();
  const reloaded = new Client(t.rooms);
  reloaded.say({ t: "resume", code: ann.room.code, token: ann.token, after: null });
  const update = reloaded.last("update");
  assert.deepEqual(update.events, []);
  assert.equal(update.n, ann.lastEvent + 1);
  assert.deepEqual(update.view, ann.view);
});

test("a room with nobody connected waits, and carries on when someone comes back", () => {
  const t = table();
  const ann = host(t);
  ann.say({ t: "start" });
  ann.drop();
  t.clock.advance(PACING.graceMs);
  const events = ann.lastEvent;
  assert.equal(t.clock.pending, 1, "no bot moves while nobody is watching: only the idle timer runs");

  const back = new Client(t.rooms);
  back.say({ t: "resume", code: ann.room.code, token: ann.token, after: events });
  assert.equal(back.last("update").n, events + 1);
  playToEnd(t, [back]);
  assert.equal(back.room.phase, "over");
});

test("a player who leaves mid-game is replaced by a bot for the rest of it", () => {
  const t = table();
  const ann = host(t);
  const bo = joiner(t, ann.room.code, "Bo");
  ann.say({ t: "start" });
  bo.say({ t: "leave" });
  assert.deepEqual(ann.room.seats[1], { kind: "bot" });
  playToEnd(t, [ann]);
  assert.deepEqual(ann.room.seats[1], { kind: "empty" });
});

test("after a game the leader starts another; event numbers carry on and covered players' seats open", () => {
  const t = table();
  const ann = host(t);
  const bo = joiner(t, ann.room.code, "Bo");
  ann.say({ t: "start" });
  bo.drop();
  t.clock.advance(PACING.graceMs);
  playToEnd(t, [ann]);
  assert.deepEqual(ann.room.seats[1], { kind: "empty" }, "Bo was gone all game, so the seat is open");
  const lastOfFirst = ann.lastEvent;

  const cy = joiner(t, ann.room.code, "Cy");
  assert.equal(cy.seat, 1);
  ann.say({ t: "start" });
  assert.equal(ann.room.phase, "playing");
  assert.equal(ann.last("update").n, lastOfFirst + 1);
  assert.equal(cy.last("update").n, lastOfFirst + 1);
  playToEnd(t, [ann, cy]);
  assertNumberedFrom(ann, 0);
});

test("resuming from an earlier game gets no events, only the view, so no gap looks complete", () => {
  const t = table();
  const ann = host(t);
  const bo = joiner(t, ann.room.code, "Bo");
  ann.say({ t: "start" });
  playToEnd(t, [ann, bo]);
  ann.say({ t: "start" });
  const next = ann.last("update").n + ann.last("update").events.length;

  const back = new Client(t.rooms);
  back.say({ t: "resume", code: ann.room.code, token: bo.token, after: 3 });
  const update = back.last("update");
  assert.deepEqual(update.events, []);
  assert.equal(update.n, next, "n past after + 1 tells the client events were skipped");
  assert.deepEqual(update.view, bo.view, "the same view Bo's first connection last had");
});
