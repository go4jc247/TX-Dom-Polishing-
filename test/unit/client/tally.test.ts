// The tally marks (R-051): one drawing for the score boxes and the hand's end, fives of four leaning strokes and a
// fifth across them, 24px tall, 3px round strokes, its colour the side's (from the CSS).

import assert from "node:assert/strict";
import { test } from "node:test";
import { tally } from "../../../src/client/ui/tally.ts";

const strokes = (svg: string): string[] => svg.match(/<line [^>]*>/g) ?? [];
const attr = (markup: string, name: string): number => Number(markup.match(new RegExp(` ${name}="([^"]*)"`))?.[1]);

test("a stroke for each mark, drawn in the colour the CSS gives it, 3px wide with round ends", () => {
  assert.equal(strokes(tally(0)).length, 0);
  const seven = tally(7);
  assert.equal(strokes(seven).length, 7);
  assert.match(seven, /^<svg class="tally" /);
  assert.match(seven, /stroke="currentColor" stroke-width="3" stroke-linecap="round"/);
});

test("24px tall and as wide as its fives, with a viewBox so a narrow place can shrink it whole", () => {
  for (const [count, width] of [
    [0, 48],
    [5, 48],
    [6, 86],
    [11, 124],
  ] as const) {
    const svg = tally(count);
    assert.equal(attr(svg, "height"), 24, `${count}`);
    assert.equal(attr(svg, "width"), width, `${count}`);
    assert.match(svg, new RegExp(`viewBox="0 0 ${width} 24"`));
  }
});

test("the four lean right 3px over their height, 7px apart; the fifth crosses them the other way; fives 38px apart", () => {
  const six = strokes(tally(6));
  const first = six[0] ?? "";
  assert.deepEqual(
    ["x1", "y1", "x2", "y2"].map((name) => attr(first, name)),
    [3.5, 21.5, 6.5, 2.5],
  );
  assert.equal(attr(six[3] ?? "", "x1") - attr(first, "x1"), 21);
  const across = six[4] ?? "";
  assert.deepEqual(
    ["x1", "y1", "x2", "y2"].map((name) => attr(across, name)),
    [1, 6, 30, 18],
  );
  assert.equal(attr(six[5] ?? "", "x1") - attr(first, "x1"), 38);
});

test("the marks just gained are marked to be drawn in, in order, the earlier ones not (John, 2026-12-08)", () => {
  const svg = tally(7, 2);
  assert.equal((svg.match(/class="fresh"/g) ?? []).length, 2);
  assert.ok(svg.includes('style="--i: 0"') && svg.includes('style="--i: 1"'));
  assert.equal((tally(7).match(/fresh/g) ?? []).length, 0);
});
