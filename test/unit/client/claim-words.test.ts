// A lay-down in words (John, 2026-12-07, R-069): the card gives a one-line verdict, the reason behind "Why?", and a
// button naming the tile; every kind of lay-down said from your seat.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { PerSeat, Seat } from "../../../src/engine/seats.ts";
import type { Tile } from "../../../src/engine/tiles.ts";
import type { LayDownClaim } from "../../../src/engine/core/laydown.ts";
import { view } from "../../../src/engine/t42/view.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { claimWords, layDownOffer, tileWords } from "../../../src/client/ui/claim-words.ts";
import { inPlay, must } from "../engine/t42/fixtures.ts";
import { applyMoon } from "../../../src/engine/moon/game.ts";
import { moonView } from "../../../src/engine/moon/view.ts";
import { panelOf } from "../../../src/client/ui/panels.ts";
import { moonInPlay } from "../engine/moon/fixtures.ts";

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
    "The Professor's 6-4 is the top trump left, so it takes a trick. That's 11 points: your team can't make the 32.",
  ],
  [
    2,
    { kind: "sure", keys: ["64"], points: 11, before: 25, outcome: "made" },
    "Your team is sure to make its 32.",
    "The Professor's 6-4 is the top trump left, so it takes a trick. Your team already has 25 points, and this makes 36: enough to make the 32.",
  ],
  // John's screenshot: one trick of no count sets the bid, because of the points won before it; played to a lead of
  // fives, the 6-5 is "the top five left", not a walker (Winning 42: a walker is a domino led)
  [
    3,
    { kind: "sure", keys: ["65"], wins: "65", led: 5, points: 1, before: 11, outcome: "set" },
    "Your team is set.",
    "The Professor's 6-5 is the top five left, so it takes this trick. Team 2 already has 11 points, and this makes 12: your team can't make the 32.",
  ],
  [
    3,
    { kind: "sure", keys: ["33", "64"], wins: "33", counted: ["64"], points: 13, before: 0, outcome: "set" },
    "Your team is set.",
    "The Professor's 3-3 is the high three, so it takes this trick and the 6-4 (10 count). The 6-4 is the top trump left, so it takes a trick too. That's 13 points: your team can't make the 32.",
  ],
  [
    3,
    { kind: "outnumber", keys: ["43", "42", "41", "40"], against: 3, tricks: 1, points: 1, before: 0, outcome: "set" },
    "Your team is set.",
    "The Professor holds 4 trumps and only 3 more are out, so one of them takes a trick. That's 1 point: your team can't make the 32.",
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
    "The Professor takes all remaining tricks.",
    "The Professor's 4-4 is the top trump left, so it takes this trick. Then the 6-6 and the 0-0 take the last tricks.",
  ],
  [
    3,
    { kind: "sweep", keys: ["64", "54", "11"], answers: [{ suit: "trump", tile: "64" }], trumpsOut: 1 },
    "The Professor takes all remaining tricks.",
    "Whatever you lead, The Professor takes it with the 6-4, the top trump left. Then The Professor leads the 5-4 to pull in the last trump, and the 1-1 takes the last trick.",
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
    "The Professor takes all remaining tricks.",
    "Whatever you lead, The Professor can take it: the 1-1 takes a lead of ones; the 6-4 takes a trump or a lead of fives. Then The Professor leads the trumps from the top, and the rest take the last tricks.",
  ],
  [
    3,
    { kind: "sweep", keys: ["11", "20"], trumpsOut: 0 },
    "The Professor takes all remaining tricks.",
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

test("a Nello lay-down says the Nel-O is made and why, its button naming no tile (John, 2026-12-09)", () => {
  const hands: Tile[][] = [
    ["54", "53", "52", "51", "44", "43", "42"],
    ["10", "20", "30", "40", "50", "60", "21"],
    ["66", "65", "64", "63", "62", "61", "55"],
    ["41", "33", "32", "31", "22", "11", "00"],
  ];
  const nello = { kind: "nello", doublesOwnSuit: false } as const;
  const start = inPlay({ hands, bidder: 1, bid: { points: 42, marks: 1, nello: true }, contract: nello });
  // the 6-6 beats the bidder's 6-0 lead: a defender has the lead
  const state = must(must(start, 1, { type: "play", tile: "60" }).state, 2, { type: "play", tile: "66" }).state;
  assert.deepEqual(layDownOffer(fromView(view(state, 1)), null), {
    head: "You can't take a trick: the Nel-O is made.",
    why: "Every domino you have left is lower than every domino still out of its suit, so whatever is led beats it.",
    button: "Lay Down",
  });
  const claim: LayDownClaim = { kind: "nello", keys: ["10"] };
  assert.equal(
    claimWords(fromView(view(state, 0)), 1, claim, null).line,
    "The Professor can't take a trick: the Nel-O is made.",
  );
});

// Texas Moon (John, 2026-12-11): a lay-down says why there too, on the lay-down card and at the hand's end, and the
// last hand's reason can still be asked once the game is over, as when a shoot is laid down to win it.
const MOON_HANDS: PerSeat<readonly Tile[]> = [
  ["66", "65", "64", "63", "62", "61", "55"],
  ["54", "53", "52", "51", "44", "22", "21"],
  ["43", "42", "41", "33", "32", "31", "11"],
];
const MOON_SIXES = { kind: "pip", pip: 6 } as const;

test("a Texas Moon lay-down says why on its card, at the hand's end, and at the game's end it won", () => {
  const five = moonInPlay({
    hands: MOON_HANDS,
    widow: "00",
    bidder: 0,
    bid: { tricks: 5, shoot: false },
    contract: MOON_SIXES,
  });
  const offer = layDownOffer(fromView(moonView(five, 0)), null);
  assert.equal(offer.head, "You take all remaining tricks.");
  assert.ok(offer.why !== null && offer.why.length > 0);
  const handOver = applyMoon(five, 0, { type: "layDown" });
  assert.ok(handOver.ok && handOver.state.phase === "handOver");
  const end = panelOf(fromView(moonView(handOver.state, 1)), null, true);
  assert.ok(end?.kind === "handEnd" && end.end.why?.line === "The Professor takes all remaining tricks.");
  const shoot = moonInPlay({
    hands: MOON_HANDS,
    widow: "00",
    bidder: 0,
    bid: { tricks: 7, shoot: true },
    contract: MOON_SIXES,
  });
  const won = applyMoon(shoot, 0, { type: "layDown" });
  assert.ok(won.ok && won.state.phase === "gameOver", "a made shoot wins the game");
  const over = panelOf(fromView(moonView(won.state, 1)), null, true);
  assert.ok(
    over?.kind === "gameEnd" && over.why?.line === "The Professor takes all remaining tricks.",
    JSON.stringify(over),
  );
  assert.ok(over.why.why.length > 0, "and why, behind Why?");
});
