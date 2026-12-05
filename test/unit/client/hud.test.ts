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
import { bidLine, bidText, hud, tally, trumpMark } from "../../../src/client/ui/hud.ts";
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
    { kind: "bot" },
    { kind: "human", name: "Ben", connected: false, covered: false },
    { kind: "human", name: "Cy", connected: true, covered: true },
  ],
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

/** The bid line a team's box should carry: who bid and what, on the bidding team's box once the bid has won. */
function expectedBid(table: Table, team: 0 | 1): string {
  const high = table.high;
  if (high === null || high.bid === null || table.phase === "bidding" || teamOf(high.seat) !== team) return "";
  const who = high.seat === table.seat ? "You" : `P${high.seat + 1}`;
  return `${who} bid ${bidText(high.bid)}`;
}

function checkMarkers(table: Table, out: Hud): void {
  assert.deepEqual(out.trump, table.contract === null ? null : trumpMark(table.contract));
  assert.equal(out.lead === null, table.trick.length === 0);
  assert.deepEqual(out.scores, [
    { name: "Team 1", side: 0, points: table.points[0], marks: table.marks[0], line: null, bid: expectedBid(table, 0) },
    { name: "Team 2", side: 1, points: table.points[1], marks: table.marks[1], line: null, bid: expectedBid(table, 1) },
  ]);
  assert.equal(out.note !== null, table.doubleCalled && table.phase === "play");
}

test("bids read as players say them", () => {
  assert.equal(bidText({ points: 34, marks: 1, nello: false }), "34");
  assert.equal(bidText({ points: 42, marks: 1, nello: false }), "42");
  assert.equal(bidText({ points: 42, marks: 2, nello: false }), "2x");
  assert.equal(bidText({ points: 42, marks: 3, nello: true }), "3x Nel-O");
  assert.equal(bidText({ points: 42, marks: 1, nello: true }), "Nel-O", "a Nello has no points (R-046)");
  assert.equal(bidText({ points: 30, marks: 1, nello: true }), "Nel-O", "nor does one saved before R-046");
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

test("names come from the room: players by name, bots as Bot, a dropped player is away", () => {
  const first = randomGame(1).next().value;
  if (first === undefined) throw new Error("no game");
  const seatOf = (me: Seat): Hud => hud(fromView(view(first.after, me)), ROOM);
  const fromSeat1 = seatOf(1);
  assert.deepEqual(
    fromSeat1.tags.map((t) => [t.name, t.away]),
    [
      ["You", false],
      ["Ben", true],
      ["Cy", true],
      ["Ann", false],
    ],
  );
  assert.deepEqual(
    seatOf(0).tags.map((t) => t.name),
    ["You", "Bot", "Ben", "Cy"],
  );
});

test("tally marks come in fives, team-coloured by the CSS, 2px strokes filling the box's height (A4)", () => {
  const strokes = (svg: string): string[] => svg.match(/<line [^>]*>/g) ?? [];
  assert.equal(strokes(tally(0)).length, 0);
  const seven = tally(7);
  assert.equal(strokes(seven).length, 7);
  for (const s of strokes(seven)) {
    assert.match(s, /stroke="currentColor"/);
    assert.match(s, /stroke-width="2"/);
  }
  // No viewBox: the SVG works in pixels across, so the strokes are never scaled thicker, and its height is the CSS's.
  assert.doesNotMatch(seven, /viewBox|height=/);
  // Upright strokes run from 7% to 93% of the height; the fifth goes across.
  assert.match(strokes(seven)[0] ?? "", /y1="7%" x2="3" y2="93%"/);
  assert.match(strokes(seven)[4] ?? "", /y1="82%" x2="19" y2="18%"/);
  // Past ten marks a second row starts, each row half the height.
  const twelve = strokes(tally(12));
  assert.match(twelve[0] ?? "", /y1="3.5%" x2="3" y2="46.5%"/);
  assert.match(twelve[10] ?? "", /y1="53.5%" x2="3" y2="96.5%"/);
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

test("the bid line names a player who bid by name, a bot by its seat, and is on the bidding team's box only", () => {
  let checked = 0;
  for (const table of tables()) {
    const high = table.high;
    if (high === null || high.bid === null || table.phase === "bidding") continue;
    const team = teamOf(high.seat);
    const line = bidLine(table, team, ROOM);
    const info = ROOM.seats[high.seat];
    const name = high.seat === table.seat ? "You" : info?.kind === "human" ? info.name : `P${high.seat + 1}`;
    assert.equal(line, `${name} bid ${bidText(high.bid)}`);
    assert.equal(bidLine(table, team === 0 ? 1 : 0, ROOM), "");
    checked += 1;
  }
  assert.ok(checked > 0, "some hands had a winning bid");
});
