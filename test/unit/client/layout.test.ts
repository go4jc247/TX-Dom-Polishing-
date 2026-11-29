// The table's layout on phone and tablet sizes, upright and sideways, through real games: every tile, tag and box is
// on screen, inside the safe area, and nothing covers anything else. The trick history keeps every split of tricks in
// its box, and the open middle never covers your hand or the boxes round the top.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Team } from "../../../src/engine/seats.ts";
import { SEATS } from "../../../src/engine/seats.ts";
import { view } from "../../../src/engine/t42/view.ts";
import type { Box, Geometry, Insets, Place } from "../../../src/client/ui/layout.ts";
import { historyCell, layout, TAG_H, TILE_W, tileInRow } from "../../../src/client/ui/layout.ts";
import { sprites } from "../../../src/client/ui/sprites.ts";
import type { Table } from "../../../src/client/ui/table.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { assertNoOverlaps, footprint, inside, overlap, tileBox } from "./boxes.ts";
import { randomGame } from "./games.ts";

const NOTCH: Insets = { top: 47, right: 0, bottom: 34, left: 0 };
const NOTCH_SIDEWAYS: Insets = { top: 0, right: 47, bottom: 21, left: 47 };
const BAR: Insets = { top: 20, right: 0, bottom: 0, left: 0 };
const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

const SCREENS: readonly (readonly [number, number, Insets])[] = [
  [320, 568, BAR],
  [375, 667, BAR],
  [390, 844, NOTCH],
  [430, 932, NOTCH],
  [820, 1180, BAR],
  [568, 320, NONE],
  [667, 375, NONE],
  [844, 390, NOTCH_SIDEWAYS],
  [1180, 820, BAR],
];

const PLACES: readonly Place[] = [0, 1, 2, 3];

function safeArea(w: number, h: number, insets: Insets): Box {
  return { x: insets.left, y: insets.top, w: w - insets.left - insets.right, h: h - insets.top - insets.bottom };
}

/** The fixed parts of the screen, which no tile may cover and which may not cover each other. */
function fixed(g: Geometry): Box[] {
  const tags = g.tags.map((t, i) => {
    const w = g.tagWidths[i] ?? 0;
    return { x: t.x - w / 2, y: t.y - TAG_H / 2, w, h: TAG_H };
  });
  return [g.menu, g.bones, g.scores, g.history.box, g.lead, g.trump, ...tags];
}

const GEOMETRIES = SCREENS.map(([w, h, insets]) => ({ g: layout(w, h, insets), safe: safeArea(w, h, insets) }));

test("the fixed parts fit the safe area without covering each other, on every screen", () => {
  for (const { g, safe } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    const parts = fixed(g);
    for (const part of parts) assert.ok(inside(part, safe), `${label}: ${JSON.stringify(part)} is off the safe area`);
    assertNoOverlaps(parts, label);
    for (const width of g.tagWidths) assert.ok(width >= 44, `${label}: a tag only ${width}px wide`);
    assert.ok(g.played * TILE_W >= 16, `${label}: played tiles only ${g.played * TILE_W}px wide`);
  }
});

test("the open middle is on the safe area and clear of your full hand, the buttons, the scores and the history", () => {
  for (const { g, safe } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    const hand = g.rows[0];
    const tiles = Array.from({ length: 7 }, (_, i) => tileInRow(hand, i, 7));
    const handBoxes = tiles.map((p) => tileBox(p.x, p.y, hand.rot, hand.scale));
    assert.ok(inside(g.open, safe), `${label}: open is off the safe area`);
    for (const box of [...handBoxes, g.menu, g.bones, g.scores, g.history.box])
      assert.ok(!overlap(g.open, box), `${label}: open covers ${JSON.stringify(box)}`);
  }
});

/** One seat's table on every screen: its tiles are on the safe area and nothing covers anything else. */
function assertFits(table: Table, label: string): void {
  const taken = new Set<string>(table.tricks.flatMap((t) => t.plays.map((p) => p.tile)));
  for (const { g, safe } of GEOMETRIES) {
    const where = `${label}, ${g.w}x${g.h}`;
    const all = sprites(table, g);
    const boxes = all.filter((s) => !taken.has(s.key)).map(footprint);
    for (const box of boxes) assert.ok(inside(box, safe), `${where}: a tile is off the safe area`);
    assertNoOverlaps([...fixed(g), ...boxes], where);
  }
}

test("every tile of every move is on screen and covers nothing, on every screen and seat", () => {
  for (let n = 1; n <= 12; n += 1) {
    for (const { after } of randomGame(n)) {
      for (const seat of SEATS) assertFits(fromView(view(after, seat)), `game ${n}, seat ${seat}, ${after.phase}`);
    }
  }
});

/** The cells of `taken[team]` tricks for each team, lying flat at the history's scale. */
function cells(g: Geometry, taken: readonly [number, number]): { team: Team; k: number; box: Box }[] {
  const teams: readonly Team[] = [0, 1];
  return teams.flatMap((team) =>
    Array.from({ length: taken[team] }, (_, k) =>
      PLACES.map((place) => {
        const p = historyCell(g.history, team, k, place);
        return { team, k, box: tileBox(p.x, p.y, 90, g.history.scale) };
      }),
    ).flat(),
  );
}

/** Where a cell sits along the history: across upright, down sideways. */
function along(g: Geometry, box: Box): number {
  return g.history.upright ? box.x : box.y;
}

test("every split of seven tricks fits the history; team 1's start at the left or top, team 2's at the far end", () => {
  for (const { g } of GEOMETRIES) {
    for (let first = 0; first <= 7; first += 1) {
      const label = `${g.w}x${g.h}, ${first}-${7 - first}`;
      const all = cells(g, [first, 7 - first]);
      for (const { box } of all) assert.ok(inside(box, g.history.box), `${label}: a cell is out of the box`);
      assertNoOverlaps(
        all.map((c) => c.box),
        label,
      );
      const starts = all.map((c) => along(g, c.box));
      const firstOf = (team: Team): number =>
        along(g, all.find((c) => c.team === team && c.k === 0)?.box ?? g.history.box);
      if (first > 0) assert.equal(firstOf(0), Math.min(...starts), label);
      if (first < 7) assert.equal(firstOf(1), Math.max(...starts), label);
    }
  }
});
