// Choosing the game on the home screen: the three logos as big as fit across the screen, each at its own shape,
// the chosen one full size and the others 10% smaller, clear space between them and at the sides, centred on the
// Texas Dominoes logo;
// where each starts its move (Texas 42 from the Texas Dominoes drawing, the others from behind it); and the "Pick a
// game" label under them.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ASPECT,
  behind,
  drawnPart,
  homeOver,
  labelAt,
  PICK_ORDER,
  columnFor,
  slotsFor,
  stacked,
  startFor,
} from "../../../src/client/ui/game-pick.ts";

const LOGO = { left: 45, top: 120, width: 300, height: 300 };
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

test("the logos lie left to right as Texas 42, Tennessee 51, Texas Moon", () => {
  assert.deepEqual(PICK_ORDER, ["t42", "tn51", "moon"]);
});

test("the row fills a phone's width less its margins, centred on the logo, each logo at its own shape, apart", () => {
  for (const width of [320, 375, 390, 430]) {
    const logo = { ...LOGO, left: (width - 300) / 2 };
    const slots = slotsFor(logo, width, "tn51");
    assert.equal(slots.length, 3);
    const [first, middle, last] = slots;
    if (first === undefined || middle === undefined || last === undefined) throw new Error("no slots");
    assert.ok(near(first.left, 10), `the row starts at ${first.left} on a ${width} screen`);
    assert.ok(near(last.left + last.width, width - 10));
    PICK_ORDER.forEach((game, i) => {
      const slot = slots[i];
      if (slot !== undefined) assert.ok(near(slot.width / slot.height, ASPECT[game]));
    });
    assert.ok(near(first.height, middle.height * 0.9), "the chosen Tennessee 51 is full size, the others 10% smaller");
    assert.ok(near(first.height, last.height));
    for (const slot of slots) assert.ok(near(slot.top + slot.height / 2, logo.top + 150), "on the logo's middle line");
    // Never overlapping: 8 px between neighbours.
    assert.ok(near(middle.left - (first.left + first.width), 8));
    assert.ok(near(last.left - (middle.left + middle.width), 8));
  }
});

test("on a phone the logos are as big as fit: Tennessee 51 the widest", () => {
  const slots = slotsFor({ ...LOGO, left: 45 }, 390, "tn51");
  const [first, middle] = slots;
  if (first === undefined || middle === undefined) throw new Error("no slots");
  assert.ok(first.width > 95, `Texas 42 is ${first.width} wide`);
  assert.ok(middle.width > 140 && middle.width > first.width, `Tennessee 51 is ${middle.width} wide`);
});

test("on a wide screen the logos stop growing at less than half the Texas Dominoes logo's width tall", () => {
  const slots = slotsFor({ ...LOGO, left: 400 }, 1100, "t42");
  for (const slot of slots) assert.ok(slot.height <= 300 * 0.45 + 1e-6);
  assert.deepEqual(slotsFor(LOGO, 390, null, []), []);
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

test("choosing another logo makes it full size and the others 10% smaller, still filling the row", () => {
  for (const chosen of PICK_ORDER) {
    const slots = slotsFor(LOGO, 390, chosen);
    const heights = slots.map((slot) => slot.height);
    const big = Math.max(...heights);
    PICK_ORDER.forEach((game, i) => {
      assert.ok(near(heights[i] ?? 0, game === chosen ? big : big * 0.9), `${game} with ${chosen} chosen`);
    });
    const [first, , last] = slots;
    if (first === undefined || last === undefined) throw new Error("no slots");
    assert.ok(near(first.left, 10) && near(last.left + last.width, 380));
  }
  const none = slotsFor(LOGO, 390).map((slot) => slot.height);
  assert.ok(
    none.every((height) => near(height, none[0] ?? 0)),
    "with none chosen, all the same height",
  );
});

test("on a phone on its side the logos stack down the left, top to bottom, inside the screen and apart (John)", () => {
  assert.equal(stacked(852, 393), true);
  assert.equal(stacked(393, 852), false);
  assert.equal(stacked(1194, 834), false, "an iPad on its side keeps the row");
  for (const [w, h] of [
    [568, 320],
    [852, 393],
    [932, 430],
  ] as const) {
    const logo = { left: 40, top: 12, width: h - 24, height: h - 24 };
    const slots = columnFor(logo, h, "tn51");
    assert.equal(slots.length, 3);
    const [first, middle, last] = slots;
    if (first === undefined || middle === undefined || last === undefined) throw new Error("no slots");
    assert.ok(first.top >= 10 - 1e-6, `${w}x${h}: the column starts at ${first.top}`);
    assert.ok(near(middle.top - (first.top + first.height), 8) && near(last.top - (middle.top + middle.height), 8));
    assert.ok(labelAt(slots, logo).top + 20 <= h, `${w}x${h}: "Pick a game" falls off the screen`);
    for (const slot of slots) {
      assert.ok(near(slot.left + slot.width / 2, logo.left + logo.width / 2), "centred on the logo");
      assert.ok(slot.width <= logo.width + 1e-6, "no wider than the logo");
    }
    PICK_ORDER.forEach((game, i) => {
      const slot = slots[i];
      if (slot !== undefined) assert.ok(near(slot.width / slot.height, ASPECT[game]));
    });
    assert.ok(near(first.height, middle.height * 0.9), "the chosen one full size, the others 10% smaller");
  }
});
