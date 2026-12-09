// The checks every table shape's layout gets (layout.test.ts for Texas 42's cross, hex.test.ts for Tennessee 51's
// hexagon): the screens it is laid out on, the fixed parts inside the safe area and apart, every tile of a seat's table
// inside the safe area and covering nothing (taken as the turned shapes they are), and no bid label on a tag. With a
// game's own side panel (Tennessee 51 sideways, John 2026-12-09) the buttons and the tiles keep to the screen instead:
// the menu sits in its corner, BONES and the sound button in a notch's margin, the rows spread into it, your hand
// rests on the bottom edge, and your partner's row lies half off the top.

import assert from "node:assert/strict";
import type { Board, Box, Geometry, Point } from "../../../src/client/ui/layout/frame.ts";
import { layout, tagBox, TILE_H, TILE_W } from "../../../src/client/ui/layout/frame.ts";
import type { Polygon } from "../../../src/client/ui/layout/polygons.ts";
import { bounds, boxCorners, near, turnedBox } from "../../../src/client/ui/layout/polygons.ts";
import { sprites } from "../../../src/client/ui/sprites.ts";
import type { Table } from "../../../src/client/ui/table.ts";
import { inside, overlap } from "./boxes.ts";
import type { SCREENS } from "./phone.ts";
import { safeArea } from "./phone.ts";

/** A layout and the safe area it must keep to. */
export interface Screen {
  readonly g: Geometry;
  readonly safe: Box;
}

export function screensFor(board: Board, list: typeof SCREENS): Screen[] {
  return list.map(([w, h, insets]) => ({ g: layout(w, h, insets, board), safe: safeArea(w, h, insets) }));
}

/** The fixed parts of the screen, which no tile may cover and which may not cover each other. */
export function fixedParts(g: Geometry): Box[] {
  const sound = g.sound === null ? [] : [g.sound];
  return [g.menu, g.bones, ...sound, g.scores, g.history.box, g.lead, g.trump, ...g.tags.map((t) => tagBox(t))];
}

/** The whole screen. */
function screenOf(g: Geometry): Box {
  return { x: 0, y: 0, w: g.w, h: g.h };
}

/**
 * Where a fixed part must lie: the screen for the buttons beside a game's own side panel and its trump marker (by your
 * hand, on the bottom edge), else the safe area.
 */
function keepTo(g: Geometry, safe: Box, part: Box): Box {
  const button = part === g.menu || part === g.bones || part === g.sound || part === g.trump;
  return g.drawerStands && button ? screenOf(g) : safe;
}

/** Where a tile must lie: the safe area; beside a game's own side panel the screen, up to half a tile off its top. */
function tileRoom(g: Geometry, safe: Box, tile: Box): Box {
  return g.drawerStands ? { x: 0, y: -tile.h / 2, w: g.w, h: g.h + tile.h / 2 } : safe;
}

/** A tile's shape, turned as it lies. */
export function tileShape(p: Point, rot: number, scale: number): Polygon {
  return turnedBox(p, TILE_W * scale, TILE_H * scale, rot);
}

/** No two shapes overlap (touching is allowed, within a hundredth of a pixel). */
export function assertApart(shapes: readonly Polygon[], label: string): void {
  const boxes = shapes.map(bounds);
  shapes.forEach((a, i) =>
    shapes.slice(i + 1).forEach((b, k) => {
      const j = i + 1 + k;
      // Only shapes whose upright boxes overlap are looked at closely.
      const close = overlap(boxes[i] ?? bounds(a), boxes[j] ?? bounds(b));
      assert.ok(!close || !near(a, b, -0.01), `${label}: ${i} and ${j} overlap`);
    }),
  );
}

export function assertFixedPartsFit({ g, safe }: Screen): void {
  const label = `${g.w}x${g.h}`;
  const parts = fixedParts(g);
  for (const part of parts)
    assert.ok(inside(part, keepTo(g, safe, part)), `${label}: ${JSON.stringify(part)} is off the safe area`);
  assertApart(parts.map(boxCorners), label);
}

/** One seat's table on every screen: its tiles are on the safe area and nothing covers anything else. */
export function assertTableFits(table: Table, screens: readonly Screen[], label: string): void {
  const taken = new Set<string>(table.tricks.flatMap((t) => t.plays.map((p) => p.tile)));
  for (const { g, safe } of screens) {
    const where = `${label}, ${g.w}x${g.h}`;
    const all = sprites(table, g).filter((s) => !taken.has(s.key));
    for (const s of all) {
      const box = bounds(tileShape(s, s.rot, s.scale));
      assert.ok(inside(box, tileRoom(g, safe, box)), `${where}: a tile is off the safe area`);
    }
    // a lay-down's claimed tiles grow on purpose over the others (John), so only the rest must lie apart
    const shapes = all.filter((s) => s.claimed !== true).map((s) => tileShape(s, s.rot, s.scale));
    assertApart([...partsUnder(table, g).map(boxCorners), ...shapes], where);
  }
}

/**
 * The fixed parts the tiles must keep off: all of them, but a seat's tag once its row has come down into view over it
 * (your partner's, sideways in Tennessee 51, John 2026-12-09).
 */
function partsUnder(table: Table, g: Geometry): Box[] {
  const anyShown = table.shown.some((hand) => hand !== null);
  const tags = g.tags.filter((_, p) => !anyShown || g.shownRows[p] === g.rows[p]).map((t) => tagBox(t));
  return [...fixedParts(g).slice(0, -g.tags.length), ...tags];
}

export function assertCutoutsClearOfTags(g: Geometry, label: string): void {
  const tags = g.tags.map((t) => tagBox(t));
  for (const box of g.cutouts) for (const tag of tags) assert.ok(!overlap(box, tag), `${label}: a cutout covers a tag`);
}
