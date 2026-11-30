// The BONES drawer through every view of real games: all the set's tiles (28, or 36 in Tennessee 51) once each, in their row and column, played tiles
// marked as they fall, your own tiles as yours, and nobody else's hand given away.

import assert from "node:assert/strict";
import { test } from "node:test";
import { seatsOf } from "../../../src/engine/seats.ts";
import type { Ruleset } from "../../../src/engine/t42/ruleset.ts";
import { T42 } from "../../../src/engine/t42/ruleset.ts";
import { TN51 } from "../../../src/engine/tn51/ruleset.ts";
import type { Tile } from "../../../src/engine/tiles.ts";
import { DOUBLE_SEVEN, DOUBLE_SIX, high, low, MOON_SET } from "../../../src/engine/tiles.ts";
import { view } from "../../../src/engine/t42/view.ts";
import { bones, bonesRows, drawerHeight, drawerIn, playedTiles } from "../../../src/client/ui/bones.ts";
import type { Table } from "../../../src/client/ui/table.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { randomGame } from "./games.ts";

/** Every seat's view of real games of `ruleset`. */
function* tables(ruleset: Ruleset): Generator<Table> {
  for (let n = 1; n <= 8; n += 1) {
    for (const move of randomGame(n, ruleset)) {
      for (const seat of seatsOf(ruleset.seatRing)) yield fromView(view(move.after, seat));
    }
  }
}

/** The game's set in its triangle: a row per high end, 7 rows of double-six or 8 of double-seven. */
function checkGrid(table: Table, set: readonly Tile[]): void {
  const grid = bones(table);
  const rows = set === DOUBLE_SEVEN ? 8 : 7;
  assert.deepEqual(
    grid.map((row) => row.length),
    Array.from({ length: rows }, (_, i) => i + 1),
  );
  const places = grid.flatMap((row, hi) => row.map((b, lo) => [high(b.tile) - hi, low(b.tile) - lo]));
  assert.ok(
    places.every(([dh, dl]) => dh === 0 && dl === 0),
    "a tile sits outside its row and column",
  );
  assert.deepEqual(
    grid
      .flat()
      .map((b) => b.tile)
      .sort(),
    [...set].sort(),
  );
}

function checkStates(table: Table): void {
  const all = bones(table).flat();
  const played = playedTiles(table);
  // A Nello trick has fewer plays: the bidder's team-mates (and in Tennessee 51 an opponent) sit out.
  const plays = table.tricks.reduce((sum, t) => sum + t.plays.length, table.trick.length);
  assert.equal(played.size, plays);
  const expected = (t: Tile): string => {
    if (played.has(t)) return "played";
    return table.hand.includes(t) ? "yours" : "out";
  };
  assert.deepEqual(
    all.map((b) => b.state),
    all.map((b) => expected(b.tile)),
  );
  assert.equal(all.filter((b) => b.state === "yours").length, table.hand.length);
}

test("every view of real games: 28 tiles in a triangle, each played, yours or out", () => {
  for (const table of tables(T42)) {
    checkGrid(table, DOUBLE_SIX);
    checkStates(table);
  }
});

test("every view of Tennessee 51 games: 36 tiles in eight rows, each played, yours or out", () => {
  for (const table of tables(TN51)) {
    checkGrid(table, DOUBLE_SEVEN);
    checkStates(table);
  }
});

test("the biggest eight-row drawer in a sideways room fills its height (R-022)", () => {
  const room = { x: 55, y: 42, w: 734, h: 319 };
  const drawer = drawerIn(room, 8);
  assert.ok(Math.abs(drawer.h - 319) < 1e-9 && drawer.w <= 734, JSON.stringify(drawer));
  assert.ok(Math.abs(drawer.x + drawer.w - 789) < 1e-9, "its right edge at the room's");
  assert.equal(drawerHeight(drawer.w, 8), drawer.h, "its cells are 2:1, as bits.css lays them out");
});

test("the drawer's height follows its width as bits.css lays it out: 2:1 cells, seven rows, its edges and gaps", () => {
  // 2px border and 8px padding each side, six 4px gaps, and seven rows of cells half as tall as they are wide.
  for (const w of [232, 300, 594, 1248]) {
    const cell = (w - 2 * (2 + 8) - 6 * 4) / 7;
    assert.ok(Math.abs(drawerHeight(w, 7) - (2 * (2 + 8) + 6 * 4 + (7 * cell) / 2)) < 1e-9, `${w}px wide`);
  }
});

test("the biggest drawer in a room fills its height where it is wide enough, or else its width, from its right", () => {
  const tall = drawerIn({ x: 55, y: 42, w: 734, h: 319 }, 7);
  assert.ok(Math.abs(tall.h - 319) < 1e-9 && tall.w <= 734, JSON.stringify(tall));
  assert.ok(Math.abs(tall.x + tall.w - 789) < 1e-9 && tall.y === 42, JSON.stringify(tall));
  const wide = drawerIn({ x: 16, y: 42, w: 1248, h: 742 }, 7);
  assert.ok(wide.w === 1248 && wide.x === 16 && wide.h < 742, JSON.stringify(wide));
});

test("each set's rows: a row per high end, low ends in order, every tile once", () => {
  const lengths = (set: readonly Tile[]): number[] => bonesRows(set).map((row) => row.length);
  assert.deepEqual(lengths(DOUBLE_SIX), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(lengths(DOUBLE_SEVEN), [1, 2, 3, 4, 5, 6, 7, 8]);
  // Texas Moon: no blanks but the double blank, so every row from the ones up is one shorter.
  assert.deepEqual(lengths(MOON_SET), [1, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(bonesRows(MOON_SET)[0], ["00"]);
  for (const set of [DOUBLE_SIX, DOUBLE_SEVEN, MOON_SET]) {
    const rows = bonesRows(set);
    assert.deepEqual(rows.flat(), [...set]);
    assert.ok(rows.every((row, hi) => row.every((t) => high(t) === hi)));
    assert.ok(rows.every((row) => row.every((t, i) => i === 0 || low(t) > low(row[i - 1] ?? t))));
  }
});

test("the double-seven drawer has eight rows: seven gaps, and cells an eighth of what is left", () => {
  for (const w of [232, 594]) {
    const cell = (w - 2 * (2 + 8) - 7 * 4) / 8;
    assert.ok(Math.abs(drawerHeight(w, 8) - (2 * (2 + 8) + 7 * 4 + (8 * cell) / 2)) < 1e-9, `${w}px wide`);
  }
});
