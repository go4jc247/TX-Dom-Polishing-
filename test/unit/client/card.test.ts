// Where the choice card goes while a lay-down's "Why?" is open (John, 2026-12-07): up over the trick history, so the
// tiles in play stay in sight; upright from the history's top down to a gap above the played-tile spots, sideways the
// side panel's history. On every screen there is such a room, inside the safe area and clear of every played tile.

import assert from "node:assert/strict";
import { test } from "node:test";
import { barRoom, fitsAcross, raisedRoom, roomTaken } from "../../../src/client/screens/card.ts";
import type { Geometry } from "../../../src/client/ui/layout/frame.ts";
import { boxCorners, near, rowShape } from "../../../src/client/ui/layout/polygons.ts";
import { boardOf } from "../../../src/client/ui/boards.ts";
import { WHY_MAX_W, whyRoom } from "../../../src/client/screens/why-box.ts";
import { inside, overlap } from "./boxes.ts";
import { SCREENS, T42_BOARD, TN51_BOARD } from "./phone.ts";
import { screensFor } from "./table-checks.ts";

test("a raised card's room is on the screen and clear of the tiles in play, on every screen (John)", () => {
  for (const { g, safe } of [...screensFor(T42_BOARD, SCREENS), ...screensFor(TN51_BOARD, SCREENS)]) {
    const label = `${g.w}x${g.h}`;
    const room = raisedRoom(g);
    if (room === null) throw new Error(`${label}: no room to raise the card into`);
    assert.ok(inside(room, safe), `${label}: the raised card leaves the safe area`);
    for (const spot of g.cutouts)
      assert.ok(!overlap(room, spot), `${label}: the raised card covers a played tile's spot`);
  }
});

test("the Why box sits in the trick history's room, no wider than a readable line and centred (John)", () => {
  for (const { g } of [...screensFor(T42_BOARD, SCREENS), ...screensFor(TN51_BOARD, SCREENS)]) {
    const label = `${g.w}x${g.h}`;
    const room = raisedRoom(g);
    const box = whyRoom(g);
    if (room === null || box === null) throw new Error(`${label}: no room for the Why box`);
    assert.ok(inside(box, room), `${label}: the Why box leaves the history's room`);
    assert.ok(box.w <= WHY_MAX_W, `${label}: the Why box is too wide`);
    assert.ok(Math.abs(box.x + box.w / 2 - (room.x + room.w / 2)) < 0.5, `${label}: the Why box is off centre`);
  }
});

test("a card fits across only when no line is cut off, its scrolling body's included (Tennessee 51's hand end)", () => {
  assert.equal(fitsAcross([{ scrollWidth: 130, clientWidth: 130 }]), true);
  // The body clips its headline while the card itself looks wide enough: too narrow (the headline was cut off).
  assert.equal(
    fitsAcross([
      { scrollWidth: 130, clientWidth: 130 },
      { scrollWidth: 160, clientWidth: 110 },
    ]),
    false,
  );
});

test("a hand's end keeps clear of the hands only where it stays readable, else it takes the open middle (John)", () => {
  assert.equal(roomTaken("end", 1), true);
  // Tennessee 51 upright: between the slanted hands the card had to shrink to 0.6, too small to read.
  assert.equal(roomTaken("end", 0.6), false);
  assert.equal(roomTaken("end", null), false);
  assert.equal(roomTaken("bid", 0.6), true);
});

test("Texas Moon's lay-down bar has room between the trick and your hand at every size, sideways too (John)", () => {
  // The bar is 34px buttons with 6px padding over and under: the trick rises toward the widow where that's needed.
  for (const [i, { g }] of screensFor(boardOf("moon"), SCREENS).entries()) {
    const room = barRoom(g, 7);
    if (room === null) assert.fail(`screen ${i}: no room for the bar`);
    assert.ok(room.h >= 45, `screen ${i}: the bar's room is ${room.h}px high`);
    for (const cutout of g.cutouts) assert.ok(!overlap(room, cutout), `screen ${i}: the bar's room clears the trick`);
  }
});

/** The bar's room on one screen: high enough for one thin line, clear of the trick and the other seats' tiles. */
function assertBarRoom(g: Geometry, tricks: number, label: string): void {
  const room = barRoom(g, tricks);
  if (room === null) assert.fail(`${label}: no room for the bar`);
  assert.ok(room.h >= 34, `${label}: the bar's room is ${room.h}px high`);
  for (const cutout of g.cutouts) assert.ok(!overlap(room, cutout), `${label}: the bar's room covers the trick`);
  for (const seat of g.rows.slice(1))
    assert.ok(!near(boxCorners(room), rowShape(seat, tricks), 0), `${label}: the bar's room covers a seat's tiles`);
}

test("sideways, the lay-down bar may cover your tag but no tile, with room for one thin line in every game (John)", () => {
  // John, 2026-12-13: over your placeholder too, never over a domino; the centre moves up to make the room. The 4-inch
  // phone on its side (320 high) has no room under the trick: there the offer is a card, as before.
  for (const game of ["t42", "tn51", "moon"] as const) {
    const board = boardOf(game);
    const screens = screensFor(board, SCREENS).filter(({ g }) => g.sideways && g.h >= 375);
    for (const { g } of screens) assertBarRoom(g, board.tricks, `${game} ${g.w}x${g.h}`);
  }
});

test("sideways, a lay-down's reason may fill the side panel from top to bottom, clear of the table (John)", () => {
  for (const { g } of [...screensFor(T42_BOARD, SCREENS), ...screensFor(TN51_BOARD, SCREENS)]) {
    if (!g.sideways) continue;
    const room = raisedRoom(g);
    if (room === null) assert.fail(`${g.w}x${g.h}: no room`);
    assert.ok(room.h >= g.history.box.h, `${g.w}x${g.h}: the reason's room is shorter than the history`);
    assert.ok(room.x >= g.open.x + g.open.w, `${g.w}x${g.h}: the reason's room reaches over the table`);
  }
});

test("upright on a phone, the lay-down bar goes just over your hand, as wide as the other seats' rows let it (John)", () => {
  // John, 2026-12-13: "right on top of your dominoes ... It could be a little bit wider" (R-084). Texas Moon's has the
  // open middle's width; Tennessee 51's lower seats slant in beside your hand and leave it less.
  for (const game of ["t42", "tn51", "moon"] as const) {
    const board = boardOf(game);
    for (const { g } of screensFor(board, SCREENS).filter(({ g }) => !g.sideways && g.h < 1000 && g.w >= 375)) {
      const label = `${game} ${g.w}x${g.h}`;
      const room = barRoom(g, board.tricks);
      if (room === null) return assert.fail(label);
      assertBarRoom(g, board.tricks, label);
      assert.ok(Math.abs(room.y + room.h - (g.open.y + g.open.h - 6)) < 1e-9, `${label}: not just over your hand`);
      if (game === "moon" && g.w >= 390) assert.ok(room.w >= 300, `${label}: the bar's room only ${room.w}px wide`);
    }
  }
});
