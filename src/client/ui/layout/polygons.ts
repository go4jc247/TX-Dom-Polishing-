// Convex shapes on the screen, for tables whose seats sit at angles (hex.ts): a box, or a box turned about its centre,
// as its corners, and whether two shapes come closer than a gap (by separating axes: two convex shapes are apart when
// their shadows on some edge's normal are apart).

import type { Box, Point, Row } from "./frame.ts";
import { rowLength, TILE_H } from "./frame.ts";

/** A convex shape's corners, in order round it. */
export type Polygon = readonly Point[];

export function boxCorners(box: Box): Polygon {
  return [
    { x: box.x, y: box.y },
    { x: box.x + box.w, y: box.y },
    { x: box.x + box.w, y: box.y + box.h },
    { x: box.x, y: box.y + box.h },
  ];
}

/** A box `w` wide and `h` tall centred on a point, turned `rot` degrees clockwise about it. */
export function turnedBox(centre: Point, w: number, h: number, rot: number): Polygon {
  const angle = (rot * Math.PI) / 180;
  const along = { x: Math.cos(angle), y: Math.sin(angle) };
  const across = { x: -along.y, y: along.x };
  const corner = (i: number, j: number): Point => ({
    x: centre.x + (i * w * along.x + j * h * across.x) / 2,
    y: centre.y + (i * w * along.y + j * h * across.y) / 2,
  });
  return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
}

/** The shape a row of a full hand of `tricks` tiles covers. */
export function rowShape(row: Row, tricks: number): Polygon {
  return turnedBox(row, rowLength(row.scale, tricks), TILE_H * row.scale, row.rot);
}

/** The smallest upright box round a shape. */
export function bounds(shape: Polygon): Box {
  const xs = shape.map((p) => p.x);
  const ys = shape.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** The normals of a shape's edges: the directions its shadow is taken along. */
function normals(shape: Polygon): Point[] {
  return shape.map((p, i) => {
    const next = shape[(i + 1) % shape.length] ?? p;
    return { x: p.y - next.y, y: next.x - p.x };
  });
}

/** The shape's shadow on a direction, as the least and greatest distances along it (in the direction's units). */
function shadow(shape: Polygon, axis: Point): { readonly low: number; readonly high: number } {
  const along = shape.map((p) => p.x * axis.x + p.y * axis.y);
  return { low: Math.min(...along), high: Math.max(...along) };
}

/** Whether two convex shapes come closer than `gap`: no edge normal of either keeps their shadows that far apart. */
export function near(a: Polygon, b: Polygon, gap: number): boolean {
  // Most pairs are far apart: their upright boxes show it without the edges' normals (the x and y axes separate too).
  const [ba, bb] = [bounds(a), bounds(b)];
  const boxesNear = ba.x < bb.x + bb.w + gap && bb.x < ba.x + ba.w + gap && ba.y < bb.y + bb.h + gap;
  if (!boxesNear || bb.y >= ba.y + ba.h + gap) return false;
  return [...normals(a), ...normals(b)].every((axis) => {
    const length = Math.hypot(axis.x, axis.y);
    if (length === 0) return true;
    const unit = { x: axis.x / length, y: axis.y / length };
    const sa = shadow(a, unit);
    const sb = shadow(b, unit);
    return sa.low < sb.high + gap && sb.low < sa.high + gap;
  });
}
