// Trying a trump before trump is named (R-106): each tile's cycle of trumps, what a tap tries next (a tile not marked
// trump starts its cycle, one marked goes on to the next), and the hand's order under a tried trump: trumps, then the
// other doubles, then the rest.

import assert from "node:assert/strict";
import { test } from "node:test";
import { isTrump } from "../../../src/engine/core/contract.ts";
import type { Tile } from "../../../src/engine/tiles.ts";
import { hasPip, high } from "../../../src/engine/tiles.ts";
import { view } from "../../../src/engine/t42/view.ts";
import { cast } from "../../../src/client/ui/stage.ts";
import { fromView, withArranged } from "../../../src/client/ui/table.ts";
import { randomGame } from "./games.ts";
import { PHONE } from "./phone.ts";
import { handOrder, liesTurned } from "../../../src/client/ui/hand-order.ts";
import type { Tried } from "../../../src/client/ui/try-trump.ts";
import { nextTried, triedOrder, trumpCycle } from "../../../src/client/ui/try-trump.ts";

const HAND: Tile[] = ["21", "55", "64", "50", "66", "31", "52"];
const pip = (p: 0 | 1 | 2 | 3 | 4 | 5 | 6): Tried => ({ kind: "pip", pip: p });
const DOUBLES: Tried = { kind: "doubles", followMe: false };
const NONE: Tried = { kind: "noTrump" };

test("a non-double tries its high end, then its low end, then no trumps; a double its pip, doubles, no trumps", () => {
  assert.deepEqual(trumpCycle("64"), [pip(6), pip(4), NONE]);
  assert.deepEqual(trumpCycle("55"), [pip(5), DOUBLES, NONE]);
});

test("tapping the same tile goes round its cycle, the fourth tap back to the start", () => {
  let tried: Tried | null = null;
  const seen: Tried[] = [];
  for (let i = 0; i < 4; i += 1) {
    tried = nextTried("64", tried);
    seen.push(tried);
  }
  assert.deepEqual(seen, [pip(6), pip(4), NONE, pip(6)]);
  tried = null;
  seen.length = 0;
  for (let i = 0; i < 4; i += 1) {
    tried = nextTried("66", tried);
    seen.push(tried);
  }
  assert.deepEqual(seen, [pip(6), DOUBLES, NONE, pip(6)]);
});

test("a tile marked trump under the trump tried goes on to the next in its own cycle", () => {
  // Sixes tried through the 6-6: the 6-5 is a six, so it goes on to fives.
  assert.deepEqual(nextTried("65", pip(6)), pip(5));
  // Fours tried: the 6-4 is a four, the second in its cycle, so it goes on to no trumps.
  assert.deepEqual(nextTried("64", pip(4)), NONE);
  // Doubles tried: the 5-5 is a double, so it goes on to no trumps.
  assert.deepEqual(nextTried("55", DOUBLES), NONE);
});

test("a tile not marked trump under the trump tried starts its cycle afresh", () => {
  assert.deepEqual(nextTried("52", pip(6)), pip(5));
  assert.deepEqual(nextTried("52", DOUBLES), pip(5));
  assert.deepEqual(nextTried("55", NONE), pip(5));
  assert.deepEqual(nextTried("31", null), pip(3));
});

test("under a tried pip the trumps lie first, highest first, then the other doubles, then the rest high to low", () => {
  assert.deepEqual(triedOrder(HAND, pip(5)), ["55", "52", "50", "66", "64", "31", "21"]);
  assert.deepEqual(triedOrder(HAND, pip(1)), ["31", "21", "66", "55", "64", "52", "50"]);
});

test("under doubles tried the doubles lie first; under no trumps the doubles first, then the rest", () => {
  assert.deepEqual(triedOrder(HAND, DOUBLES), ["66", "55", "64", "52", "50", "31", "21"]);
  assert.deepEqual(triedOrder(HAND, NONE), ["66", "55", "64", "52", "50", "31", "21"]);
});

test("the hand sorts under the trump tried only until trump is named", () => {
  assert.deepEqual(handOrder(HAND, null, null, pip(1)), ["31", "21", "66", "55", "64", "52", "50"]);
  assert.deepEqual(handOrder(HAND, null, null, null), ["66", "64", "55", "52", "50", "31", "21"]);
  assert.deepEqual(handOrder(HAND, pip(5), null, pip(1)), ["55", "52", "50", "66", "64", "31", "21"]);
});

test("a tile tried as trump by its low end lies with the trump number on top", () => {
  assert.equal(liesTurned("31", pip(1), []), true);
  assert.equal(liesTurned("31", pip(3), []), false);
});

test("your tiles are marked trump under the trump tried in the bidding, and the trial goes once trump is named", () => {
  const moves = [...randomGame(1)];
  const bidding = moves.find((m) => m.before.phase === "bidding" && (m.before.hands[0]?.length ?? 0) > 0);
  const playing = moves.find((m) => m.before.phase === "play");
  assert.ok(bidding !== undefined && playing !== undefined);
  const seen = fromView(view(bidding.before, 0));
  const first = seen.hand[0];
  assert.ok(first !== undefined);
  const tried = pip(high(first) as 0 | 1 | 2 | 3 | 4 | 5 | 6);
  const table = withArranged(seen, { order: null, turned: [], tried });
  const drawn = cast(table, PHONE);
  const marked = drawn.poses.filter((p) => p.trump).map((p) => p.face);
  const trumps = seen.hand.filter((t) => tried.kind === "pip" && hasPip(t, tried.pip));
  assert.deepEqual([...marked].sort(), [...trumps].sort());
  assert.equal(withArranged(seen, { order: null, turned: [], tried: NONE }).tried?.kind, "noTrump");
  const named = fromView(view(playing.before, 0));
  assert.equal(withArranged(named, { order: null, turned: [], tried }).tried, undefined);
  const contract = named.contract;
  assert.ok(contract !== null);
  const markedNamed = cast(named, PHONE).poses.filter((p) => p.trump && p.face !== null);
  assert.ok(markedNamed.every((p) => p.face !== null && isTrump(p.face, contract)));
});
