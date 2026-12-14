// John's lead plans for the Texas Moon bidder (ai/moon/plan-lead.ts, R-088): tried on deals that fit the table, led
// only when better, never by anyone but the bidder at its lead.

import { test } from "node:test";
import assert from "node:assert/strict";
import { moonPlayMove, knowMoon } from "../../../../src/engine/ai/moon/play.ts";
import { moonPlanLead } from "../../../../src/engine/ai/moon/plan-lead.ts";
import { damagePlan } from "../../../../src/engine/ai/plan-lead.ts";
import { moonView } from "../../../../src/engine/moon/view.ts";
import { moonInPlay } from "../moon/fixtures.ts";

// John's example: the bidder has the top two fours and the 4-1 with doubles; one opponent holds the other three fours.
const state = moonInPlay({
  hands: [
    ["44", "64", "41", "66", "55", "33", "22"],
    ["54", "43", "42", "65", "63", "62", "61"],
    ["00", "11", "21", "31", "32", "51", "52"],
  ],
  widow: "53",
  bidder: 0,
  bid: { tricks: 5, shoot: false },
  contract: { kind: "pip", pip: 4 },
});

test("the bidder's damage control is tried, and a tile it leads is the plan's first", () => {
  const v = moonView(state, 0);
  const plan = damagePlan(v.hand, { kind: "pip", pip: 4 });
  assert.deepEqual(plan?.order, ["66", "55", "33", "22", "41", "64", "44"]);
  const lead = moonPlanLead(v, knowMoon(v), moonPlayMove);
  assert.ok(lead === null || lead === "66", `led ${lead}`);
  // The same view gets the same answer: the deals come from a seed made from it.
  assert.equal(moonPlanLead(v, knowMoon(v), moonPlayMove), lead);
});

test("nobody but the bidder at its lead takes a plan", () => {
  const v = moonView(state, 1);
  assert.equal(moonPlanLead(v, knowMoon(v), moonPlayMove), null);
});
