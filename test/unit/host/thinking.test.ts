// Bots think on the thinker's thread (R-043): a bot starts thinking as its turn starts, so the thinking overlaps the
// pause it takes before moving, and it moves once both are over. An answer for a turn that has passed is dropped, and
// a bot's error closes only its own room.

import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseAction } from "../../../src/engine/ai/bot.ts";
import type { Action, SeatView } from "../../../src/engine/games.ts";
import type { Cancel, Thinker } from "../../../src/host/sources.ts";
import type { Table } from "./harness.ts";
import { Client, host, joiner, PACING, table } from "./harness.ts";

interface Ask {
  readonly view: SeatView;
  readonly done: (action: Action | null) => void;
  cancelled: boolean;
}

/** A thinker that answers only when the test says so. */
class SlowThinker implements Thinker {
  readonly asked: Ask[] = [];

  think(view: SeatView, done: (action: Action | null) => void): Cancel {
    const ask: Ask = { view, done, cancelled: false };
    this.asked.push(ask);
    return () => {
      ask.cancelled = true;
    };
  }

  get latest(): Ask {
    const ask = this.asked.at(-1);
    if (ask === undefined) throw new Error("nothing was asked");
    return ask;
  }
}

/** Answers `ask` with the bot's own move. */
function answer(ask: Ask): void {
  ask.done(chooseAction(ask.view));
}

/** Plays on, answering every bot at once, until it is `client`'s turn (mine) or a bot's (not mine). */
function playUntil(t: Table, thinker: SlowThinker, client: Client, mine: boolean): void {
  for (let i = 0; i < 200; i++) {
    const view = client.view;
    if (view.phase !== "handOver" && (view.turn === client.seat) === mine) return;
    if (view.turn === client.seat || view.phase === "handOver") client.takeTurn();
    else {
      answer(thinker.latest);
      t.clock.step();
    }
  }
  assert.fail("the turn never came");
}

function started(thinker: SlowThinker): { t: Table; ann: Client } {
  const t = table(undefined, 0, thinker);
  const ann = host(t);
  ann.say({ t: "start" });
  return { t, ann };
}

/** A game started by Ann with Bo at the table as well, and two bots. */
function startedForTwo(thinker: SlowThinker): {
  t: Table;
  ann: Client;
  bo: Client;
} {
  const t = table(undefined, 0, thinker);
  const ann = host(t);
  const bo = joiner(t, ann.room.code, "Bo");
  ann.say({ t: "start" });
  return { t, ann, bo };
}

test("a bot starts thinking as its turn starts, and moves only once its answer is in after the pause (R-043)", () => {
  const thinker = new SlowThinker();
  const { t, ann } = started(thinker);
  playUntil(t, thinker, ann, false);
  const ask = thinker.latest;
  assert.equal(ask.view.seat, ann.view.turn, "the bot to move is thinking before any time passes");
  const before = ann.lastEvent;
  t.clock.advance(PACING.afterTrickMs * 4);
  assert.equal(ann.lastEvent, before, "no move while the answer is out, however long the pause");
  answer(ask);
  assert.ok(ann.lastEvent > before, "the move comes as soon as the answer does");
});

test("a bot whose answer comes early still waits out its pause (R-043)", () => {
  const thinker = new SlowThinker();
  const { t, ann } = started(thinker);
  playUntil(t, thinker, ann, false);
  const before = ann.lastEvent;
  answer(thinker.latest);
  assert.equal(ann.lastEvent, before, "no move before the pause is over");
  assert.ok(t.clock.step());
  assert.ok(ann.lastEvent > before);
});

test("a pause that starts over keeps the bot's thinking, and asks no second time (R-043)", () => {
  const thinker = new SlowThinker();
  const { t, ann, bo } = startedForTwo(thinker);
  for (let i = 0; i < 200 && (ann.view.turn === ann.seat || ann.view.turn === bo.seat); i++)
    if (!ann.takeTurn()) bo.takeTurn();
  const asks = thinker.asked.length;
  const ask = thinker.latest;
  bo.drop();
  assert.equal(thinker.asked.length, asks);
  assert.equal(ask.cancelled, false);
  const before = ann.lastEvent;
  answer(ask);
  t.clock.advance(PACING.afterTrickMs);
  assert.ok(ann.lastEvent > before);
});

test("a player who takes their seat back from a thinking bot gets the turn, and the bot's late answer is dropped", () => {
  const thinker = new SlowThinker();
  const { t, ann, bo } = startedForTwo(thinker);
  for (let i = 0; i < 200 && (ann.view.turn !== ann.seat || ann.view.phase === "handOver"); i++) {
    if (bo.takeTurn() || ann.takeTurn()) continue;
    answer(thinker.latest);
    t.clock.step();
  }
  ann.drop();
  t.clock.advance(PACING.graceMs);
  const ask = thinker.latest;
  assert.equal(ask.view.seat, ann.seat, "a bot covers the dropped player and thinks for them");
  const back = new Client(t.rooms); // a fresh connection, taking the seat back
  back.say({
    t: "resume",
    code: ann.room.code,
    token: ann.token,
    after: ann.lastEvent,
  });
  assert.equal(ask.cancelled, true, "taking the seat back stops the bot's thinking");
  const events = back.lastEvent;
  answer(ask);
  t.clock.advance(PACING.afterTrickMs);
  assert.equal(back.lastEvent, events, "the late answer moves nothing");
  assert.equal(back.view.turn, back.seat);
});

test("a bot that finds no move closes its own room, and the other rooms carry on", () => {
  const thinker = new SlowThinker();
  const t = table(undefined, 0, thinker);
  const ann = host(t);
  ann.say({ t: "start" });
  playUntil(t, thinker, ann, false);
  const broken = thinker.latest;
  const zed = host(t, undefined, "Zed");
  zed.say({ t: "start" });
  playUntil(t, thinker, zed, false);
  const fine = thinker.latest;
  broken.done(null);
  t.clock.advance(PACING.afterTrickMs);
  assert.equal(ann.last("error").reason, "roomClosed");
  assert.ok(t.logs.some((line) => line.includes("found no move")));
  const before = zed.lastEvent;
  answer(fine);
  t.clock.advance(PACING.afterTrickMs);
  assert.ok(zed.lastEvent > before, "the other room's bot still moves");
});

test("a bot thinks as the character picked for its seat, and as The Professor where none was picked", () => {
  const asked = new Map<number, string | undefined>();
  const recording: Thinker = {
    think(view, done, character) {
      asked.set(view.seat, character);
      done(chooseAction(view, character));
      return () => {};
    },
  };
  const t = table(undefined, 0, recording);
  const ann = host(t);
  ann.say({ t: "botAs", seat: 1, character: "gigi" });
  ann.say({ t: "start" });
  for (let i = 0; i < 200 && asked.size < 3; i++) if (!ann.takeTurn()) t.clock.step();
  assert.equal(asked.get(1), "gigi");
  assert.equal(asked.get(2), "the-professor");
});
