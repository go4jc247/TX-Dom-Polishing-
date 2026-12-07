// The checks every table shape's layout gets (layout.test.ts for Texas 42's cross, hex.test.ts for Tennessee 51's
// hexagon): the screens it is laid out on, the fixed parts inside the safe area and apart, every tile of a seat's table
// inside the safe area and covering nothing (taken as the turned shapes they are), and no bid label on a tag.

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
  return [g.menu, g.bones, g.scores, g.history.box, g.lead, g.trump, ...g.tags.map((t) => tagBox(t))];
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
  for (const part of parts) assert.ok(inside(part, safe), `${label}: ${JSON.stringify(part)} is off the safe area`);
  assertApart(parts.map(boxCorners), label);
}

/** One seat's table on every screen: its tiles are on the safe area and nothing covers anything else. */
export function assertTableFits(table: Table, screens: readonly Screen[], label: string): void {
  const taken = new Set<string>(table.tricks.flatMap((t) => t.plays.map((p) => p.tile)));
  for (const { g, safe } of screens) {
    const where = `${label}, ${g.w}x${g.h}`;
    const all = sprites(table, g).filter((s) => !taken.has(s.key));
    for (const s of all)
      assert.ok(inside(bounds(tileShape(s, s.rot, s.scale)), safe), `${where}: a tile is off the safe area`);
    // a lay-down's claimed tiles grow on purpose over the others (John), so only the rest must lie apart
    const shapes = all.filter((s) => s.claimed !== true).map((s) => tileShape(s, s.rot, s.scale));
    assertApart([...fixedParts(g).map(boxCorners), ...shapes], where);
  }
}

export function assertCutoutsClearOfTags(g: Geometry, label: string): void {
  const tags = g.tags.map((t) => tagBox(t));
  for (const box of g.cutouts) for (const tag of tags) assert.ok(!overlap(box, tag), `${label}: a cutout covers a tag`);
}
