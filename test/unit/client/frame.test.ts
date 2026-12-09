// The frame round every game's table: one entry per place for the game's seats (four for Texas 42's cross), a history
// slot per trick with a cell per seat, the BONES drawer sized for the set's rows, and a table shape's places passed
// through as it gives them, so a six-place hexagon or a three-place cross fits the same frame.

import assert from "node:assert/strict";
import { test } from "node:test";
import { boardOf } from "../../../src/client/ui/boards.ts";
import { drawerHeight } from "../../../src/client/ui/bones.ts";
import { atPlace, historyCell, layout, TILE_W } from "../../../src/client/ui/layout/frame.ts";
import { teamsTop } from "../../../src/client/ui/layout/panel.ts";
import { NOTCH, NOTCH_SIDEWAYS, ring, TN51_BOARD } from "./phone.ts";

const SIZES = [
  [390, 844, NOTCH],
  [844, 390, NOTCH_SIDEWAYS],
] as const;

test("Texas 42's board: four places, seven tricks, seven BONES rows, laid out as the cross", () => {
  const board = boardOf("t42");
  assert.deepEqual([board.places, board.tricks, board.bonesRows], [4, 7, 7]);
  for (const [w, h, insets] of SIZES) {
    const g = layout(w, h, insets, board);
    for (const perPlace of [g.rows, g.spots, g.tags, g.cutouts]) assert.equal(perPlace.length, 4, `${w}x${h}`);
    assert.deepEqual([g.history.slots, g.history.cells], [7, 4]);
    assert.deepEqual(
      g.rows.map((row) => row.rot),
      [0, 270, 180, 90],
      "you, left, partner, right",
    );
  }
});

test("Tennessee 51's board: six places, six tricks, eight BONES rows, laid out as the hexagon; both games draw", () => {
  const board = boardOf("tn51");
  assert.deepEqual([board.places, board.tricks, board.bonesRows], [6, 6, 8]);
  for (const [w, h, insets] of SIZES) {
    const g = layout(w, h, insets, board);
    assert.deepEqual(
      g.rows.map((row) => row.rot),
      [0, 60, 120, 180, 240, 300],
      `${w}x${h}: you, lower left, upper left, top, upper right, lower right, each facing the middle`,
    );
  }
});

test("atPlace gives a place's entry and refuses a place beyond the table", () => {
  assert.equal(atPlace(["a", "b", "c"], 2), "c");
  assert.throws(() => atPlace(["a", "b", "c"], 3), RangeError);
});

test("the frame carries a shape's places: six seats, six tricks and eight BONES rows (a double-seven game)", () => {
  for (const [w, h, insets] of SIZES) {
    const g = layout(w, h, insets, TN51_BOARD);
    const label = `${w}x${h}`;
    for (const perPlace of [g.rows, g.spots, g.tags, g.cutouts]) assert.equal(perPlace.length, 6, label);
    assert.deepEqual([g.history.slots, g.history.cells], [6, 6], label);
    const hand = atPlace(g.rows, 0);
    assert.ok(
      Math.abs(hand.y - (112 / 2) * hand.scale - (g.table.y + g.table.h)) < 1e-9,
      `${label}: the table ends at your hand`,
    );
    const cells = new Set<string>();
    for (const team of [0, 1] as const)
      for (let k = 0; k < 3; k += 1)
        for (let place = 0; place < 6; place += 1) {
          const p = historyCell(g.history, team, k, place);
          cells.add(`${Math.round(p.x)},${Math.round(p.y)}`);
          const { box } = g.history;
          assert.ok(p.x > box.x && p.x < box.x + box.w && p.y > box.y && p.y < box.y + box.h, `${label}: cell off`);
        }
    assert.equal(cells.size, 36, `${label}: every cell its own`);
    if (!g.sideways) assert.ok(Math.abs(g.drawer.h - drawerHeight(g.drawer.w, 8)) < 1e-9, label);
    assert.ok(g.bidRooms.length > 0, label);
  }
});

test("the hand holds a full hand of the game's tricks: six tiles fit wider than seven", () => {
  const six = layout(390, 844, NOTCH, {
    places: 4,
    tricks: 6,
    bonesRows: 7,
    fit: ring(4),
    historyShare: null,
    arrange: teamsTop,
    side: null,
  });
  const seven = layout(390, 844, NOTCH, boardOf("t42"));
  assert.ok(atPlace(six.rows, 0).scale * TILE_W > atPlace(seven.rows, 0).scale * TILE_W);
});
