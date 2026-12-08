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
  const mine = fromView(view(state, 3));
  assert.deepEqual(layDownOffer(mine, null), {
    head: "Team 1 is set.",
    why: "Your double four and 6-4 are the highest trumps left, so each wins a trick whatever is played. That's 12 sure points: enough to set the 32.",
    button: "Lay Down double four and 6-4",
  });
});

/** Each lay-down's verdict and reason, said from seat 0's view of a 32 in fours bid by seat 0. */
const SAID: readonly [Seat, LayDownClaim, string, string][] = [
  [
    3,
    { kind: "sure", keys: ["64"], points: 11, outcome: "set" },
    "Your team is set.",
    "Player 4's 6-4 is the highest trump left, so it wins a trick whatever is played. That's 11 sure points: enough to set the 32.",
  ],
  [
    2,
    { kind: "sure", keys: ["64"], points: 11, outcome: "made" },
    "Your team is sure to make its 32.",
    "Player 3's 6-4 is the highest trump left, so it wins a trick whatever is played. That's 11 sure points: enough to make the 32.",
  ],
  [
    0,
    { kind: "sweep", keys: ["44", "33"] },
    "You take all remaining tricks.",
    "You lead the double four: no trump left can beat it, and it draws every trump still out. The double three, the top of its suit, takes the last trick.",
  ],
  [
    3,
    { kind: "sweep", keys: ["44", "66", "00"], wins: "44" },
    "Player 4 takes all remaining tricks.",
    "Player 4's double four takes this trick: nothing still to be played can beat it. Then the double six and double blank, the top of their suits, take the last tricks.",
  ],
  [
    3,
    {
      kind: "sweep",
      keys: ["64", "54", "11"],
      answers: [
        { suit: 0, tile: "64" },
        { suit: "trump", tile: "64" },
      ],
    },
    "Player 4 takes all remaining tricks.",
    "Whatever you lead, Player 4's 6-4 takes it. Then Player 4 leads the 5-4: no trump left can beat it, and it draws every trump still out. The double one, the top of its suit, takes the last trick.",
  ],
  [
    3,
    {
      kind: "sweep",
      keys: ["64", "54", "11"],
      answers: [
        { suit: 1, tile: "11" },
        { suit: "trump", tile: "64" },
        { suit: 5, tile: "64" },
      ],
    },
    "Player 4 takes all remaining tricks.",
    "Whatever you lead, Player 4 can take it: the double one takes a lead of ones; the 6-4 takes a trump or a lead of fives. Then Player 4 leads trumps from the top, and the rest are the top of their suits.",
  ],
  [
    3,
    { kind: "sure", keys: ["44", "55"], wins: "44", points: 13, outcome: "set" },
    "Your team is set.",
    "Player 4's double four takes this trick: nothing still to be played can beat it, and the double five is the highest trump left, so it wins a trick whatever is played. That's 13 sure points: enough to set the 32.",
  ],
  [
    3,
    { kind: "sure", keys: ["44"], wins: "44", counted: ["64"], points: 16, outcome: "set" },
    "Your team is set.",
    "Player 4's double four takes this trick and the 6-4 on it (10 count): nothing still to be played can beat it. That's 16 sure points: enough to set the 32.",
  ],
  [
    3,
    { kind: "outnumber", keys: ["43", "42", "41", "40"], against: 3, tricks: 1, points: 1, outcome: "set" },
    "Your team is set.",
    "Player 4 holds 4 trumps, and only 3 more are out. Each trump falls in its own trick, and only a higher trump can take it, so at least one of them wins a trick. That's 1 sure point: enough to set the 32.",
  ],
];

test("each lay-down says in one line what happens, and why behind it, from your seat (John)", () => {
  const state = inPlay({
    hands: SURE_HANDS.map((h) => [...h]),
    bidder: 0,
    bid: { points: 32, marks: 1, nello: false },
    contract: { kind: "pip", pip: 4 },
  });
  const theirs = fromView(view(state, 0));
  for (const [seat, claim, line, why] of SAID) assert.deepEqual(claimWords(theirs, seat, claim, null), { line, why });
  assert.deepEqual(
    (["64", "44", "00"] as const).map((t) => tileWords(t)),
    ["6-4", "double four", "double blank"],
  );
});
