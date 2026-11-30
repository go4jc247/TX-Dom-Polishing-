// The frame round every game's table: one entry per place for the game's seats (four for Texas 42's cross), a history
// slot per trick with a cell per seat, the BONES drawer sized for the set's rows, and a table shape's places passed
// through as it gives them, so a six-place hexagon or a three-place cross fits the same frame.

import assert from "node:assert/strict";
import { test } from "node:test";
import { boardOf, drawable } from "../../../src/client/ui/boards.ts";
import { drawerHeight } from "../../../src/client/ui/bones.ts";
import type { Board, Frame, Insets, TablePart } from "../../../src/client/ui/layout/frame.ts";
import { atPlace, historyCell, labelBox, layout, TILE_W } from "../../../src/client/ui/layout/frame.ts";

const NOTCH: Insets = { top: 47, right: 0, bottom: 34, left: 0 };
const NOTCH_SIDEWAYS: Insets = { top: 0, right: 47, bottom: 21, left: 47 };
const SIZES = [
  [390, 844, NOTCH],
  [844, 390, NOTCH_SIDEWAYS],
] as const;

test("Texas 42's board: four places, seven tricks, seven BONES rows, laid out as the cross", () => {
  const board = boardOf("t42");
  assert.deepEqual([board.places, board.tricks, board.bonesRows], [4, 7, 7]);
  for (const [w, h, insets] of SIZES) {
    const g = layout(w, h, insets, board);
    for (const perPlace of [g.rows, g.spots, g.tags, g.labels]) assert.equal(perPlace.length, 4, `${w}x${h}`);
    assert.deepEqual([g.history.slots, g.history.cells], [7, 4]);
    assert.deepEqual(
      g.rows.map((row) => row.rot),
      [0, 270, 180, 90],
      "you, left, partner, right",
    );
  }
});

test("a game with no table shape yet (Tennessee 51 before its screen) is refused, not drawn as a cross", () => {
  assert.throws(() => boardOf("tn51"), /no table layout for tn51/);
  assert.equal(drawable("tn51"), false, "the screen skips its frames instead of laying it out");
  assert.equal(drawable("t42"), true);
});

test("atPlace gives a place's entry and refuses a place beyond the table", () => {
  assert.equal(atPlace(["a", "b", "c"], 2), "c");
  assert.throws(() => atPlace(["a", "b", "c"], 3), RangeError);
});

/** A stand-in shape with `places` seats round a circle in the table, to see the frame carry any number of places. */
function ring(places: number): (frame: Frame) => TablePart {
  return (frame) => {
    const cx = frame.area.x + frame.area.w / 2;
    const cy = (frame.top + frame.handTop) / 2;
    const spots = Array.from({ length: places }, (_, p) => ({
      x: cx + 60 * Math.sin((2 * Math.PI * p) / places),
      y: cy + 60 * Math.cos((2 * Math.PI * p) / places),
    }));
    return {
      labels: spots.map((spot) => labelBox(spot)),
      rows: spots.map((spot, p) => (p === 0 ? frame.hand : { ...spot, dx: 0, dy: 0, rot: 0, scale: 0.3 })),
      spots,
      played: 0.3,
      tags: spots.map((spot) => ({ ...spot, minW: 40, maxW: 60, align: "middle" as const })),
      lead: { x: cx - 20, y: cy - 28, w: 40, h: 56 },
      trump: atPlace(frame.corners, 0)(40),
      trumpScale: 1,
    };
  };
}

test("the frame carries a shape's places: six seats, six tricks and eight BONES rows (a double-seven game)", () => {
  const board: Board = { places: 6, tricks: 6, bonesRows: 8, fit: ring(6) };
  for (const [w, h, insets] of SIZES) {
    const g = layout(w, h, insets, board);
    const label = `${w}x${h}`;
    for (const perPlace of [g.rows, g.spots, g.tags, g.labels]) assert.equal(perPlace.length, 6, label);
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
  const six = layout(390, 844, NOTCH, { places: 4, tricks: 6, bonesRows: 7, fit: ring(4) });
  const seven = layout(390, 844, NOTCH, boardOf("t42"));
  assert.ok(atPlace(six.rows, 0).scale * TILE_W >= atPlace(seven.rows, 0).scale * TILE_W);
});
