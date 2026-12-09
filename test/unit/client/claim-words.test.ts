// A lay-down in words (John, 2026-12-07, R-069): the card gives a one-line verdict, the reason behind "Why?", and a
// button naming the tile; every kind of lay-down said from your seat.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Seat } from "../../../src/engine/seats.ts";
import type { LayDownClaim } from "../../../src/engine/core/laydown.ts";
import { view } from "../../../src/engine/t42/view.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { claimWords, layDownOffer, tileWords } from "../../../src/client/ui/claim-words.ts";
import { inPlay } from "../engine/t42/fixtures.ts";

const SURE_HANDS = [
  ["00", "10", "20", "30", "50", "60", "11"],
  ["54", "41", "42", "43", "22", "33", "55"],
  ["21", "31", "32", "51", "52", "53", "61"],
  ["44", "64", "62", "63", "65", "66", "40"],
] as const;

test("a sure trick that sets the bid is offered in one line, the reason behind Why?, the button naming its trumps (John)", () => {
  const state = inPlay({
    hands: SURE_HANDS.map((h) => [...h]),
    bidder: 0,
    bid: { points: 32, marks: 1, nello: false },
    contract: { kind: "pip", pip: 4 },
  });
  assert.deepEqual(layDownOffer(fromView(view(state, 3)), null), {
    head: "Team 1 is set.",
    why: "Your 4-4 and 6-4 are the top trumps left, so each takes a trick. That's 12 points: Team 1 can't make the 32.",
    button: "Lay Down 4-4 and 6-4",
  });
});

/** Each lay-down's verdict and reason, said from seat 0's view of a 32 in fours bid by seat 0 (John, 2026-12-08). */
const SAID: readonly [Seat, LayDownClaim, string, string][] = [
  [
    3,
    { kind: "sure", keys: ["64"], points: 11, before: 0, outcome: "set" },
    "Your team is set.",
    "P4's 6-4 is the top trump left, so it takes a trick. That's 11 points: your team can't make the 32.",
  ],
  [
    2,
    { kind: "sure", keys: ["64"], points: 11, before: 25, outcome: "made" },
    "Your team is sure to make its 32.",
    "P3's 6-4 is the top trump left, so it takes a trick. Your team already has 25 points, and this makes 36: enough to make the 32.",
  ],
  // John's screenshot: one trick of no count sets the bid, because of the points won before it; played to a lead of
  // fives, the 6-5 is "the top five left", not a walker (Winning 42: a walker is a domino led)
  [
    3,
    { kind: "sure", keys: ["65"], wins: "65", led: 5, points: 1, before: 11, outcome: "set" },
    "Your team is set.",
    "P4's 6-5 is the top five left, so it takes this trick. Team 2 already has 11 points, and this makes 12: your team can't make the 32.",
  ],
  [
    3,
    { kind: "sure", keys: ["33", "64"], wins: "33", counted: ["64"], points: 13, before: 0, outcome: "set" },
    "Your team is set.",
    "P4's 3-3 is the high three, so it takes this trick and the 6-4 (10 count). The 6-4 is the top trump left, so it takes a trick too. That's 13 points: your team can't make the 32.",
  ],
  [
    3,
    { kind: "outnumber", keys: ["43", "42", "41", "40"], against: 3, tricks: 1, points: 1, before: 0, outcome: "set" },
    "Your team is set.",
    "P4 holds 4 trumps and only 3 more are out, so one of them takes a trick. That's 1 point: your team can't make the 32.",
  ],
  [
    0,
    { kind: "sweep", keys: ["44", "33"], trumpsOut: 2 },
    "You take all remaining tricks.",
    "You lead the 4-4 to pull in the last 2 trumps, and the 3-3 takes the last trick.",
  ],
  [
    3,
    { kind: "sweep", keys: ["44", "66", "00"], wins: "44", trumpsOut: 0 },
    "P4 takes all remaining tricks.",
    "P4's 4-4 is the top trump left, so it takes this trick. Then the 6-6 and the 0-0 take the last tricks.",
  ],
  [
    3,
    { kind: "sweep", keys: ["64", "54", "11"], answers: [{ suit: "trump", tile: "64" }], trumpsOut: 1 },
    "P4 takes all remaining tricks.",
    "Whatever you lead, P4 takes it with the 6-4, the top trump left. Then P4 leads the 5-4 to pull in the last trump, and the 1-1 takes the last trick.",
  ],
  [
    3,
    {
      kind: "sweep",
      keys: ["64", "54", "11", "20"],
      answers: [
        { suit: 1, tile: "11" },
        { suit: "trump", tile: "64" },
        { suit: 5, tile: "64" },
      ],
      trumpsOut: 1,
    },
    "P4 takes all remaining tricks.",
    "Whatever you lead, P4 can take it: the 1-1 takes a lead of ones; the 6-4 takes a trump or a lead of fives. Then P4 leads the trumps from the top, and the rest take the last tricks.",
  ],
  [
    3,
    { kind: "sweep", keys: ["11", "20"], trumpsOut: 0 },
    "P4 takes all remaining tricks.",
    "The 1-1 and the 2-0 (a walker) take the last tricks.",
  ],
];

test("each lay-down says in one line what happens, and why behind it in a 42 player's words (John)", () => {
  const state = inPlay({
    hands: SURE_HANDS.map((h) => [...h]),
    bidder: 0,
    bid: { points: 32, marks: 1, nello: false },
    contract: { kind: "pip", pip: 4 },
  });
  const theirs = fromView(view(state, 0));
  for (const [seat, claim, line, why] of SAID) assert.deepEqual(claimWords(theirs, seat, claim, null), { line, why });
  assert.deepEqual(
    (["64", "44", "00", "60"] as const).map((t) => tileWords(t)),
    ["6-4", "4-4", "0-0", "6-0"],
    "dominoes by their numbers, never 'double four' (John)",
  );
});
