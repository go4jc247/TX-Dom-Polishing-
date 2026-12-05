// The game's watermark on the felt: a square centred on the felt, a share of its shorter side, and a logo's box
// inside it keeping the logo's shape.

import assert from "node:assert/strict";
import { test } from "node:test";
import { contained, MARK_OPACITY, markBox } from "../../../src/client/ui/table-mark.ts";

test("the watermark is a square centred on the felt, under two thirds of its shorter side", () => {
  for (const felt of [
    { x: 10, y: 160, w: 370, h: 420 },
    { x: 20, y: 10, w: 520, h: 300 },
  ]) {
    const box = markBox(felt);
    assert.equal(box.w, box.h);
    assert.ok(box.w <= Math.min(felt.w, felt.h) * 0.67);
    assert.ok(box.w >= Math.min(felt.w, felt.h) * 0.5);
    assert.ok(Math.abs(box.x + box.w / 2 - (felt.x + felt.w / 2)) < 1e-9);
    assert.ok(Math.abs(box.y + box.h / 2 - (felt.y + felt.h / 2)) < 1e-9);
  }
  assert.deepEqual(markBox({ x: 0, y: 0, w: 0, h: 50 }), { x: 0, y: 25, w: 0, h: 0 });
});

test("a logo fills the watermark's square keeping its shape, centred", () => {
  const square = { x: 0, y: 0, w: 200, h: 200 };
  assert.deepEqual(contained(square, 2), { x: 0, y: 50, w: 200, h: 100 });
  assert.deepEqual(contained(square, 0.5), { x: 50, y: 0, w: 100, h: 200 });
  assert.deepEqual(contained(square, 1), square);
  assert.deepEqual(contained(square, 0), square);
});

test("the watermark is faint", () => {
  assert.ok(MARK_OPACITY > 0 && MARK_OPACITY <= 0.2);
});
