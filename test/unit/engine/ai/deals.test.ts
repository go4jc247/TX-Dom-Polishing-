// The deals a seat imagines for the tiles it can't see (ai/deals.ts): every one consistent with what the seat knows,
// all of them when there are few, and an even sample when there are many, however tight the constraints.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Contract, Suit } from "../../../../src/engine/core/contract.ts";
import { follows } from "../../../../src/engine/core/contract.ts";
import type { Deal } from "../../../../src/engine/ai/deals.ts";
import { consistentDeals } from "../../../../src/engine/ai/deals.ts";
import type { Knowledge } from "../../../../src/engine/ai/knowledge.ts";
import { seedRng } from "../../../../src/engine/rng.ts";
import type { Seat } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { T42 } from "../../../../src/engine/t42/ruleset.ts";

const SIXES: Contract = { kind: "pip", pip: 6 };

/** What seat 0 knows holding `hand`, with `unseen` held by the others and `voids` shown by them. */
function knowing(hand: Tile[], unseen: Tile[], voids: Suit[][] = [[], [], [], []]): Knowledge {
  const seen = new Set([...hand, ...unseen]);
  return {
    rules: T42,
    me: 0,
    hand,
    contract: SIXES,
    bidder: 0,
    sittingOut: [],
    trick: [],
    played: new Set(T42.tiles.filter((t) => !seen.has(t))),
    unseen,
    voids: voids.map((v) => new Set(v)),
  };
}

const key = (deal: Deal): string => JSON.stringify(deal);

/** Whether every seat holds its count, every unseen tile is dealt once, and no seat holds a suit it showed out of. */
function consistent(k: Knowledge, counts: readonly number[], deal: Deal): boolean {
  const dealt = deal.flatMap((hand, seat) => (seat === k.me ? [] : hand));
  const sized = deal.every((hand, seat) => hand.length === (seat === k.me ? k.hand.length : counts[seat]));
  const voided = deal.some((hand, seat) =>
    hand.some((t) => [...(k.voids[seat as Seat] ?? [])].some((suit) => follows(t, suit, k.contract))),
  );
  return sized && !voided && dealt.length === k.unseen.length && k.unseen.every((t) => dealt.includes(t));
}

test("with few consistent deals, every one is listed once", () => {
  // Seat 2 is out of fives, so the 5-4 and 5-3 go to seats 1 and 3: 2 ways, times 2 for the rest.
  const k = knowing(["66", "65"], ["54", "53", "21", "20", "11", "10"], [[], [], [5], []]);
  const table = { handCounts: [2, 2, 2, 2], doubleCalled: false };
  const { deals, exact } = consistentDeals(k, table, 100, seedRng([1, 2, 3, 4]));
  assert.ok(exact);
  assert.ok(deals.every((d) => consistent(k, table.handCounts, d)));
  assert.equal(new Set(deals.map(key)).size, deals.length);
  // Both fives to seat 1 or both to seat 3 (6 ways each for the rest), or one each (2 ways, times 12 for the rest).
  assert.equal(deals.length, 36);
});

/** The deals `me` (holding the 6-5) sees with the 6-6 called on `trick`, one tile left in each hand. */
function dealsWithDoubleCalled(me: Seat, trick: [Seat, Tile][], unseen: Tile[]): readonly Deal[] {
  const k = { ...knowing(["65"], unseen), me, trick: trick.map(([seat, tile]) => ({ seat, tile })) };
  return consistentDeals(k, { handCounts: [1, 1, 1, 1], doubleCalled: true }, 100, seedRng([1, 1, 1, 1])).deals;
}

test("a seat that played to a trick with the trump double called is dealt no double", () => {
  const deals = dealsWithDoubleCalled(
    0,
    [
      [0, "64"],
      [1, "50"],
    ],
    ["66", "40", "30"],
  );
  assert.ok(deals.length > 0 && deals.every((d) => !(d[1] ?? []).includes("66")));
});

test("the bidder who called for the double may still hold it", () => {
  // The call is offered whether or not the bidder holds the double, so only the seats after the lead are ruled out.
  // Seats 1 and 2 played round it, so here seat 0, who led and called, must hold it.
  const deals = dealsWithDoubleCalled(
    3,
    [
      [0, "64"],
      [1, "50"],
      [2, "40"],
    ],
    ["66", "30", "20"],
  );
  assert.ok(deals.length > 0 && deals.every((d) => (d[0] ?? []).includes("66")));
});

test("sampled deals are consistent, repeat for the same seed, and are even across the deals however tight", () => {
  // Six tiles two to a seat with seat 3 out of trumps: 18 deals, which dealing tile by tile at even odds would skew
  // (seat 3's two tiles would come from the three off tiles less often than they must).
  const k = knowing(["11", "10"], ["65", "64", "63", "33", "32", "31"], [[], [], [], ["trump"]]);
  const table = { handCounts: [2, 2, 2, 2], doubleCalled: false };
  const all = consistentDeals(k, table, 1000, seedRng([5, 5, 5, 5]));
  assert.ok(all.exact);
  assert.equal(all.deals.length, 18);
  const draw = (seed: number): Deal[] => {
    const drawn = consistentDeals(k, table, 17, seedRng([seed, 7, 7, 7]));
    assert.ok(!drawn.exact);
    return [...drawn.deals];
  };
  assert.deepEqual(draw(1), draw(1));
  const sample = Array.from({ length: 70 }, (_, seed) => draw(seed)).flat();
  assert.ok(sample.every((d) => consistent(k, table.handCounts, d)));
  const seen = new Map<string, number>();
  for (const d of sample) seen.set(key(d), (seen.get(key(d)) ?? 0) + 1);
  assert.equal(seen.size, 18);
  // 1190 draws: each deal's expected count is about 66, with a spread of about 8; a skewed deal lands far outside.
  for (const n of seen.values()) assert.ok(n > 35 && n < 100, `a deal came up ${n} times`);
});
