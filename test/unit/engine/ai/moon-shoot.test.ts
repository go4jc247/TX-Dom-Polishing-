// When a Texas Moon bot shoots: John's rule (src/engine/ai/moon/shoot.ts).

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { chooseMoonBid } from "../../../../src/engine/ai/moon/bidding.ts";
import { isShootHand, SHOOT_WIDOWS, shootWidows } from "../../../../src/engine/ai/moon/shoot.ts";
import { MOON_BIDDING } from "../../../../src/engine/ai/moon/weights.ts";
import { moonBidChoices, moonContractChoices } from "../../../../src/engine/moon/bidding.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";

const CONTRACTS = moonContractChoices(DEFAULT_OPTIONS);
const OPENING = moonBidChoices(null);
const twos = { kind: "pip", pip: 2 } as const;

test("a shoot hand holds the top two trumps and a third, with no straight off and at most one covered", () => {
  assert.ok(isShootHand(["22", "62", "52", "42", "66", "65", "11"], "43", twos));
  assert.ok(!isShootHand(["62", "52", "42", "32", "66", "65", "11"], "43", twos), "no 2-2");
  assert.ok(!isShootHand(["22", "52", "42", "32", "66", "65", "11"], "43", twos), "no 6-2, the second trump");
  assert.ok(!isShootHand(["22", "62", "66", "65", "64", "55", "11"], "43", twos), "two trumps");
  assert.ok(isShootHand(["22", "62", "52", "66", "64", "11", "33"], "43", twos), "the 6-4 covered by the 6-6");
  assert.ok(!isShootHand(["22", "62", "52", "66", "64", "55", "54"], "43", twos), "two covered offs");
  assert.ok(!isShootHand(["22", "62", "52", "42", "66", "11", "31"], "43", twos), "the 3-1 a straight off");
});

test("with the top trump face up out of play, the next two are the top two", () => {
  assert.ok(isShootHand(["62", "52", "42", "66", "65", "55", "11"], "22", twos));
});

test("a bot shoots when at least 10 of the 15 widows leave it a shoot hand (John)", () => {
  const johns: Tile[] = ["22", "62", "52", "42", "11", "66", "43"];
  assert.equal(shootWidows(johns, CONTRACTS), SHOOT_WIDOWS);
  assert.deepEqual(
    chooseMoonBid(MOON_BIDDING, johns, CONTRACTS, OPENING),
    OPENING.find((b) => b.shoot),
  );
  const noDouble: Tile[] = ["65", "61", "51", "41", "33", "31", "21"];
  assert.ok(shootWidows(noDouble, CONTRACTS) < SHOOT_WIDOWS);
  assert.ok(!(chooseMoonBid(MOON_BIDDING, noDouble, CONTRACTS, OPENING)?.shoot ?? false));
});
