// The home screen's living sunburst (G1): John's slices for a seed, the fade toward 6 o'clock, and the wedges at a
// moment (slices mostly at full stretch past the screen's edge, a few eased back to three quarters, faint, and none
// pointing straight down).

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  breathAt,
  dipAt,
  dipSeconds,
  downFade,
  grownAt,
  profileAt,
  slicesFor,
  wedgesAt,
} from "../../../src/client/ui/burst.ts";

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

test("each wedge is faint, and reaches from three quarters of its full stretch to past the screen's edge", () => {
  const slices = slicesFor(7);
  const far = Math.hypot(SIZE.x - CENTRE.x, SIZE.y - CENTRE.y);
  for (const seconds of [0, 3.5, 17, 61, 240]) {
    const wedges = wedgesAt(slices, seconds, CENTRE, SIZE);
    assert.ok(wedges.length > 0);
    for (const wedge of wedges) {
      assert.ok(wedge.alpha > 0 && wedge.alpha < 0.35);
      assert.ok(wedge.to > wedge.from);
      assert.ok(wedge.reach >= 40 * 1.15 * 0.75 - 1e-9 && wedge.reach <= far * 1.15 + 1e-9);
    }
  }
});

test("it moves: the same slices give other wedges a moment later", () => {
  const slices = slicesFor(7);
  assert.notDeepEqual(wedgesAt(slices, 0, CENTRE, SIZE), wedgesAt(slices, 1, CENTRE, SIZE));
  assert.deepEqual(wedgesAt(slices, 5, CENTRE, SIZE), wedgesAt(slices, 5, CENTRE, SIZE));
});

test("most slices are at full stretch at any moment; only a few dip, and none shrinks below three quarters", () => {
  const slices = slicesFor(7);
  let fewest = 1;
  let total = 0;
  let moments = 0;
  for (let seconds = 0; seconds < 600; seconds += 0.5) {
    const dips = slices.map((slice) => dipAt(slice, seconds));
    for (const dip of dips) assert.ok(dip >= 0 && dip <= 1);
    // Within 5% of full stretch: a dip under 0.2 pulls a slice back by under a quarter of the 25%.
    const full = dips.filter((dip) => dip < 0.2).length / slices.length;
    fewest = Math.min(fewest, full);
    total += full;
    moments += 1;
  }
  assert.ok(total / moments >= 0.75, `on average only ${Math.round((total / moments) * 100)}% were at full stretch`);
  assert.ok(fewest >= 0.5, `at worst only ${Math.round(fewest * 100)}% of the slices were at full stretch`);
});

test("every slice dips now and then, so the burst keeps a little life", () => {
  for (const slice of slicesFor(7)) {
    let deepest = 0;
    for (let seconds = 0; seconds < 180; seconds += 0.25) deepest = Math.max(deepest, dipAt(slice, seconds));
    assert.ok(deepest > 0.9, "a slice that never dips");
  }
});

test("each dip is slow: from leaving full stretch to being back takes 5 to 8 seconds", () => {
  for (const slice of slicesFor(7)) {
    const length = dipSeconds(slice);
    assert.ok(length >= 5 && length <= 8, `a dip of ${length} s`);
    // Measure one dip: find where it starts, then how long the slice stays out of full stretch.
    let start = 0;
    while (dipAt(slice, start) === 0 || dipAt(slice, start - 0.01) > 0) start += 0.01;
    let end = start;
    while (dipAt(slice, end) > 0) end += 0.01;
    assert.ok(Math.abs(end - start - length) < 0.05, `measured ${end - start} s against ${length} s`);
  }
});

test("about 30% of the slices breathe at a time, slowly and slightly: never below 80% of their brightness", () => {
  const slices = slicesFor(7);
  let total = 0;
  let moments = 0;
  for (let seconds = 0; seconds < 600; seconds += 0.5) {
    const breaths = slices.map((slice) => breathAt(slice, seconds));
    for (const breath of breaths) assert.ok(breath >= 0.8 - 1e-9 && breath <= 1);
    total += breaths.filter((breath) => breath < 1).length / slices.length;
    moments += 1;
  }
  const share = total / moments;
  assert.ok(share > 0.2 && share < 0.4, `${Math.round(share * 100)}% breathing on average`);
  for (const slice of slices) {
    // Slow: a tenth of a second never changes its brightness by more than half a percent.
    for (let seconds = 0; seconds < 60; seconds += 0.1) {
      assert.ok(Math.abs(breathAt(slice, seconds + 0.1) - breathAt(slice, seconds)) < 0.005);
    }
  }
});

test("bursting out: every slice grows from nothing at the centre to full reach within a second and a half", () => {
  const slices = slicesFor(7);
  for (const slice of slices) {
    assert.equal(grownAt(slice, 0) <= grownAt(slice, 0.5), true);
    assert.ok(grownAt(slice, 0.5) <= grownAt(slice, 1));
    assert.equal(grownAt(slice, 1.5), 1);
    assert.equal(grownAt(slice, Infinity), 1);
  }
  assert.ok(
    slices.some((slice) => grownAt(slice, 0) === 0),
    "some start at the centre",
  );
  // Just after it starts, the burst is small; by a second and a half it is the whole burst.
  const early = wedgesAt(slices, 0, CENTRE, SIZE, 0.1);
  const grown = wedgesAt(slices, 0, CENTRE, SIZE);
  const longest = (wedges: { reach: number }[]): number => Math.max(0, ...wedges.map((wedge) => wedge.reach));
  assert.ok(longest(early) < longest(grown) / 2);
  assert.deepEqual(wedgesAt(slices, 0, CENTRE, SIZE, 1.5), grown);
});

test("a slice shades smoothly across its width: nothing at its edges, brightest at its rise, and no steps", () => {
  for (const rise of [0.08, 0.2, 0.3]) {
    assert.equal(profileAt(rise, 0), 0);
    assert.equal(profileAt(rise, 1), 0);
    assert.ok(Math.abs(profileAt(rise, rise) - 1) < 1e-9);
    let last = 0;
    for (let share = 0.001; share < 1; share += 0.001) {
      const now = profileAt(rise, share);
      assert.ok(now >= 0 && now <= 1);
      assert.ok(Math.abs(now - last) < 0.03, `a step of ${Math.abs(now - last)} at ${share}`);
      last = now;
    }
  }
});

test("each slice is one wedge, carrying where it is brightest", () => {
  const slices = slicesFor(7);
  const wedges = wedgesAt(slices, 0, CENTRE, SIZE);
  assert.ok(wedges.length <= slices.length);
  for (const wedge of wedges) assert.ok(wedge.rise > 0 && wedge.rise < 1);
});
