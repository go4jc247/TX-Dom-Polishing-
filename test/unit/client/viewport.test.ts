// When the table is laid out again (R-014): for every reading of the screen that differs from the one it was laid out
// for, including insets that settle frames after the size (iOS after a rotation) and insets that move with no size
// change (a turn from one side to the other); and the watch keeps reading until the readings hold still.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Insets } from "../../../src/client/ui/layout/frame.ts";
import type { Reading } from "../../../src/client/ui/viewport.ts";
import { sameReading, ScreenWatch, STILL_FRAMES } from "../../../src/client/ui/viewport.ts";

const NONE: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
const UPRIGHT: Reading = { w: 390, h: 844, insets: { top: 47, right: 0, bottom: 34, left: 0 } };
const CAMERA_LEFT: Reading = { w: 844, h: 390, insets: { top: 0, right: 0, bottom: 21, left: 47 } };
const CAMERA_RIGHT: Reading = { w: 844, h: 390, insets: { top: 0, right: 47, bottom: 21, left: 0 } };

/** Feeds the readings one a frame; returns which frames laid out and the frame the watch stopped at, if it did. */
function run(watch: ScreenWatch, readings: readonly Reading[]): { laidOut: number[]; doneAt: number | null } {
  const laidOut: number[] = [];
  for (const [i, reading] of readings.entries()) {
    const verdict = watch.frame(reading);
    if (verdict.relayout) laidOut.push(i);
    if (verdict.done) return { laidOut, doneAt: i };
  }
  return { laidOut, doneAt: null };
}

function held(reading: Reading, frames: number): Reading[] {
  return Array.from({ length: frames }, () => reading);
}

test("readings match only when the size and all four insets match", () => {
  assert.ok(sameReading(UPRIGHT, { ...UPRIGHT, insets: { ...UPRIGHT.insets } }));
  assert.ok(!sameReading(null, UPRIGHT));
  assert.ok(!sameReading(CAMERA_LEFT, CAMERA_RIGHT));
  assert.ok(!sameReading(UPRIGHT, { ...UPRIGHT, h: 797 }));
});

test("a rotation whose size comes first and insets frames later is laid out again when the insets settle", () => {
  const watch = new ScreenWatch();
  run(watch, [UPRIGHT]);
  watch.poke();
  // The resize frame still reads the old size; then the new size with the old insets; then the insets settle.
  const stale = { w: 844, h: 390, insets: UPRIGHT.insets };
  const frames = [UPRIGHT, stale, stale, stale, ...held(CAMERA_LEFT, STILL_FRAMES + 1)];
  const { laidOut, doneAt } = run(watch, frames);
  assert.deepEqual(laidOut, [1, 4]);
  assert.equal(doneAt, 4 + STILL_FRAMES);
});

test("a turn from one side to the other moves the insets with no size change, and is laid out", () => {
  const watch = new ScreenWatch();
  run(watch, [CAMERA_LEFT]);
  watch.poke();
  const { laidOut } = run(watch, [CAMERA_LEFT, CAMERA_LEFT, ...held(CAMERA_RIGHT, STILL_FRAMES + 1)]);
  assert.deepEqual(laidOut, [2]);
});

test("the watch stops once the reading holds still, and a new sign of change makes it hold still afresh", () => {
  const watch = new ScreenWatch();
  const first = run(watch, held(UPRIGHT, STILL_FRAMES + 5));
  assert.deepEqual(first, { laidOut: [0], doneAt: STILL_FRAMES });
  watch.poke();
  const again = run(watch, held(UPRIGHT, STILL_FRAMES + 5));
  assert.deepEqual(again, { laidOut: [], doneAt: STILL_FRAMES - 1 });
  // Nothing changed, so nothing is laid out; a desktop window dragged wider lays out each new size.
  watch.poke();
  const drag = [1000, 1010, 1020].map((w) => ({ w, h: 800, insets: NONE }));
  assert.deepEqual(run(watch, drag).laidOut, [0, 1, 2]);
});
