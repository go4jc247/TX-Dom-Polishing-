// What Texas Moon's cards and table say, through real games for every seat: the bid card sends exactly the legal bids
// (Shoot the Moon beside them), the widow card's swipe trades a tile for the widow and back, the hand's end titles
// and scores, the boxes' bid and tricks line, the widow's caption, and the note the other players see while the bid
// winner looks at the widow. Also where the trick history's groups start (history.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import { atSeat, seatsOf } from "../../../src/engine/seats.ts";
import type { Action } from "../../../src/engine/games.ts";
import type { Tile } from "../../../src/engine/tiles.ts";
import { MOON_SEAT_RING } from "../../../src/engine/moon/state.ts";
import { groupStarts } from "../../../src/client/ui/history.ts";
import type { Hud } from "../../../src/client/ui/hud.ts";
import { hud } from "../../../src/client/ui/hud.ts";
import type { BidMenu } from "../../../src/client/ui/panels.ts";
import { canBid, moonOutcome, panelOf } from "../../../src/client/ui/panels.ts";
import type { MoonTable } from "../../../src/client/ui/table.ts";
import { swipeTrade, withTrade } from "../../../src/client/ui/table.ts";
import { WIDOW_KEY } from "../../../src/client/ui/sprites.ts";
import { moonTables as tables } from "./games.ts";

const SEATS = seatsOf(MOON_SEAT_RING);

const key = (a: Action): string => JSON.stringify(a);

function bidMoves(menu: BidMenu): Set<string> {
  const moves = [...menu.steps.flatMap((step, i) => (canBid(menu, i) ? [step.bid] : [])), ...menu.extras.values()];
  return new Set((menu.pass ? [...moves, { type: "pass" } as const] : moves).map(key));
}

test("each group starts centred on its player's box, then kept in seat order, apart and inside the history", () => {
  assert.deepEqual(groupStarts([1, 1, 1], [1, 3, 5], 7), [1, 3, 5]);
  const [first, , last] = groupStarts([3, 0, 1], [1, 3, 5], 7);
  assert.deepEqual([first, last], [0, 5]);
  assert.deepEqual(groupStarts([3, 3, 1], [1, 3, 5], 7), [0, 3, 6]);
  assert.deepEqual(groupStarts([0, 0, 7], [1, 3, 5], 7).at(2), 0);
  assert.deepEqual(groupStarts([2, 4, 1], [1, 3, 5], 7), [0, 2, 6]);
});

test("the bid card offers 4 to 7 tricks and sends exactly the legal bids, with Shoot the Moon beside them", () => {
  let shoots = 0;
  for (const table of tables(6)) {
    const panel = panelOf(table, null, true);
    if (table.phase !== "bidding" || table.turn !== table.seat) continue;
    if (panel?.kind !== "bid") throw new Error(`no bid card in bidding, seat ${table.seat}`);
    assert.deepEqual(
      panel.menu.steps.map((s) => s.text),
      ["4", "5", "6", "7"],
    );
    assert.deepEqual(bidMoves(panel.menu), new Set(table.legal.map(key)));
    if (panel.menu.extra !== null) {
      shoots += 1;
      assert.equal(panel.menu.extra.label, "Shoot the Moon");
    }
  }
  assert.ok(shoots > 0, "Shoot the Moon was never offered");
});

/** The bid winner's swipe on `tile` trades it for `widow`, and a swipe on the widow takes the trade back. */
function checkTrade(table: MoonTable, tile: Tile, widow: Tile): void {
  assert.equal(swipeTrade(table, tile), tile);
  const traded = withTrade(table, tile);
  if (traded.game !== "moon") throw new Error("a Texas Moon table stays one");
  assert.equal(traded.widow, tile);
  assert.equal(traded.hand.length, table.hand.length);
  assert.ok(traded.hand.includes(widow) && !traded.hand.includes(tile));
  assert.equal(swipeTrade(table, widow), null, "a swipe on the widow takes the trade back");
  assert.equal(hud(table, null).widow, "WIDOW", "the widow spot reads Widow before a trade");
  assert.equal(hud(traded, null).widow, "DISCARD", "a tile swiped down reads Discard at once (John)");
}

/**
 * A player other than the bid winner, while the widow lies face down: they hold no widow tile, so nothing of it can be
 * drawn, and a swipe on any of their tiles, or on the face-down widow, trades nothing.
 */
function checkNoTrade(table: MoonTable): void {
  assert.equal(table.widow, null);
  for (const tile of [...table.hand, WIDOW_KEY]) assert.equal(swipeTrade(table, tile), undefined);
}

test("the bid winner's swipe trades a tile for the widow and back; nobody else's swipe trades anything", () => {
  let trades = 0;
  let watched = 0;
  for (const table of tables(6)) {
    if (table.phase !== "widow") continue;
    const bidder = table.high?.seat === table.seat;
    assert.equal(panelOf(table, null, true)?.kind, bidder ? "widow" : undefined);
    if (!bidder) {
      checkNoTrade(table);
      watched += 1;
      continue;
    }
    const widow = table.widow;
    if (widow === null) throw new Error("the bid winner sees the widow while choosing");
    for (const tile of table.hand) checkTrade(table, tile, widow);
    trades += table.hand.length;
  }
  assert.ok(trades > 0 && watched > 0, `trades ${trades}, others watching ${watched}`);
});

test("the hand's end names the outcome and shows each player's points and score, good for the side that came out ahead", () => {
  const titles = new Set<string>();
  for (const table of tables(8)) {
    const panel = panelOf(table, null, true);
    if (panel?.kind !== "handEnd") continue;
    const { end } = panel;
    titles.add(end.title);
    assert.equal(end.totals, "Score");
    assert.deepEqual(
      end.sides.map((s) => s.name),
      SEATS.map((seat) => (seat === table.seat ? "You" : `P${seat + 1}`)),
    );
    assert.deepEqual(
      end.sides.map((s) => s.total),
      SEATS.map((seat) => atSeat(table.scores, seat)),
    );
    const result = table.result;
    if (result === null) {
      assert.equal(end.title, "Everyone passed");
      continue;
    }
    // Your own bid as yours; another's as theirs, by name (John, 2026-12-13).
    const who = result.bidder === table.seat ? null : `P${result.bidder + 1}`;
    const expected = moonOutcome(result.bid.shoot, result.made, who);
    assert.equal(end.title, expected);
    assert.equal(end.good, (result.bidder === table.seat) === result.made);
    SEATS.forEach((seat) => {
      const side = end.sides[seat];
      const points = atSeat(result.scored, seat);
      assert.equal(side?.points, points > 0 ? `+${points}` : String(points));
    });
  }
  const said = [...titles];
  assert.ok(said.some((t) => t.endsWith("made their bid")) && said.some((t) => t.endsWith("was set!")), said.join());
});

/**
 * The bid winner's line: the bid and the tricks taken, those of the hand's result once it is scored (a lay-down
 * claims tricks it never plays); nobody's line says anything until a bid wins.
 */
function checkLines(table: MoonTable, shown: Hud): void {
  const high = table.high;
  if (table.phase === "bidding" || high === null || high.bid === null) {
    assert.ok(shown.scores.every((s) => s.line === ""));
    return;
  }
  const bid = high.bid.shoot ? "Shoot" : `Bid ${high.bid.tricks}`;
  const tricks = table.result === null ? "\\d" : String(atSeat(table.result.tricks, high.seat));
  assert.match(shown.scores[high.seat]?.line ?? "", new RegExp(`^${bid} · ${tricks} tricks?$`));
}

/** Whether this seat is told the bid winner is looking at the widow: everyone but the bid winner, while they look. */
function watchesWidow(table: MoonTable): boolean {
  return table.phase === "widow" && table.high !== null && table.high.seat !== table.seat;
}

test("the boxes show each player's score and, once a bid wins, the bid and the tricks; the widow's caption and note", () => {
  let notes = 0;
  for (const table of tables(4)) {
    const shown = hud(table, null);
    assert.deepEqual(
      shown.scores.map((s) => [s.side, s.points, s.marks]),
      SEATS.map((seat) => [seat, atSeat(table.scores, seat), null]),
    );
    assert.equal(shown.widow, table.widowShown ? "DISCARD" : "WIDOW");
    checkLines(table, shown);
    if (table.phase === "widow")
      assert.equal(shown.note, watchesWidow(table) ? `P${(table.high?.seat ?? 0) + 1} is looking at the widow` : null);
    if (watchesWidow(table)) notes += 1;
  }
  assert.ok(notes > 0);
});

test("every bid lies in its seat's cutout while bidding; from the widow on only the bid that won stays (R-027)", () => {
  let kept = 0;
  for (const table of tables(4)) {
    const labels = hud(table, null).labels;
    const shown = labels.filter((label) => label !== null);
    if (table.phase === "bidding") {
      assert.equal(shown.length, table.bids.length);
      continue;
    }
    const high = table.high;
    if (high === null || high.bid === null) {
      assert.equal(shown.length, 0, table.phase);
      continue;
    }
    const place = (high.seat - table.seat + SEATS.length) % SEATS.length;
    assert.deepEqual(shown, [{ text: high.bid.shoot ? "Shoot" : String(high.bid.tricks), kind: "high" }]);
    assert.notEqual(labels[place], null, `${table.phase}: the bid that won is not in its bidder's cutout`);
    if (table.phase === "play") kept += 1;
  }
  assert.ok(kept > 0, "no hand was played with the bid that won showing");
});

test("a Texas Moon bid's outcome is said for whoever reads it: good news only for its bidder (John)", () => {
  assert.equal(moonOutcome(false, true, null), "Bid made!");
  assert.equal(moonOutcome(false, false, null), "Set!");
  assert.equal(moonOutcome(true, true, null), "Shot the moon!");
  assert.equal(moonOutcome(true, false, null), "Moon shot failed!");
  assert.equal(moonOutcome(false, true, "P2"), "P2 made their bid");
  assert.equal(moonOutcome(false, false, "Ann"), "Ann was set!");
  assert.equal(moonOutcome(true, true, "P3"), "P3 shot the moon");
  assert.equal(moonOutcome(true, false, "P3"), "P3's moon shot failed!");
});
