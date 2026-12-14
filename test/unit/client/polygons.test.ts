// Convex shapes for seats at angles, against known answers: a box and a turned box's corners, the upright box round a
// shape, and whether two shapes come within a gap (apart, touching, overlapping, and the turned case where the upright
// boxes overlap but the shapes do not).

import assert from "node:assert/strict";
import { test } from "node:test";
import { acrossBand, bounds, boxCorners, near, turnedBox } from "../../../src/client/ui/layout/polygons.ts";
import type { Polygon } from "../../../src/client/ui/layout/polygons.ts";

const round = (shape: Polygon): number[][] =>
  shape.map((p) => [Math.round(p.x * 1000) / 1000, Math.round(p.y * 1000) / 1000]);

test("a box's corners go round it from the top left", () => {
  assert.deepEqual(round(boxCorners({ x: 1, y: 2, w: 3, h: 4 })), [
    [1, 2],
    [4, 2],
    [4, 6],
    [1, 6],
  ]);
});

test("a turned box: unturned it is the box; a quarter turn swaps width and height; 60 degrees tilts its long side", () => {
  const centre = { x: 10, y: 20 };
  assert.deepEqual(round(turnedBox(centre, 4, 2, 0)), round(boxCorners({ x: 8, y: 19, w: 4, h: 2 })));
  assert.deepEqual(bounds(turnedBox(centre, 4, 2, 90)), bounds(boxCorners({ x: 9, y: 18, w: 2, h: 4 })));
  const tilted = turnedBox(centre, 4, 0, 60);
  // A flat line 4 long turned 60 degrees clockwise runs from up-left to down-right of its centre (y grows downward).
  assert.deepEqual(round(tilted).slice(0, 2), [
    [9, 18.268],
    [11, 21.732],
  ]);
});

test("bounds is the smallest upright box round a shape", () => {
  const b = bounds(turnedBox({ x: 0, y: 0 }, 2, 2, 45));
  assert.ok(Math.abs(b.w - 2 * Math.SQRT2) < 1e-9 && Math.abs(b.h - 2 * Math.SQRT2) < 1e-9);
  assert.ok(Math.abs(b.x + Math.SQRT2) < 1e-9 && Math.abs(b.y + Math.SQRT2) < 1e-9);
});

test("near: boxes apart by more than the gap are not near; closer, touching or overlapping they are", () => {
  const a = boxCorners({ x: 0, y: 0, w: 10, h: 10 });
  const at = (x: number): Polygon => boxCorners({ x, y: 0, w: 10, h: 10 });
  assert.equal(near(a, at(17), 6), false, "7 apart, gap 6");
  assert.equal(near(a, at(16), 6), false, "exactly the gap apart is not nearer than it");
  assert.equal(near(a, at(15), 6), true, "5 apart, gap 6");
  assert.equal(near(a, at(10), 0), false, "touching is not overlapping");
  assert.equal(near(a, at(9), 0), true, "overlapping by 1");
  assert.equal(near(a, at(9.995), -0.01), false, "within the slack a negative gap allows");
});

test("near: two turned boxes whose upright boxes overlap but which are apart, found by a separating axis", () => {
  // Thin bars along the same diagonal, side by side: their upright boxes overlap, the bars do not.
  const one = turnedBox({ x: 0, y: 0 }, 20, 2, 45);
  const two = turnedBox({ x: 4, y: -4 }, 20, 2, 45);
  const [b1, b2] = [bounds(one), bounds(two)];
  assert.ok(b1.x < b2.x + b2.w && b2.x < b1.x + b1.w && b1.y < b2.y + b2.h && b2.y < b1.y + b1.h, "upright overlap");
  assert.equal(near(one, two, 0), false);
  assert.equal(near(one, two, 6), true, "the bars' edges are 3.66 apart, within a gap of 6");
  assert.equal(
    near(one, turnedBox({ x: 1, y: -1 }, 20, 2, 45), 0),
    true,
    "centres 1.41 apart, less than the bars' width of 2",
  );
});

test("acrossBand: how far a shape reaches across between two heights, cut where its edges cross them", () => {
  // A diamond round (0, 0), its corners 10 out: between heights 5 and 20 it reaches from -5 to 5.
  const diamond = turnedBox({ x: 0, y: 0 }, Math.SQRT2 * 10, Math.SQRT2 * 10, 45);
  const span = acrossBand(diamond, 5, 20);
  assert.ok(span !== null && Math.abs(span.left + 5) < 1e-9 && Math.abs(span.right - 5) < 1e-9, JSON.stringify(span));
  // Across its middle it reaches its corners; below it, nothing.
  const middle = acrossBand(diamond, -1, 1);
  assert.ok(middle !== null && Math.abs(middle.left + 10) < 1e-9 && Math.abs(middle.right - 10) < 1e-9);
  assert.equal(acrossBand(diamond, 11, 20), null);
  // A box wholly inside the band: its own sides.
  assert.deepEqual(acrossBand(boxCorners({ x: 2, y: 2, w: 4, h: 4 }), 0, 10), { left: 2, right: 6 });
});
