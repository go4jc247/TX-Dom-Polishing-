// The tile layer's arithmetic, without a page: the path an element takes through a run's steps, when its face
// changes, how an element cut short settles, and where it is drawn at any moment of a run.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Move, Pose } from "../../../src/client/ui/stage.ts";
import type { Track } from "../../../src/client/ui/tile-layer.ts";
import { markupOf, placeAt, placeOf, SETTLE_MS, track, transform } from "../../../src/client/ui/tile-layer.ts";

const HAND: Pose = { x: 40, y: 700, rot: 0, scale: 1, face: "63", trump: false, dim: false, glow: false, z: 3 };
const PILE: Pose = { ...HAND, x: 200, y: 400, rot: 90, scale: 0.8, face: null };
const DEALT: Pose = { ...HAND, x: 120, y: 760, face: "52" };

function move(from: Pose, to: Pose, ms: number, delay = 0): Move {
  return { id: 0, from, to, ms, delay };
}

/** A deal for one element: to the pile face down in 300ms, then out to a new tile 24ms into the second step. */
const DEAL = [[move(HAND, PILE, 300)], [move(PILE, DEALT, 200, 24)]];

test("a deal's track goes to the pile and out again, and swaps the face once it lies face down", () => {
  const tr = track(DEAL, 0, placeOf(HAND), markupOf(HAND));
  assert.equal(tr.total, 524);
  assert.deepEqual(
    tr.keys.map((k) => [k.at, k.place, k.ease]),
    [
      [0, placeOf(HAND), false],
      [0, placeOf(HAND), true],
      [300, placeOf(PILE), false],
      [324, placeOf(PILE), true],
      [524, placeOf(DEALT), false],
    ],
  );
  assert.equal(tr.face, null, "the old face stays on until the pile");
  assert.deepEqual(tr.swap, { at: 300, markup: markupOf(DEALT) });
  assert.equal(placeOf(PILE).flip, 180);
});

test("no swap when the new face is the one already showing", () => {
  assert.equal(track(DEAL, 0, placeOf(HAND), markupOf(DEALT)).swap, null);
});

test("a tile turned face up shows its face from the start of the run", () => {
  const hidden = { ...HAND, face: null };
  const tr = track([[move(hidden, HAND, 320)]], 0, placeOf(hidden), "");
  assert.equal(tr.face, markupOf(HAND));
  assert.equal(tr.swap, null);
  assert.deepEqual(
    tr.keys.map((k) => k.at),
    [0, 0, 320],
  );
});

test("an element cut short on its way settles from where it is to where the stage leaves it", () => {
  const halfway = placeAt(track([[move(HAND, DEALT, 300)]], 0, placeOf(HAND), ""), 150);
  const tr = track([[move(DEALT, DEALT, 0)]], 0, halfway, markupOf(DEALT));
  assert.equal(tr.total, SETTLE_MS);
  assert.deepEqual(tr.keys, [
    { at: 0, place: halfway, ease: true },
    { at: SETTLE_MS, place: placeOf(DEALT), ease: false },
  ]);
  const still = track([[move(DEALT, DEALT, 0)]], 0, placeOf(DEALT), markupOf(DEALT));
  assert.deepEqual([still.keys.length, still.total], [1, 0], "an element already in place does not move");
});

test("a run cut short starts from where the element is drawn, not from where its step began", () => {
  const start = { ...placeOf(HAND), x: 90, y: 650 };
  const tr = track([[move(HAND, DEALT, 300, 40)]], 0, start, "");
  assert.deepEqual(
    tr.keys.map((k) => [k.at, k.place]),
    [
      [0, start],
      [40, start],
      [340, placeOf(DEALT)],
    ],
  );
});

test("a run cut short part way through a turn goes on the short way round", () => {
  const to = { ...DEALT, rot: 540 };
  const tr = track([[move(PILE, to, 300)]], 0, { ...placeOf(PILE), rot: 280 }, "");
  const start = tr.keys[0]?.place.rot ?? NaN;
  assert.equal(start, 640, "the same turn, counted a whole circle on");
  assert.ok(Math.abs(to.rot - start) <= 180);
  const settle = track([[move(to, to, 0)]], 0, { ...placeOf(to), rot: 179 }, "");
  assert.ok(Math.abs((settle.keys[0]?.place.rot ?? NaN) - 540) <= 180, "settling too");
});

test("where the element is drawn: at the ends, held between moves, and eased along a move", () => {
  const tr = track(DEAL, 0, placeOf(HAND), markupOf(HAND));
  assert.deepEqual(placeAt(tr, 0), placeOf(HAND));
  assert.deepEqual(placeAt(tr, 310), placeOf(PILE), "held on the pile until its deal delay");
  assert.deepEqual(placeAt(tr, 524), placeOf(DEALT));
  assert.deepEqual(placeAt(tr, 9999), placeOf(DEALT));
  const mid = placeAt(tr, 150);
  const share = (mid.x - HAND.x) / (PILE.x - HAND.x);
  assert.ok(share > 0.5 && share < 1, `the emphasized easing is well past half way at half time (${share})`);
  for (const key of ["y", "rot", "scale", "flip"] as const) {
    const a = placeOf(HAND)[key];
    const b = placeOf(PILE)[key];
    assert.ok(Math.abs(mid[key] - (a + (b - a) * share)) < 1e-9, `${key} moves in step with x`);
  }
  let last = -1;
  for (let ms = 0; ms <= 300; ms += 10) {
    const x = placeAt(tr, ms).x;
    assert.ok(x >= last, `x goes back at ${ms}ms`);
    last = x;
  }
});

test("a move that does not ease goes at an even pace", () => {
  const a = placeOf(HAND);
  const b = placeOf(DEALT);
  const tr: Track = {
    keys: [
      { at: 0, place: a, ease: false },
      { at: 100, place: b, ease: false },
    ],
    face: null,
    swap: null,
    total: 100,
  };
  assert.equal(placeAt(tr, 25).x, a.x + (b.x - a.x) / 4);
});

test("the transform draws the place: centred, turned, scaled and flipped", () => {
  assert.equal(
    transform(placeOf(PILE)),
    "translate(200px,400px) translate(-50%,-50%) rotate(90deg) scale(0.8) perspective(600px) rotateY(180deg)",
  );
  assert.equal(markupOf(PILE), "");
  assert.notEqual(markupOf(HAND), markupOf({ ...HAND, trump: true }));
});
