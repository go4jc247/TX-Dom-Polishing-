// Choosing the game on the home screen: the three logos as big as fit across the screen, each at its own shape,
// Tennessee 51 bigger in the middle, edges just overlapping, centred on the Texas Dominoes logo; where each starts its
// move (Texas 42 from the Texas Dominoes drawing, the others from behind it); and the "Pick a game" label under them.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ASPECT,
  behind,
  drawnPart,
  homeOver,
  labelAt,
  PICK_ORDER,
  slotsFor,
  startFor,
} from "../../../src/client/ui/game-pick.ts";

const LOGO = { left: 45, top: 120, width: 300, height: 300 };
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

test("the logos lie left to right as Texas 42, Tennessee 51, Texas Moon", () => {
  assert.deepEqual(PICK_ORDER, ["t42", "tn51", "moon"]);
});

test("the row fills a phone's width less a small margin, centred on the logo, each logo at its own shape", () => {
  for (const width of [320, 375, 390, 430]) {
    const logo = { ...LOGO, left: (width - 300) / 2 };
    const slots = slotsFor(logo, width);
    assert.equal(slots.length, 3);
    const [first, middle, last] = slots;
    if (first === undefined || middle === undefined || last === undefined) throw new Error("no slots");
    assert.ok(near(first.left, 4), `the row starts at ${first.left} on a ${width} screen`);
    assert.ok(near(last.left + last.width, width - 4));
    PICK_ORDER.forEach((game, i) => {
      const slot = slots[i];
      if (slot !== undefined) assert.ok(near(slot.width / slot.height, ASPECT[game]));
    });
    assert.ok(near(middle.height, first.height * 1.12), "Tennessee 51 is a little taller");
    assert.ok(near(first.height, last.height));
    for (const slot of slots) assert.ok(near(slot.top + slot.height / 2, logo.top + 150), "on the logo's middle line");
    // Neighbours overlap a little: by 12% of the narrower one.
    assert.ok(near(first.left + first.width - middle.left, 0.12 * Math.min(first.width, middle.width)));
    assert.ok(near(middle.left + middle.width - last.left, 0.12 * Math.min(middle.width, last.width)));
  }
});

test("on a phone the logos are bigger than a third of the screen each would allow side by side", () => {
  const slots = slotsFor({ ...LOGO, left: 45 }, 390);
  const [first, middle] = slots;
  if (first === undefined || middle === undefined) throw new Error("no slots");
  assert.ok(first.width > 110, `Texas 42 is ${first.width} wide`);
  assert.ok(middle.width > 170, `Tennessee 51 is ${middle.width} wide`);
});

test("on a wide screen the logos stop growing at less than half the Texas Dominoes logo's width tall", () => {
  const slots = slotsFor({ ...LOGO, left: 400 }, 1100);
  for (const slot of slots) assert.ok(slot.height <= 300 * 0.45 * 1.12 + 1e-6);
  assert.deepEqual(slotsFor(LOGO, 390, []), []);
});

test("Texas 42 starts on the Texas Dominoes drawing, and the home logo slides to put its drawing on Texas 42", () => {
  const drawn = drawnPart(LOGO);
  assert.ok(drawn.left > LOGO.left && drawn.left + drawn.width < LOGO.left + LOGO.width);
  assert.deepEqual(startFor("t42", LOGO), drawn);
  const slot = { left: 4, top: 200, width: 120, height: 112 };
  const over = homeOver(slot);
  const back = drawnPart(over);
  assert.ok(near(back.left, slot.left) && near(back.top, slot.top) && near(back.width, slot.width));
});

test("Tennessee 51 and Texas Moon start small and centred behind the logo", () => {
  for (const game of ["tn51", "moon"] as const) {
    const start = startFor(game, LOGO);
    assert.ok(start.width < LOGO.width);
    assert.equal(start.left + start.width / 2, LOGO.left + LOGO.width / 2);
    assert.equal(start.top + start.height / 2, LOGO.top + LOGO.height / 2);
  }
  assert.deepEqual(behind(LOGO, 0.5), { left: 120, top: 195, width: 150, height: 150 });
});

test("the label sits just under the row, centred on the logo", () => {
  const slots = slotsFor(LOGO, 390);
  const label = labelAt(slots, LOGO);
  const bottom = Math.max(...slots.map((slot) => slot.top + slot.height));
  assert.ok(near(label.top, bottom + 8));
  assert.equal(label.middle, 195);
});
