// Box helpers the layout and sprite tests share: whether boxes overlap or sit inside one another, and the box a
// sprite covers.

import assert from "node:assert/strict";
import type { Box } from "../../../src/client/ui/layout/frame.ts";
import { TILE_H, TILE_W } from "../../../src/client/ui/layout/frame.ts";
import type { Sprite } from "../../../src/client/ui/sprites.ts";

/** Boxes may touch: a hundredth of a pixel is allowed for rounding. */
const SLACK = 0.01;

export function overlap(a: Box, b: Box): boolean {
  return a.x + a.w > b.x + SLACK && b.x + b.w > a.x + SLACK && a.y + a.h > b.y + SLACK && b.y + b.h > a.y + SLACK;
}

export function inside(inner: Box, outer: Box): boolean {
  return (
    inner.x >= outer.x - SLACK &&
    inner.y >= outer.y - SLACK &&
    inner.x + inner.w <= outer.x + outer.w + SLACK &&
    inner.y + inner.h <= outer.y + outer.h + SLACK
  );
}

/** The box a tile covers: centred on its point, upright or lying flat. */
export function tileBox(x: number, y: number, rot: number, scale: number): Box {
  const across = rot % 180 === 0;
  const w = (across ? TILE_W : TILE_H) * scale;
  const h = (across ? TILE_H : TILE_W) * scale;
  return { x: x - w / 2, y: y - h / 2, w, h };
}

export function footprint(s: Sprite): Box {
  return tileBox(s.x, s.y, s.rot, s.scale);
}

export function assertNoOverlaps(boxes: readonly Box[], label: string): void {
  boxes.forEach((a, i) =>
    boxes.slice(i + 1).forEach((b, j) => assert.ok(!overlap(a, b), `${label}: ${i} and ${i + 1 + j} overlap`)),
  );
}
