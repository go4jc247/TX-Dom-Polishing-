// Swipe down to close a sheet (R-030): which presses become the swipe (never a list's scroll, UI-036, nor a
// control's drag), where the sheet sits under the finger, the finger's speed, and whether letting go closes it or
// puts it back, gliding on at the finger's speed (UI-025).

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  claimPress,
  closesOnRelease,
  FingerTrack,
  followOffset,
  glide,
  holdsScroll,
  LIFT_LIMIT_PX,
  MAX_GLIDE_MS,
  MIN_GLIDE_MS,
  release,
  scrimOpacity,
  STANDARD_EASING,
  SWIPE_SLOP_PX,
} from "../../../src/client/ui/swipe.ts";

/** A cubic-bezier's first control point, from its CSS text. */
function startPoint(easing: string): { x1: number; y1: number } {
  const match = /cubic-bezier\(([\d.]+), ([\d.]+),/.exec(easing);
  if (match === null) throw new Error(`not a cubic-bezier: ${easing}`);
  return { x1: Number(match[1]), y1: Number(match[2]) };
}

/** The speed (px/ms) a glide starts at: its curve's starting slope times its mean speed. */
function startSpeed(distance: number, glided: { durationMs: number; easing: string }): number {
  const { x1, y1 } = startPoint(glided.easing);
  return (y1 / x1) * (distance / glided.durationMs);
}

test("a press is a tap until it moves past the slop", () => {
  assert.equal(claimPress("still", 0, SWIPE_SLOP_PX - 1), "undecided");
  assert.equal(claimPress("listTop", 3, -5), "undecided");
  assert.equal(claimPress("still", 0, SWIPE_SLOP_PX), "swipe");
});

test("on a part that doesn't scroll, up or down is the swipe; sideways is not", () => {
  assert.equal(claimPress("still", 2, 12), "swipe");
  assert.equal(claimPress("still", 2, -12), "swipe", "an upward drag is the swipe too, and resists");
  assert.equal(claimPress("still", 14, 9), "other");
});

test("a list at its top is the swipe only when the finger goes down", () => {
  assert.equal(claimPress("listTop", 0, 12), "swipe");
  assert.equal(claimPress("listTop", 0, -12), "other", "the finger going up scrolls the list");
});

test("a list scrolled down from its top keeps the press, whichever way it goes (UI-036)", () => {
  assert.equal(claimPress("scrolled", 0, 40), "other");
  assert.equal(claimPress("scrolled", 0, -40), "other");
  assert.equal(claimPress("scrolled", 0, 1), "other", "decided at once: the list scrolls from the first move");
});

test("a press on a control that drags itself stays the control's", () => {
  assert.equal(claimPress("control", 0, 60), "other");
  assert.equal(claimPress("control", 30, 0), "other");
});

test("the page may scroll only under a press that can't become the swipe", () => {
  assert.equal(holdsScroll("still", -3), true);
  assert.equal(holdsScroll("listTop", 3), true);
  assert.equal(holdsScroll("listTop", -3), false, "the list scrolls on down");
  assert.equal(holdsScroll("listTop", 0), false, "a move across might yet scroll the list");
  assert.equal(holdsScroll("scrolled", 3), false);
  assert.equal(holdsScroll("control", 3), false);
});

test("the sheet follows the finger down 1:1, with no lag from the slop", () => {
  assert.equal(followOffset(0), 0);
  assert.equal(followOffset(SWIPE_SLOP_PX), SWIPE_SLOP_PX);
  assert.equal(followOffset(137.5), 137.5);
});

test("an upward drag resists: it lifts less than the finger, and never past the limit", () => {
  const small = followOffset(-10);
  assert.ok(small < 0 && small > -10, `lifted ${small}`);
  assert.ok(followOffset(-40) < small, "further up lifts a little more");
  assert.ok(followOffset(-5000) > -LIFT_LIMIT_PX);
});

test("the scrim fades as the sheet travels out", () => {
  assert.equal(scrimOpacity(0, 400), 1);
  assert.equal(scrimOpacity(100, 400), 0.75);
  assert.equal(scrimOpacity(400, 400), 0);
  assert.equal(scrimOpacity(-10, 400), 1, "a lifted sheet keeps its scrim");
});

test("the finger's speed is its movement over the last moments before letting go", () => {
  const track = new FingerTrack();
  for (let time = 0; time <= 200; time += 16) track.add(time * 0.2, time);
  assert.ok(Math.abs(track.speed(200) - 0.2) < 1e-9, "a steady drag at 0.2 px/ms");
  const flick = new FingerTrack();
  flick.add(0, 0);
  flick.add(10, 300);
  flick.add(30, 316);
  flick.add(60, 332);
  assert.ok(Math.abs(flick.speed(332) - 1.5625) < 1e-9, "only the recent moves count: a slow start, then a flick");
  assert.equal(flick.speed(600), 0, "a finger held still before letting go has no speed");
  assert.equal(new FingerTrack().speed(0), 0);
});

test("a slow release closes past the distance, and springs back short of it", () => {
  assert.equal(closesOnRelease(99, 0, 600), false);
  assert.equal(closesOnRelease(100, 0, 600), true);
  assert.equal(closesOnRelease(80, 0.1, 200), true, "a short sheet closes past 40% of its height");
  assert.equal(closesOnRelease(79, 0.1, 200), false);
});

test("a flick down closes however short the drag; a flick back up keeps it open", () => {
  assert.equal(closesOnRelease(20, 0.5, 600), true);
  assert.equal(closesOnRelease(300, -0.5, 600), false);
  assert.equal(closesOnRelease(0, 2, 600), false, "a sheet not dragged down stays");
  assert.equal(closesOnRelease(-12, 2, 600), false, "nor one lifted");
});

test("a glide from rest is M3 standard, scaled to the way left within 120 to 300 ms", () => {
  assert.deepEqual(glide(60, 0), { durationMs: MIN_GLIDE_MS, easing: STANDARD_EASING });
  assert.deepEqual(glide(200, 0), { durationMs: 200, easing: STANDARD_EASING });
  assert.deepEqual(glide(900, 0), { durationMs: MAX_GLIDE_MS, easing: STANDARD_EASING });
});

test("a glide starts at the finger's own speed (UI-025)", () => {
  for (const [distance, speed] of [
    [400, 0.2],
    [400, 1.2],
    [500, 3],
    [60, 0.1],
  ] as const) {
    const glided = glide(distance, speed);
    assert.ok(glided.durationMs >= MIN_GLIDE_MS && glided.durationMs <= MAX_GLIDE_MS, `${glided.durationMs} ms`);
    assert.ok(Math.abs(startSpeed(distance, glided) - speed) < 0.01, `${distance} px at ${speed}: ${glided.easing}`);
  }
});

test("a flick too fast for the shortest glide starts as fast as the curve allows", () => {
  const glided = glide(100, 4);
  assert.equal(glided.durationMs, MIN_GLIDE_MS);
  assert.equal(startPoint(glided.easing).y1, 1);
});

test("letting go closes the sheet out of sight, or puts it back", () => {
  const closing = release(150, 0.3, 500);
  assert.equal(closing.close, true);
  assert.equal(closing.to, 500);
  assert.ok(Math.abs(startSpeed(350, closing) - 0.3) < 0.01, "on from the finger");
  const back = release(40, 0.05, 500);
  assert.deepEqual(back, { close: false, to: 0, durationMs: MIN_GLIDE_MS, easing: STANDARD_EASING });
  const returning = release(90, -0.3, 500);
  assert.equal(returning.close, false);
  assert.ok(Math.abs(startSpeed(90, returning) - 0.3) < 0.01, "a finger already going back carries on");
  assert.equal(release(-15, -1, 500).easing, STANDARD_EASING, "a lifted sheet settles from rest");
});
