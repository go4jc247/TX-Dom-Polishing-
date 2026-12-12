// Texas Moon bots: whole games of three bots, every move legal and the same for the same view; a bot against random
// players and against the placeholder that played before it; the widow trade and trump played out; and small
// positions: bidding and shooting, trump, the face-up widow tile read as out of play, leaving a sure trick to the other
// player against the bidder.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { PerSeat, Seat } from "../../../../src/engine/seats.ts";
import type { Trick } from "../../../../src/engine/core/trick.ts";
import { seatsOf } from "../../../../src/engine/seats.ts";
import type { Tile } from "../../../../src/engine/tiles.ts";
import { isTrump } from "../../../../src/engine/core/contract.ts";
import { chooseAction } from "../../../../src/engine/ai/bot.ts";
import { chooseMoonBid } from "../../../../src/engine/ai/moon/bidding.ts";
import type { MoonHand } from "../../../../src/engine/ai/moon/judge.ts";
import { handsWithWidow } from "../../../../src/engine/ai/moon/judge.ts";
import { knowMoon } from "../../../../src/engine/ai/moon/play.ts";
import { shortlist, widowTrade } from "../../../../src/engine/ai/moon/player.ts";
import { opponentsMayHoldTrump } from "../../../../src/engine/ai/play.ts";
import { MOON_BIDDING } from "../../../../src/engine/ai/moon/weights.ts";
import { moonContractChoices } from "../../../../src/engine/moon/bidding.ts";
import type { MoonAction, MoonBid, MoonEvent, MoonState } from "../../../../src/engine/moon/state.ts";
import { MOON_SEAT_RING } from "../../../../src/engine/moon/state.ts";
import type { MoonView } from "../../../../src/engine/moon/view.ts";
import { moonView } from "../../../../src/engine/moon/view.ts";
import { DEFAULT_OPTIONS } from "../../../../src/engine/t42/options.ts";
import { randomPlayer } from "../t42/fixtures.ts";
import type { MoonChooser } from "../moon/fixtures.ts";
import { inTurn, moonInPlay, newMoon, playMoonGame, SHOOT, tricks } from "../moon/fixtures.ts";
import { games } from "../../scale.ts";

/** The bot as a Texas Moon player. */
const bot: MoonChooser = (seatView) => {
  const action = chooseAction(seatView);
  if (action !== null && !seatView.legal.some((move) => JSON.stringify(move) === JSON.stringify(action))) {
    assert.fail(`${JSON.stringify(action)} is not one of the legal moves`);
  }
  return action;
};

/** The bot, checked at every move: the same view gets the same move. */
const checkedBot: MoonChooser = (seatView) => {
  const action = bot(seatView);
  assert.deepEqual(chooseAction(seatView), action, "the same view gets the same move");
  return action;
};

const threeBots: PerSeat<MoonChooser> = seatsOf(MOON_SEAT_RING).map(() => checkedBot);

test("three Moon bots play whole games to 21, every move legal and repeatable, and the same seed plays the same game", () => {
  for (let seed = 1; seed <= games(3, 20); seed++) {
    const game = playMoonGame(seed, threeBots);
    assert.notEqual(game.state.winner, null);
    if (seed <= games(1, 3)) assert.deepEqual(playMoonGame(seed, threeBots).events, game.events);
  }
});

/** The choices an event shows: a widow traded or kept; a hand's contract kind, and its bid made or set. */
function choicesShown(e: MoonEvent): string[] {
  if (e.type === "widowShown") return [e.swapped ? "swap" : "keep"];
  if (e.type !== "handEnded") return [];
  const { bid, made, contract } = e.result;
  return [contract.kind, `${bid.shoot ? "shoot" : "plain"} ${made ? "made" : "set"}`];
}

test("Moon bots bid, trade for the widow or keep, shoot sometimes and make most of their bids", () => {
  const seen = new Map<string, number>();
  for (let seed = 1; seed <= games(8, 40); seed++) {
    const shown = playMoonGame(seed, [bot, bot, bot]).events.flatMap(choicesShown);
    for (const key of shown) seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  const made = seen.get("plain made") ?? 0;
  const set = seen.get("plain set") ?? 0;
  assert.ok(made > 2 * set, `plain bids made ${made}, set ${set}`);
  assert.ok((seen.get("shoot made") ?? 0) > 0, "bots should shoot the moon and make some");
  for (const key of ["swap", "keep", "pip"]) assert.ok(seen.has(key), `bots should ${key}`);
});

/** How many of `count` seeded games a lone bot wins against two `rival`s, taking each seat in turn. */
function loneBotWins(count: number, rival: (seed: number) => MoonChooser): number {
  let wins = 0;
  for (let seed = 1; seed <= count; seed++) {
    const other = rival(seed);
    const players = seatsOf(MOON_SEAT_RING).map((s) => (s === seed % 3 ? bot : other));
    if (playMoonGame(seed, players).state.winner === seed % 3) wins++;
  }
  return wins;
}

// Measured over 1000 seeded games, the bot taking each seat in turn: alone against two random players it won 97%, and
// 97% against two placeholders (the first legal move). A seat's fair share is a third; the tests ask for four in five.
const WIN_RATE_GAMES = games(15, 300);

test("a Moon bot alone beats two random players", () => {
  const wins = loneBotWins(WIN_RATE_GAMES, (seed) => randomPlayer(seed));
  assert.ok(wins >= WIN_RATE_GAMES * 0.8, `the bot won ${wins} of ${WIN_RATE_GAMES}`);
});

test("a Moon bot alone beats two of the placeholder that played before it", () => {
  const placeholder: MoonChooser = (seatView) => seatView.legal[0] ?? null;
  const wins = loneBotWins(WIN_RATE_GAMES, () => placeholder);
  assert.ok(wins >= WIN_RATE_GAMES * 0.8, `the bot won ${wins} of ${WIN_RATE_GAMES}`);
});

/** Seat 0 has won the auction of game `seed` with `bid` and sees the widow. */
function widowView(seed: number, bid: MoonBid): MoonView {
  const entry = { seat: 0 as const, bid };
  const state: MoonState = { ...newMoon(seed), phase: "widow", bids: [entry], high: entry, turn: 0 };
  return moonView(state, 0);
}

const CONTRACTS = moonContractChoices(DEFAULT_OPTIONS);

/**
 * Checks the bot's widow choice in game `seed` for `bid`: it is one of the plans its formula shortlisted (keeping, or a
 * trade), which are then played out (odds.ts), and its move is that choice. Returns whether it traded.
 */
function checkWidowChoice(seed: number, bid: MoonBid): boolean {
  const view = widowView(seed, bid);
  if (view.widow === null) throw new Error("the bid winner should see the widow");
  const hands = handsWithWidow(view.hand, view.widow);
  const gives = hands.map((hand, i) => (i === 0 ? null : hand.shown));
  const given = widowTrade(view);
  const listed = shortlist(view, hands, gives).map((plan) => plan.give);
  assert.ok(listed.includes(given), `deal ${seed}: trading ${given} wasn't shortlisted`);
  assert.deepEqual(chooseAction(view), given === null ? { type: "keep" } : { type: "swap", tile: given });
  return given !== null;
}

test("the widow trade is one the formula shortlisted, and both keeping and trading happen", () => {
  const deals = games(30, 300);
  const choices = Array.from({ length: deals }, (_, d) =>
    [tricks(4), tricks(6), SHOOT].map((b) => [d + 1, b] as const),
  );
  const trades = choices.flat().filter(([seed, bid]) => checkWidowChoice(seed, bid)).length;
  assert.ok(trades > 0 && trades < deals * 3, `traded ${trades} times in ${deals * 3}`);
});

test("the bid winner plays its plans out: it keeps its fours rather than break them for no trump (John)", () => {
  // 64 00 54 55 33 41 32 with the 6-6 in the widow, bid 5: the formula alone threw the 4-1 for no trump, which made
  // 55% of new deals; throwing the 3-2 and naming fours made 97%.
  const others: readonly Tile[] = ["65", "63", "62", "61", "53", "52", "51", "44", "43", "42", "31", "22", "21", "11"];
  const entry = { seat: 0 as const, bid: tricks(5) };
  const hands: PerSeat<readonly Tile[]> = [
    ["64", "00", "54", "55", "33", "41", "32"],
    others.slice(0, 7),
    others.slice(7),
  ];
  const state: MoonState = { ...newMoon(1), phase: "widow", hands, widow: "66", bids: [entry], high: entry, turn: 0 };
  assert.deepEqual(chooseAction(moonView(state, 0)), { type: "swap", tile: "32" });
  const traded = {
    ...state,
    phase: "contract",
    hands: [["64", "00", "54", "55", "33", "41", "66"], hands[1], hands[2]],
    widow: "32",
    widowShown: true,
  } as MoonState;
  assert.deepEqual(chooseAction(moonView(traded, 0)), { type: "contract", contract: { kind: "pip", pip: 4 } });
});

const OPENING: readonly MoonBid[] = [tricks(4), tricks(5), tricks(6), tricks(7), SHOOT];

test("a Moon hand of every six and the double five shoots the moon; a hand of nothing passes", () => {
  const sixes: readonly Tile[] = ["66", "65", "64", "63", "62", "61", "55"];
  assert.deepEqual(chooseMoonBid(MOON_BIDDING, sixes, CONTRACTS, OPENING), SHOOT);
  assert.equal(chooseMoonBid(MOON_BIDDING, ["53", "52", "43", "42", "41", "31", "21"], CONTRACTS, OPENING), null);
});

test("a Moon bot of middling strength bids what it can make, and passes over a 7 it can't beat", () => {
  const fives: readonly Tile[] = ["55", "54", "53", "44", "62", "31", "21"];
  const bid = chooseMoonBid(MOON_BIDDING, fives, CONTRACTS, OPENING);
  assert.ok(bid !== null && !bid.shoot && bid.tricks >= 4 && bid.tricks <= 6, `bid ${JSON.stringify(bid)}`);
  assert.equal(chooseMoonBid(MOON_BIDDING, fives, CONTRACTS, [SHOOT]), null);
});

// Seat 0 bids sixes. The widow, face up, is the 3-3.
const DEAL: PerSeat<readonly Tile[]> = [
  ["66", "65", "64", "63", "21", "11", "31"],
  ["22", "32", "42", "52", "55", "54", "00"],
  ["61", "62", "53", "51", "44", "43", "41"],
];
const SIXES = { kind: "pip", pip: 6 } as const;

function sixesInPlay(): MoonState {
  return moonInPlay({ hands: DEAL, widow: "33", bidder: 0, bid: tricks(5), contract: SIXES });
}

test("a Moon bot names the trump most likely to make its bid: its long run of top sixes", () => {
  const entry = { seat: 0 as const, bid: tricks(5) };
  const state: MoonState = { ...sixesInPlay(), phase: "contract", bids: [entry], high: entry, contract: null };
  assert.deepEqual(chooseAction(moonView(state, 0)), { type: "contract", contract: SIXES });
});

test("the tile face up in the widow spot is out of play: a bidder holding every other trump has none left to draw", () => {
  const hands: PerSeat<readonly Tile[]> = [
    ["66", "65", "64", "63", "62", "21", "11"],
    ["22", "32", "42", "52", "55", "54", "00"],
    ["33", "31", "53", "51", "44", "43", "41"],
  ];
  const k = knowMoon(moonView(moonInPlay({ hands, widow: "61", bidder: 0, bid: tricks(5), contract: SIXES }), 0));
  assert.ok(k.played.has("61") && !k.unseen.includes("61"), "the 6-1 lies face up in the widow spot");
  assert.equal(opponentsMayHoldTrump(k), false);
});

test("a Moon bidder draws trump from the top", () => {
  assert.deepEqual(chooseAction(moonView(sixesInPlay(), 0)), { type: "play", tile: "66" });
});

/** Seat 2's move once the bidder has led the 2-1 from `start` and seat 1 covered it with the 2-2: only a trump beats it. */
function seat2Over22(start: MoonState): MoonAction | null {
  const state = inTurn(start, [
    { type: "play", tile: "21" },
    { type: "play", tile: "22" },
  ]).state;
  return chooseAction(moonView(state, 2));
}

test("against the bidder, a Moon bot leaves a trick the other player surely has, rather than trumping it", () => {
  // Seat 2, out of twos, holds two trumps.
  const action = seat2Over22(sixesInPlay());
  assert.ok(action?.type === "play" && !isTrump(action.tile, SIXES), `seat 2 played ${JSON.stringify(action)}`);
});

test("once the bid is beaten, a Moon bot plays for its own tricks and trumps the other player's", () => {
  // The bidder of all seven has lost a trick, so seat 2 no longer leaves seat 1's 2-2 alone.
  const lost = { ...sixesInPlay(), high: { seat: 0 as const, bid: SHOOT }, bids: [{ seat: 0 as const, bid: SHOOT }] };
  const action = seat2Over22({ ...lost, tricks: [{ winner: 1, points: 1, plays: [] }] });
  assert.ok(action?.type === "play" && isTrump(action.tile, SIXES), `seat 2 played ${JSON.stringify(action)}`);
});

test("at no trump the bidder leads its doubles first, lowest first; with none, its lowest off (John)", () => {
  const NO_TRUMP = { kind: "noTrump" } as const;
  const hands: PerSeat<readonly Tile[]> = [
    ["64", "00", "54", "55", "33", "41", "66"],
    ["65", "63", "62", "61", "53", "52", "51"],
    ["44", "43", "42", "31", "22", "21", "11"],
  ];
  const opened = moonInPlay({ hands, widow: "32", bidder: 0, bid: tricks(5), contract: NO_TRUMP });
  assert.deepEqual(chooseAction(moonView({ ...opened, turn: 0 }, 0)), { type: "play", tile: "00" });
  const noDoubles: PerSeat<readonly Tile[]> = [
    ["64", "54", "41", "62", "53", "43", "21"],
    ["65", "63", "61", "52", "51", "42", "31"],
    ["66", "55", "44", "33", "22", "11", "00"],
  ];
  const plain = moonInPlay({ hands: noDoubles, widow: "32", bidder: 0, bid: tricks(4), contract: NO_TRUMP });
  assert.deepEqual(chooseAction(moonView({ ...plain, turn: 0 }, 0)), { type: "play", tile: "21" });
});

test("last to bid, the bot bids the plain bid that wins the game rather than shoot (John)", () => {
  // A hand the bot shoots with; seat 2 deals, so it bids last, after two passes.
  const strong: readonly Tile[] = ["66", "65", "64", "63", "62", "61", "55"];
  const others: readonly Tile[] = ["54", "53", "52", "51", "44", "22", "21", "43", "42", "41", "33", "32", "31", "11"];
  const hands: PerSeat<readonly Tile[]> = [others.slice(0, 7), others.slice(7), strong];
  const passes = [
    { seat: 0, bid: null },
    { seat: 1, bid: null },
  ] as const;
  const at = (scores: PerSeat<number>, bids: MoonState["bids"]): MoonState => ({
    ...newMoon(1),
    phase: "bidding",
    hands,
    widow: "00",
    dealer: 2,
    turn: 2,
    bids,
    high: null,
    scores,
  });
  const bidOf = (state: MoonState): unknown => chooseAction(moonView(state, 2));
  assert.deepEqual(bidOf(at([0, 0, 0], passes)), { type: "bid", bid: SHOOT }, "7 wouldn't win: it shoots");
  assert.deepEqual(bidOf(at([0, 0, 14], passes)), { type: "bid", bid: tricks(7) }, "7 wins: it bids 7");
  assert.deepEqual(bidOf(at([0, 0, 16], passes)), { type: "bid", bid: tricks(5) }, "5 wins: it bids 5");
  const notLast = { ...at([0, 0, 14], []), dealer: 1 as const };
  assert.deepEqual(bidOf(notLast), { type: "bid", bid: SHOOT }, "with others still to bid, a 7 could be shot over");
});

test("against a shoot, a player who can't follow keeps the tile that beats the bidder's off, not a useless double", () => {
  // John's hand: the bidder (seat 0) led its doubles and now the 2-1, holding the 6-3. Seat 2, void in twos with the
  // 6-5 and 5-5, used to throw the 6-5 and let the 6-3 walk; the 6-5 is the guard, the 5-5 meets nothing.
  const shown = (tiles: readonly string[]): Trick => ({
    plays: tiles.map((tile, seat) => ({ seat: seat as Seat, tile: tile as Tile })),
    winner: 0,
    points: 1,
  });
  const played = [
    ["11", "41", "31"],
    ["33", "43", "32"],
    ["44", "64", "42"],
    ["22", "51", "52"],
    ["66", "53", "61"],
  ].map(shown);
  const hands: PerSeat<readonly Tile[]> = [["63"], ["54"], ["65", "55"]];
  const base = moonInPlay({ hands, widow: "62", bidder: 0, bid: SHOOT, contract: { kind: "noTrump" } });
  const state: MoonState = {
    ...base,
    tricks: played,
    trick: [
      { seat: 0, tile: "21" },
      { seat: 1, tile: "00" },
    ],
    turn: 2,
  };
  assert.deepEqual(chooseAction(moonView(state, 2)), { type: "play", tile: "55" });
});

test("at no trump the bidder saves the doubles that cover its offs for late (John)", () => {
  // 6-3 and 2-1 are the offs: the 6-6 and 2-2 cover them, so the 1-1, 3-3 and 4-4 go first.
  const hands: PerSeat<readonly Tile[]> = [
    ["11", "22", "33", "44", "66", "63", "21"],
    ["00", "43", "41", "51", "64", "54", "53"],
    ["32", "31", "52", "55", "61", "65", "42"],
  ];
  const state = moonInPlay({ hands, widow: "62", bidder: 0, bid: SHOOT, contract: { kind: "noTrump" } });
  assert.deepEqual(chooseAction(moonView(state, 0)), { type: "play", tile: "11" });
  const later = { ...state, hands: [["22", "66", "63", "21"], hands[1], hands[2]] } as MoonState;
  // Two sixes played (the 6-4, 6-1) and no twos: the 6-6 goes before the 2-2, though the 2-2 is lower.
  const sixesGone = {
    ...later,
    tricks: [
      {
        plays: [
          { seat: 1, tile: "64" },
          { seat: 2, tile: "61" },
          { seat: 0, tile: "11" },
        ],
        winner: 0,
        points: 1,
      },
    ],
  } as unknown as MoonState;
  const first = chooseAction(moonView(sixesGone, 0));
  assert.deepEqual(first, { type: "play", tile: "66" }, "the covering double whose suit has more played goes first");
});

test("the bidder saves the double that covers its off, and the off, for last (John)", () => {
  // Twos trump; the 2-2 has drawn the last trumps (the 3-2, 2-1). The 6-6 covers the 6-4, the only off: spare trumps
  // and the 1-1 go first, running the others short, so the 6-5's holder has no low six left to play under the 6-6.
  const hands: PerSeat<readonly Tile[]> = [
    ["62", "52", "42", "11", "66", "64"],
    ["65", "63", "55", "54", "53", "43"],
    ["61", "51", "44", "41", "33", "31"],
  ];
  const drawn: Trick = {
    plays: [
      { seat: 0, tile: "22" },
      { seat: 1, tile: "32" },
      { seat: 2, tile: "21" },
    ],
    winner: 0,
    points: 1,
  };
  const twos = { kind: "pip", pip: 2 } as const;
  const state = { ...moonInPlay({ hands, widow: "00", bidder: 0, bid: SHOOT, contract: twos }), tricks: [drawn] };
  const first = chooseAction(moonView(state, 0));
  assert.ok(
    first?.type === "play" && ["62", "52", "42"].includes(first.tile),
    `a spare trump first: ${JSON.stringify(first)}`,
  );
  const led = (tiles: readonly Tile[]): Trick => ({
    plays: tiles.map((tile, seat) => ({ seat: seat as Seat, tile })),
    winner: 0,
    points: 1,
  });
  const later: PerSeat<readonly Tile[]> = [
    ["11", "66", "64"],
    ["65", "63", "43"],
    ["61", "51", "41"],
  ];
  const tricks = [drawn, led(["62", "55", "44"]), led(["52", "54", "33"]), led(["42", "53", "31"])];
  const late = { ...state, hands: later, tricks } as MoonState;
  assert.deepEqual(chooseAction(moonView(late, 0)), { type: "play", tile: "11" }, "the 1-1 before the 6-6");
});

test("a Moon bot doesn't shoot in a suit whose double it lacks: another hand holds the top trump (John)", () => {
  // Hands the bot shot on with the trump double elsewhere; 11 of 13 failed.
  const hands: Tile[][] = [
    ["65", "61", "51", "41", "33", "31", "21"],
    ["66", "65", "63", "54", "53", "52", "51"],
    ["61", "52", "51", "41", "33", "31", "21"],
    ["61", "51", "42", "41", "31", "22", "21"],
    ["66", "65", "62", "61", "42", "32", "21"],
    ["65", "62", "52", "42", "32", "21", "00"],
  ];
  for (const hand of hands)
    assert.notDeepEqual(chooseMoonBid(MOON_BIDDING, hand, CONTRACTS, OPENING), SHOOT, hand.join(" "));
});
