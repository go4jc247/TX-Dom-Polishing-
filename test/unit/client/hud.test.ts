// What the table says around the tiles, through every view of real games: your tag is "You", the turn glows on one
// seat while a hand is live, bids lie in their seats' cutouts while bidding and the bid that won stays through the
// hand, and the trump and LEAD markers follow the contract and the trick.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Seat } from "../../../src/engine/seats.ts";
import { seatAt, seatsOf, teamOf } from "../../../src/engine/seats.ts";
import { SEATS } from "../../../src/engine/t42/table.ts";
import { TN51 } from "../../../src/engine/tn51/ruleset.ts";
import { DEFAULT_OPTIONS } from "../../../src/engine/t42/options.ts";
import { view } from "../../../src/engine/t42/view.ts";
import type { RoomInfo } from "../../../src/protocol/messages.ts";
import type { Hud } from "../../../src/client/ui/hud.ts";
import { bidText, hud, shortName, trumpMark } from "../../../src/client/ui/hud.ts";
import { atPlace } from "../../../src/client/ui/layout/frame.ts";
import { placeOf } from "../../../src/client/ui/sprites.ts";
import type { PartnershipTable as Table } from "../../../src/client/ui/table.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { opening, randomGame } from "./games.ts";

const ROOM: RoomInfo = {
  code: "ABCD",
  game: "t42",
  phase: "playing",
  leader: 0,
  options: DEFAULT_OPTIONS,
  seats: [
    { kind: "human", name: "Ann", connected: true, covered: false },
    { kind: "bot", character: "aunt-dot" },
    { kind: "human", name: "Ben", connected: false, covered: false },
    { kind: "human", name: "Cy", connected: true, covered: true },
  ],
  series: null,
  offer: null,
};

/** Every seat's table after every move of a few games. */
function* tables(): Generator<Table> {
  for (let n = 1; n <= 12; n += 1) {
    for (const move of randomGame(n)) for (const seat of SEATS) yield fromView(view(move.after, seat));
  }
}

function checkTags(table: Table, out: Hud): void {
  const live = table.phase !== "handOver" && table.phase !== "gameOver";
  for (const seat of SEATS) {
    const tag = atPlace(out.tags, placeOf(seat, table));
    assert.equal(tag.side, teamOf(seat));
    assert.equal(tag.turn, live && table.turn === seat);
    assert.equal(tag.out, table.sittingOut.includes(seat));
  }
  assert.equal(atPlace(out.tags, 0).name, "You");
  assert.equal(out.tags.filter((t) => t.turn).length, live ? 1 : 0);
}

/** Every bid while bidding and choosing trump; from then on only the bid that won, in its bidder's cutout (R-027). */
function checkLabels(table: Table, out: Hud): void {
  const labels = out.labels.filter((l) => l !== null);
  const auction = table.phase === "bidding" || table.phase === "contract";
  assert.equal(labels.length, auction ? table.bids.length : table.high === null ? 0 : 1, table.phase);
  const passes = auction ? table.bids.filter((b) => b.bid === null).length : 0;
  assert.equal(labels.filter((l) => l.kind === "pass").length, passes);
  assert.equal(labels.filter((l) => l.kind === "high").length, table.high === null ? 0 : 1);
  if (table.high?.bid != null) {
    assert.deepEqual(atPlace(out.labels, placeOf(table.high.seat, table)), {
      text: bidText(table.high.bid),
      kind: "high",
    });
  }
}

function checkMarkers(table: Table, out: Hud): void {
  assert.deepEqual(out.trump, table.contract === null ? null : trumpMark(table.contract));
  assert.equal(out.lead === null, table.trick.length === 0);
  assert.deepEqual(out.scores, [
    { name: "Team 1", side: 0, points: table.points[0], marks: table.marks[0], line: null },
    { name: "Team 2", side: 1, points: table.points[1], marks: table.marks[1], line: null },
  ]);
  assert.equal(out.note !== null, table.doubleCalled && table.phase === "play");
}

test("bids read as players say them", () => {
  assert.equal(bidText({ points: 34, marks: 1, nello: false }), "34");
  assert.equal(bidText({ points: 42, marks: 1, nello: false }), "42");
  assert.equal(bidText({ points: 42, marks: 2, nello: false }), "2x");
  assert.equal(bidText({ points: 42, marks: 3, nello: true }), "3x Low");
  assert.equal(bidText({ points: 42, marks: 1, nello: true }), "Low", "a Nello has no points (R-046)");
  assert.equal(bidText({ points: 30, marks: 1, nello: true }), "Low", "nor does one saved before R-046");
});

test("every view of real games: tags, bid labels, trump, LEAD and scores agree with the table", () => {
  let leads = 0;
  for (const table of tables()) {
    const out = hud(table, null);
    checkTags(table, out);
    checkLabels(table, out);
    checkMarkers(table, out);
    if (out.lead !== null) leads += 1;
  }
  assert.ok(leads > 0, "no trick was ever led");
});

test("the LEAD box shows the trump marker when trump is led, and the led pip otherwise", () => {
  let trumpLeads = 0;
  for (const table of tables()) {
    const out = hud(table, null);
    const first = table.trick[0];
    if (first === undefined || table.contract?.kind !== "pip") continue;
    const trumpLed = first.tile.includes(String(table.contract.pip));
    assert.deepEqual(out.lead, trumpLed ? out.trump : { kind: "pip", pip: Number(first.tile[0]) });
    if (trumpLed) trumpLeads += 1;
  }
  assert.ok(trumpLeads > 0, "trump was never led");
});

test("names come from the room: players by name, bots by character (Aunt Dot), a dropped player is away, a bot's seat its robot", () => {
  const first = randomGame(1).next().value;
  if (first === undefined) throw new Error("no game");
  const seatOf = (me: Seat): Hud => hud(fromView(view(first.after, me)), ROOM);
  const fromSeat1 = seatOf(1);
  assert.deepEqual(
    fromSeat1.tags.map((t) => [t.name, t.away, t.bot]),
    [
      ["You", false, false],
      ["Ben", true, false],
      // Cy's grace ran out: a bot plays for them, so their tag shows the robot (John, 2026-12-13).
      ["Cy", true, true],
      ["Ann", false, false],
    ],
  );
  assert.deepEqual(
    seatOf(0).tags.map((t) => [t.name, t.bot]),
    [
      ["You", false],
      ["Aunt Dot", true],
      ["Ben", false],
      ["Cy", true],
    ],
  );
});

test("a tag shows a name whole when it fits, else shortened, at the least to initials (John)", () => {
  assert.equal(shortName("Ann"), "Ann");
  assert.equal(shortName("Aunt Dot"), "Aunt Dot");
  assert.equal(shortName("Mary Lou Smith"), "Mary L.");
  assert.equal(shortName("Christopher"), "Christo…");
  assert.equal(shortName("Jonathan"), "Jonathan");
  assert.equal(shortName("The Professor"), "Profess…");
  assert.equal(shortName("The Professor", 10), "Professor");
  assert.equal(shortName("Moonshine Mo", 12), "Moonshine Mo");
  assert.equal(shortName("Moonshine Mo", 10), "Moonshine");
  assert.equal(shortName("Pete the Counter", 3), "PtC");
});

test("Tennessee 51: six tags and six bid labels, each place showing the seat that many to your left", () => {
  const seats = seatsOf(TN51.seatRing);
  const room: RoomInfo = {
    ...ROOM,
    game: "tn51",
    seats: seats.map((s) => ({ kind: "human", name: `P${s}`, connected: true, covered: false })),
  };
  const { state } = opening(1, TN51);
  for (const me of seats) {
    const table = fromView(view(state, me));
    const out = hud(table, room);
    assert.equal(out.tags.length, 6, `seat ${me}`);
    assert.equal(out.labels.length, 6, `seat ${me}`);
    for (const place of seats) {
      const seat = seatAt(TN51.seatRing, me + place);
      const tag = atPlace(out.tags, place);
      assert.equal(tag.name, place === 0 ? "You" : `P${seat}`, `seat ${me}, place ${place}`);
      assert.equal(tag.side, teamOf(seat));
      assert.equal(tag.turn, table.turn === seat);
    }
  }
});

test("the trump marker tells the two Nellos apart: Doubles catch doubles has its own (R-033)", () => {
  assert.deepEqual(trumpMark({ kind: "nello", doublesOwnSuit: false }), { kind: "nello" });
  assert.deepEqual(trumpMark({ kind: "nello", doublesOwnSuit: true }), { kind: "nelloDoubles" });
  assert.deepEqual(trumpMark({ kind: "doubles", followMe: true }), { kind: "doubles" });
});

test("under the scores the high bid stays in sight, as players say it: The Professor bid 32, You bid 31, Low (John)", () => {
  const base = fromView(view(opening(1).state, 0));
  const withHigh = (seat: Seat, bid: { points: number; marks: number; nello: boolean } | null): Table => ({
    ...base,
    high: bid === null ? null : { seat, bid },
  });
  assert.equal(hud(withHigh(0, null), null).bid, null, "no line before any bid");
  assert.equal(hud(withHigh(3, { points: 32, marks: 1, nello: false }), null).bid, "The Professor bid 32");
  assert.equal(hud(withHigh(0, { points: 31, marks: 1, nello: false }), null).bid, "You bid 31");
  assert.equal(hud(withHigh(1, { points: 42, marks: 2, nello: false }), null).bid, "The Professor bid 2x");
  assert.equal(hud(withHigh(1, { points: 42, marks: 1, nello: true }), null).bid, "The Professor bid Low");
  // a person by name
  assert.equal(hud(withHigh(2, { points: 30, marks: 1, nello: false }), ROOM).bid, "Ben bid 30");
});

test("a bot on your side carries the ⓘ for the partner signal, only while the game's bots signal (R-087)", () => {
  const first = randomGame(1).next().value;
  if (first === undefined) throw new Error("no game");
  const from1 = (room: RoomInfo): boolean[] => hud(fromView(view(first.after, 1)), room).tags.map((t) => t.signalInfo);
  // Seen from seat 1: Ben (2) and Ann (0) are players, and the bot covering Cy (3) is the team-mate.
  assert.deepEqual(from1(ROOM), [false, false, true, false]);
  assert.deepEqual(from1({ ...ROOM, options: { ...ROOM.options, botSignal: false } }), [false, false, false, false]);
  // Seen from seat 0: the only bot, seat 1, is an opponent.
  assert.deepEqual(
    hud(fromView(view(first.after, 0)), ROOM).tags.map((t) => t.signalInfo),
    [false, false, false, false],
  );
});
