import { test } from "node:test";
import assert from "node:assert/strict";
import { DOUBLE_SIX, countPoints, high, isDouble, isTile, low, otherEnd, tile } from "../../../src/engine/tiles.ts";
import { seedRng, shuffle } from "../../../src/engine/rng.ts";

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
