import { test } from "node:test";
import assert from "node:assert/strict";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { DOUBLE_SIX } from "../../../../src/engine/tiles.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { layDownIsCertain } from "../../../../src/engine/core/laydown.ts";

const SIXES: Contract = { kind: "pip", pip: 6 };
const certain = (hand: Tile[], c: Contract = SIXES): boolean =>
  layDownIsCertain(
    hand,
    DOUBLE_SIX.filter((t) => !hand.includes(t)),
    c,
  );

test("top trumps that outnumber the hidden trumps are certain", () => {
  assert.equal(certain(["66", "65", "64", "63"]), true);
});

test("too few trumps to draw the hidden ones are not certain", () => {
  assert.equal(certain(["66", "65", "64"]), false);
  assert.equal(certain(["66", "65", "64", "55"]), false);
});

test("after drawing trumps, each other tile must top its suit", () => {
  assert.equal(certain(["66", "65", "64", "63", "62", "55"]), true);
  assert.equal(certain(["66", "65", "64", "63", "62", "54"]), false);
});

test("a hidden trump higher than the trump that must draw it is not certain", () => {
  assert.equal(certain(["66", "64", "63", "62", "61"]), false);
});

test("Nello is never laid down", () => {
  assert.equal(certain(["66", "65", "64", "63"], { kind: "nello", doublesOwnSuit: false }), false);
});
