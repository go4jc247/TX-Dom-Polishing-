import { test } from "node:test";
import assert from "node:assert/strict";
import type { PerSeat } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { playedTiles, takenTrick, trickIsComplete, withPlay } from "../../../../src/engine/core/trick.ts";

const FIVES: Contract = { kind: "pip", pip: 5 };

test("a played tile leaves its hand and joins the trick; nothing else changes", () => {
  const hands: PerSeat<readonly Tile[]> = [["64", "33"], ["43"], ["11", "10"]];
  const after = withPlay(hands, [{ seat: 1, tile: "52" }], { seat: 2, tile: "11" });
  assert.deepEqual(after.hands, [["64", "33"], ["43"], ["10"]]);
  assert.deepEqual(after.trick, [
    { seat: 1, tile: "52" },
    { seat: 2, tile: "11" },
  ]);
  assert.deepEqual(hands[2], ["11", "10"], "the hands given are not changed");
});

test("a trick is complete once each seat in play has played", () => {
  const two = [
    { seat: 0, tile: "64" },
    { seat: 1, tile: "52" },
  ] as const;
  assert.equal(trickIsComplete(two, 3), false);
  assert.equal(trickIsComplete(two, 2), true);
});

test("a taken trick goes to the contract's winner and scores what the game says", () => {
  const plays = [
    { seat: 0, tile: "64" },
    { seat: 1, tile: "50" },
    { seat: 2, tile: "66" },
  ] as const;
  const byCount = takenTrick(plays, FIVES, (tiles) => tiles.length * 10);
  assert.deepEqual(byCount, { plays, winner: 1, points: 30 });
  assert.equal(takenTrick(plays, FIVES, () => 1).points, 1, "Moon's tricks are worth one each");
  assert.deepEqual(playedTiles([byCount], [{ seat: 1, tile: "33" }]), ["64", "50", "66", "33"]);
});
