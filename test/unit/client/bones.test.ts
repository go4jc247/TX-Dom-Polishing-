// The BONES drawer through every view of real games: all the set's tiles (28, or 36 in Tennessee 51) once each, laid
// out as in John's game (R-061), played tiles marked as they fall, your own tiles as yours, trumps as trumps, and
// nobody else's hand given away.

import assert from "node:assert/strict";
import { test } from "node:test";
import { seatsOf } from "../../../src/engine/seats.ts";
import type { Ruleset } from "../../../src/engine/t42/ruleset.ts";
import { T42 } from "../../../src/engine/t42/ruleset.ts";
import { TN51 } from "../../../src/engine/tn51/ruleset.ts";
import type { Tile } from "../../../src/engine/tiles.ts";
import { DOUBLE_SEVEN, DOUBLE_SIX, high, MOON_SET } from "../../../src/engine/tiles.ts";
import { view } from "../../../src/engine/t42/view.ts";
import type { Contract } from "../../../src/engine/core/contract.ts";
import { isTrump, trickWinner } from "../../../src/engine/core/contract.ts";
import {
  bonePlace,
  bones,
  bonesRows,
  drawerHeight,
  drawerIn,
  playedTiles,
  standingCell,
} from "../../../src/client/ui/bones.ts";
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

/** The game's set in John's triangle: the doubles on top, then each suit's row one shorter (7 or 8 rows in all). */
function checkGrid(table: Table, set: readonly Tile[]): void {
  const grid = bones(table);
  const rows = set === DOUBLE_SEVEN ? 8 : 7;
  assert.deepEqual(
    grid.map((row) => row.length),
    Array.from({ length: rows }, (_, i) => (i === 0 ? rows : rows - i)),
  );
  const contract = table.contract;
  assert.ok(
    grid.flat().every((b) => b.trump === (contract !== null && isTrump(b.tile, contract))),
    "trumps marked once trump is named, and only trumps",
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

test("each set's rows as in John's game: the doubles on top, highest first, then each suit's row (R-061)", () => {
  const rows = bonesRows(DOUBLE_SIX);
  assert.deepEqual(rows[0], ["66", "55", "44", "33", "22", "11", "00"]);
  assert.deepEqual(rows[1], ["65", "64", "63", "62", "61", "60"]);
  assert.deepEqual(rows[6], ["10"]);
  const lengths = (set: readonly Tile[]): number[] => bonesRows(set).map((row) => row.length);
  assert.deepEqual(lengths(DOUBLE_SEVEN), [8, 7, 6, 5, 4, 3, 2, 1]);
  // Texas Moon: no blanks but the double blank, so every suit's row is one shorter and the last is empty.
  assert.deepEqual(lengths(MOON_SET), [7, 5, 4, 3, 2, 1, 0]);
  for (const set of [DOUBLE_SIX, DOUBLE_SEVEN, MOON_SET]) {
    const top = Math.max(...set.map(high));
    assert.deepEqual(bonesRows(set).flat().sort(), [...set].sort());
    const places = new Set(set.map((t) => JSON.stringify(bonePlace(t, top))));
    assert.equal(places.size, set.length, "every tile in a place of its own");
  }
});

test("each suit reads highest to lowest as an L: its double, down its column, then right along its row (R-061)", () => {
  for (const pip of T42.pips) {
    const c: Contract = { kind: "pip", pip };
    const suit = DOUBLE_SIX.filter((t) => isTrump(t, c));
    const beats = (a: Tile, b: Tile): boolean =>
      trickWinner(
        [
          { seat: 1, tile: b },
          { seat: 0, tile: a },
        ],
        c,
      ).seat === 0;
    const byRank = [...suit].sort((a, b) => (beats(a, b) ? -1 : 1));
    const at = (t: Tile): { row: number; col: number } => bonePlace(t, 6);
    const down = suit.filter((t) => at(t).col === 6 - pip).sort((a, b) => at(a).row - at(b).row);
    const right = suit.filter((t) => at(t).col !== 6 - pip).sort((a, b) => at(a).col - at(b).col);
    assert.deepEqual([...down, ...right], byRank, `${pip}s as trump`);
    assert.ok(
      right.every((t) => at(t).row === 7 - pip),
      `the rest of the ${pip}s along one row`,
    );
  }
});

test("the double-seven drawer has eight rows: seven gaps, and cells an eighth of what is left", () => {
  for (const w of [232, 594]) {
    const cell = (w - 2 * (2 + 8) - 7 * 4) / 8;
    assert.ok(Math.abs(drawerHeight(w, 8) - (2 * (2 + 8) + 7 * 4 + (8 * cell) / 2)) < 1e-9, `${w}px wide`);
  }
});

test("over Tennessee 51's side block the standing tiles fill it: as big as fit its height or its width (John)", () => {
  // Its 2px border and 8px padding each side and the 4px gaps between its 8 rows or columns.
  const edges = 2 * (2 + 8) + 7 * 4;
  for (const box of [
    { x: 600, y: 4, w: 240, h: 382 },
    { x: 400, y: 4, w: 120, h: 382 },
  ]) {
    const cell = standingCell(box, 8);
    assert.ok(edges + 8 * cell <= box.w + 1e-9 && edges + 16 * cell <= box.h + 1e-9, `${box.w}x${box.h}: too big`);
    assert.ok(Math.abs(edges + 8 * cell - box.w) < 1e-9 || Math.abs(edges + 16 * cell - box.h) < 1e-9, "not as big");
  }
});
