// John's lead plans (ai/plan-lead.ts, R-088): the run-out and damage control orders, built only for the hands they
// fit, and tried by playing the hand out on given deals; a plan is led only when it does better than the usual play.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Contract } from "../../../../src/engine/core/contract.ts";
import { know } from "../../../../src/engine/ai/knowledge.ts";
import { better, damagePlan, planLead, runOutPlan, tryPlan } from "../../../../src/engine/ai/plan-lead.ts";
import type { PerSeat } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { view } from "../../../../src/engine/t42/view.ts";
import { TN51 } from "../../../../src/engine/tn51/ruleset.ts";
import { inPlay } from "../t42/fixtures.ts";

const THREES: Contract = { kind: "pip", pip: 3 };

test("the run-out: the trumps high first, the doubles, the double over the off last, then the off", () => {
  assert.deepEqual(runOutPlan(["33", "63", "55", "66", "52"], THREES)?.order, ["63", "33", "66", "55", "52"]);
  assert.deepEqual(runOutPlan(["33", "66", "55"], THREES)?.order, ["33", "66", "55"], "no off: trumps, then doubles");
  assert.equal(runOutPlan(["33", "66", "52"], THREES), null, "an off its double doesn't cover");
  assert.equal(runOutPlan(["33", "55", "52", "64"], THREES), null, "two offs");
  assert.equal(runOutPlan(["66", "55", "52"], THREES), null, "no trump");
  assert.equal(runOutPlan(["33", "52"], THREES), null, "no double");
  assert.equal(runOutPlan(["33", "66"], { kind: "noTrump" }), null, "no trump suit to run out");
});

test("damage control: the doubles first, then the lowest trump to get back in, then the high trumps, then the rest", () => {
  assert.deepEqual(damagePlan(["63", "33", "53", "66", "55", "21"], THREES)?.order, [
    "66",
    "55",
    "33",
    "63",
    "53",
    "21",
  ]);
  assert.equal(damagePlan(["63", "66", "21"], THREES), null, "a single trump can't get back in and pull");
  assert.equal(damagePlan(["63", "53", "21"], THREES), null, "no double to lead");
});

test("a plan wins only by making the bid more often, or as often with more points", () => {
  assert.ok(better({ made: 0.6, points: 0 }, { made: 0.5, points: 40 }));
  assert.ok(better({ made: 0.5, points: 30 }, { made: 0.5, points: 20 }));
  assert.ok(!better({ made: 0.5, points: 20 }, { made: 0.5, points: 20 }));
  assert.ok(!better({ made: 0.49, points: 40 }, { made: 0.6, points: 0 }));
});

// Tennessee 51, threes bid by seat 0, every hand known: the run-out tried on the true deal.
const DEAL: PerSeat<Tile[]> = [
  ["72", "60", "21", "53", "33", "63"],
  ["62", "00", "65", "51", "31", "40"],
  ["10", "41", "44", "11", "73", "30"],
  ["66", "70", "64", "50", "32", "20"],
  ["77", "76", "74", "54", "61", "42"],
  ["75", "52", "55", "22", "43", "71"],
];

test("trying a lead order plays the hand out on each deal; only the bidder at its lead takes a plan", () => {
  const state = inPlay({
    hands: DEAL,
    bidder: 0,
    bid: { points: 34, marks: 1, nello: false },
    contract: THREES,
    rules: TN51,
  });
  const v = view(state, 0);
  const k = know(v);
  const deals = [{ deal: DEAL, weight: 1 }];
  const usual = tryPlan(v, k, deals, null);
  assert.ok(usual.made === 0 || usual.made === 1, "one deal: made or not");
  assert.ok(usual.points >= 0 && usual.points <= 51);
  // No plan fits seat 0's hand (three offs), and seat 1 is no bidder.
  assert.equal(planLead(v, k, deals), null);
  assert.equal(planLead(view(state, 1), know(view(state, 1)), deals), null);
  assert.equal(planLead(v, k, []), null, "no deals, no plan");
});
