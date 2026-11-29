import { test } from "node:test";
import assert from "node:assert/strict";
import type { Tile } from "../../../src/engine/tiles.ts";
import {
  DOUBLE_SEVEN,
  DOUBLE_SIX,
  MOON_SET,
  countPoints,
  high,
  isDouble,
  isTile,
  low,
  otherEnd,
  tile,
} from "../../../src/engine/tiles.ts";
import { seedRng, shuffle } from "../../../src/engine/rng.ts";

/** Every tile with ends from 0 to `top`, each pair once, built without the module's own code. */
function everyTileTo(top: number): string[] {
  const out: string[] = [];
  for (let hi = 0; hi <= top; hi++) for (let lo = 0; lo <= hi; lo++) out.push(`${hi}${lo}`);
  return out.sort();
}

function countOf(set: readonly Tile[]): number {
  return set.reduce((sum, t) => sum + countPoints(t), 0);
}

test("each set holds its tiles once: double-six 28, double-seven 36, Moon 22", () => {
  assert.deepEqual([...DOUBLE_SIX].sort(), everyTileTo(6));
  assert.deepEqual([...DOUBLE_SEVEN].sort(), everyTileTo(7));
  assert.equal(new Set(DOUBLE_SEVEN).size, 36);
  assert.equal(countOf(DOUBLE_SEVEN), 45, "Tennessee 51's count adds the 7-3");
  const moon = everyTileTo(6).filter((t) => t[1] !== "0" || t === "00");
  assert.deepEqual([...MOON_SET].sort(), moon);
  assert.equal(new Set(MOON_SET).size, 22);
  assert.ok(MOON_SET.includes("00") && !MOON_SET.includes("60"), "the double blank stays, the other blanks go");
});

test("a tile of any set is a tile; anything else is not", () => {
  assert.ok(isTile("77"));
  assert.ok(isTile("70"));
  assert.ok(!isTile("80"));
  assert.ok(!isTile("07"));
});

test("the double-six set has 28 distinct tiles worth 35 count points", () => {
  assert.equal(DOUBLE_SIX.length, 28);
  assert.equal(new Set(DOUBLE_SIX).size, 28);
  assert.equal(
    DOUBLE_SIX.reduce((sum, t) => sum + countPoints(t), 0),
    35,
  );
  assert.equal(DOUBLE_SIX.filter(isDouble).length, 7);
});

test("tiles are written high end first", () => {
  assert.equal(tile(4, 6), "64");
  assert.equal(high("64"), 6);
  assert.equal(low("64"), 4);
  assert.equal(otherEnd("64", 4), 6);
  assert.equal(otherEnd("33", 3), 3);
  assert.ok(isTile("50"));
  assert.ok(!isTile("05"));
  assert.ok(!isTile(64));
});

test("count tiles are the 5-5, 6-4 (10) and 5-0, 4-1, 3-2 (5)", () => {
  const counts = DOUBLE_SIX.filter((t) => countPoints(t) > 0).sort();
  assert.deepEqual(counts, ["32", "41", "50", "55", "64"]);
  assert.equal(countPoints("55"), 10);
  assert.equal(countPoints("32"), 5);
});

test("shuffling is deterministic per seed and keeps every tile", () => {
  const [a] = shuffle(DOUBLE_SIX, seedRng([7, 0, 0, 0]));
  const [b] = shuffle(DOUBLE_SIX, seedRng([7, 0, 0, 0]));
  const [c] = shuffle(DOUBLE_SIX, seedRng([8, 0, 0, 0]));
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.deepEqual([...a].sort(), [...DOUBLE_SIX].sort());
});

test("shuffles are roughly uniform", () => {
  const firstSeen = new Map<string, number>();
  let state = seedRng([1, 0, 0, 0]);
  for (let i = 0; i < 28000; i++) {
    const [deck, after] = shuffle(DOUBLE_SIX, state);
    state = after;
    const first = deck[0] ?? "";
    firstSeen.set(first, (firstSeen.get(first) ?? 0) + 1);
  }
  for (const n of firstSeen.values()) assert.ok(n > 800 && n < 1200, `first-tile frequency ${n} of ~1000`);
});
