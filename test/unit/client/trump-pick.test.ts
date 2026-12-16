// The trump card's selection (R-108): the trump tried in your hand is selected when the card opens only if your hand
// still holds it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { holds } from "../../../src/client/screens/trump-pick.ts";

test("a tried trump is kept for the card only while the hand holds it", () => {
  const hand = ["64", "52", "31", "10"] as const;
  assert.equal(holds(hand, { kind: "pip", pip: 6 }), true);
  assert.equal(holds(hand, { kind: "pip", pip: 0 }), true);
  assert.equal(holds(hand, { kind: "pip", pip: 3 }), true);
  assert.equal(holds(hand, { kind: "doubles", followMe: false }), false);
  assert.equal(holds([...hand, "44"], { kind: "doubles", followMe: false }), true);
  assert.equal(holds(["64", "52"], { kind: "pip", pip: 3 }), false);
  assert.equal(holds([], { kind: "noTrump" }), true);
});
