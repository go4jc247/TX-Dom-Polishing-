// Choosing the game on the home screen: the three logos' places side by side, centred on the Texas Dominoes logo and
// inside the screen, and where each starts its move (Texas 42 from the logo itself, the others from behind it).

import assert from "node:assert/strict";
import { test } from "node:test";
import { behind, PICK_ORDER, slotsFor, startFor } from "../../../src/client/ui/game-pick.ts";

const LOGO = { left: 45, top: 120, width: 300, height: 300 };

test("the logos lie left to right as Texas 42, Tennessee 51, Texas Moon", () => {
  assert.deepEqual(PICK_ORDER, ["t42", "tn51", "moon"]);
});

test("three logos sit side by side, the same size, centred on the logo and inside a phone's width", () => {
  for (const width of [320, 390, 430, 820]) {
    const slots = slotsFor({ ...LOGO, left: (width - 300) / 2 }, width, 3);
    assert.equal(slots.length, 3);
    const [first, , last] = slots;
    if (first === undefined || last === undefined) throw new Error("no slots");
    assert.ok(first.left >= 14 - 1e-9, `the first starts at ${first.left} on a ${width} screen`);
    assert.ok(last.left + last.width <= width - 14 + 1e-9);
    const middle = (first.left + last.left + last.width) / 2;
    assert.ok(Math.abs(middle - width / 2) < 1e-9, "centred");
    for (const slot of slots) {
      assert.equal(slot.width, first.width);
      assert.equal(slot.height, slot.width);
      assert.ok(Math.abs(slot.top + slot.height / 2 - (LOGO.top + 150)) < 1e-9, "on the logo's middle line");
      assert.ok(slot.width <= 150 + 1e-9, "at most half the logo's width");
    }
    for (let i = 1; i < slots.length; i += 1) {
      const before = slots[i - 1];
      const now = slots[i];
      if (before === undefined || now === undefined) continue;
      assert.ok(Math.abs(now.left - (before.left + before.width) - 10) < 1e-9, "10 px apart");
    }
  }
  assert.deepEqual(slotsFor(LOGO, 390, 0), []);
});

test("Texas 42 starts from the Texas Dominoes logo; the others start small and centred behind it", () => {
  assert.deepEqual(startFor("t42", LOGO), LOGO);
  for (const game of ["tn51", "moon"] as const) {
    const start = startFor(game, LOGO);
    assert.ok(start.width < LOGO.width);
    assert.equal(start.left + start.width / 2, LOGO.left + LOGO.width / 2);
    assert.equal(start.top + start.height / 2, LOGO.top + LOGO.height / 2);
  }
  assert.deepEqual(behind(LOGO, 0.5), { left: 120, top: 195, width: 150, height: 150 });
});
