// The home screen's living sunburst (G1): John's slices for a seed, the fade toward 6 o'clock, and the wedges at a
// moment (slices that reach from under half way to past the screen's edge, faint, and none pointing straight down).

import assert from "node:assert/strict";
import { test } from "node:test";
import { downFade, slicesFor, wedgesAt } from "../../../src/client/ui/burst.ts";

const SIZE = { x: 390, y: 844 };
const CENTRE = { x: 195, y: 260 };

test("a seed always gives the same slices, 6-15 degrees wide, apart and inside the circle", () => {
  const slices = slicesFor(7);
  assert.deepEqual(slicesFor(7), slices);
  assert.notDeepEqual(slicesFor(42), slices);
  assert.ok(slices.length >= 15, `only ${slices.length} slices`);
  let end = 0;
  for (const slice of slices) {
    assert.ok(slice.width >= 6 && slice.width <= 15);
    assert.ok(slice.start >= end, "slices don't overlap");
    end = slice.start + slice.width;
    assert.ok(slice.alpha > 0 && slice.alpha <= 0.33);
  }
  assert.ok(end <= 360);
});

test("slices fade out toward 6 o'clock and show fully from about 8 round to 4 o'clock", () => {
  assert.equal(downFade(0), 1);
  assert.equal(downFade(90), 1);
  assert.equal(downFade(270), 1);
  assert.equal(downFade(-90), 1);
  assert.ok(Math.abs(downFade(180) - 0.08) < 1e-9);
  assert.ok(downFade(150) > downFade(170));
  assert.ok(Math.abs(downFade(150) - downFade(210)) < 1e-9, "the fade is even on both sides");
});

test("each wedge is faint, and reaches from under half way to past the screen's edge in its direction", () => {
  const slices = slicesFor(7);
  const far = Math.hypot(SIZE.x - CENTRE.x, SIZE.y - CENTRE.y);
  for (const seconds of [0, 3.5, 17, 61, 240]) {
    const wedges = wedgesAt(slices, seconds, CENTRE, SIZE);
    assert.ok(wedges.length > 0);
    for (const wedge of wedges) {
      assert.ok(wedge.alpha > 0 && wedge.alpha < 0.35);
      assert.ok(wedge.to > wedge.from);
      assert.ok(wedge.reach >= 40 * 0.4 && wedge.reach <= far * 1.35 + 1e-9);
    }
  }
});

test("it moves: the same slices give other wedges a moment later", () => {
  const slices = slicesFor(7);
  assert.notDeepEqual(wedgesAt(slices, 0, CENTRE, SIZE), wedgesAt(slices, 1, CENTRE, SIZE));
  assert.deepEqual(wedgesAt(slices, 5, CENTRE, SIZE), wedgesAt(slices, 5, CENTRE, SIZE));
});
