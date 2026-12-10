// The study's Deep mode for the partnership games, Tennessee 51 and Texas 42 (John, 2026-12-09): random hands rather
// than chosen shapes, to learn the odds of every bid on hands of every kind. Hand N is the same six tiles on every phone; the bot names its trump as it would
// after winning the bid; then each game reshuffles the other 30 tiles (game G of hand N is the same deal everywhere)
// and plays the deal once at each bid level, the bots playing to that bid. A level counts as made when the hand ends
// made. The hand's shape (trumps, doubles, offs, voids, count) is worked out later from its tiles and trump.

import type { Contract } from "../engine/core/contract.ts";
import type { BiddingModel } from "../engine/ai/bidding.ts";
import { chanceWith } from "../engine/ai/bidding.ts";
import { chooseAction } from "../engine/ai/bot.ts";
import { T42_BIDDING } from "../engine/ai/t42/weights.ts";
import { TN51_BIDDING } from "../engine/ai/tn51/weights.ts";
import { seedRng, shuffle } from "../engine/rng.ts";
import type { PerSeat } from "../engine/seats.ts";
import type { Tile } from "../engine/tiles.ts";

import { apply, newGame } from "../engine/t42/game.ts";
import { DEFAULT_OPTIONS } from "../engine/t42/options.ts";
import type { Ruleset } from "../engine/t42/ruleset.ts";
import { T42 } from "../engine/t42/ruleset.ts";
import type { BidEntry, GameState } from "../engine/t42/state.ts";
import { view } from "../engine/t42/view.ts";
import { TN51 } from "../engine/tn51/ruleset.ts";

/** One game's Deep mode: its rules, the bid levels each deal is played at (the top one is all points, bid for two
 * marks), and a seed word that keeps its hands apart from the other games'. */
export interface DeepGame {
  readonly rules: Ruleset;
  /** The fitted model the bots judge hands by, for ranking the runner-up trump. */
  readonly model: BiddingModel;
  readonly levels: readonly number[];
  readonly mark: number;
  /** The seed word for each game's deal of the other tiles. */
  readonly dealMark: number;
}

export const DEEP_TN51: DeepGame = {
  rules: TN51,
  model: TN51_BIDDING,
  levels: [34, 37, 40, 43, 46, 51],
  mark: 0xd1,
  dealMark: 0xd2,
};
export const DEEP_T42: DeepGame = {
  rules: T42,
  model: T42_BIDDING,
  levels: [30, 32, 35, 38, 42],
  mark: 0x42,
  dealMark: 0x43,
};

/** Tennessee 51's levels, for the tests and the results file's default. */
export const LEVELS: readonly number[] = DEEP_TN51.levels;
/** How many hands Deep mode numbers: more than any night can play. */
export const DEEP_HANDS = 10_000_000;

export interface DeepTally {
  /** The bot's trump for the hand, in a word (`contractWord`). */
  readonly trump: string;
  /** The runner-up trump also tried, or "" when none came close (Moon: varies with the widow, so "widow"). */
  readonly trump2: string;
  readonly games: number;
  /** Games made at each of the game's levels with the bot's trump. */
  readonly made: readonly number[];
  /** At each level, the games where a runner-up trump was also played on the same deal ... */
  readonly split: readonly number[];
  /** ... how many of those the bot's trump made ... */
  readonly top: readonly number[];
  /** ... and how many the runner-up made. */
  readonly second: readonly number[];
  /** Moon only: games made with each widow, widow by widow, each level in turn (slot * levels + level); else empty. */
  readonly widows: readonly number[];
  /**
   * Moon only: what the bot did with each widow at each level, in the same order as `widows`: "keep" (the widow goes
   * back) or the tile it threw away, then the trump it named, as "54/noTrump". Its choice rests only on its own tiles
   * and the widow, so it is the same every game with that widow. Empty where not recorded.
   */
  readonly choices: readonly string[];
}

export const noDeep = (levels: readonly number[], widows = 0): DeepTally => {
  const zero = levels.map(() => 0);
  const slots = Array.from({ length: widows * levels.length }, () => 0);
  return {
    trump: "",
    trump2: "",
    games: 0,
    made: zero,
    split: zero,
    top: zero,
    second: zero,
    widows: slots,
    choices: [],
  };
};

export const NO_DEEP: DeepTally = noDeep([]);

const sum = (a: readonly number[], b: readonly number[]): number[] =>
  (a.length >= b.length ? a : b).map((_, i) => (a[i] ?? 0) + (b[i] ?? 0));

export function addDeep(a: DeepTally, b: DeepTally): DeepTally {
  return {
    trump: b.trump === "" ? a.trump : b.trump,
    trump2: b.trump2 === "" ? a.trump2 : b.trump2,
    games: a.games + b.games,
    made: sum(a.made, b.made),
    split: sum(a.split, b.split),
    top: sum(a.top, b.top),
    second: sum(a.second, b.second),
    widows: sum(a.widows, b.widows),
    choices: b.choices.length > 0 ? b.choices : a.choices,
  };
}

/** A runner-up trump is tried when the bot judges its chance within this much of its pick's (John, 2026-12-09). */
export const CLOSE = 0.15;
/** ... and at least this. */
export const WORTH_TRYING = 0.1;

/** Hand `id` of a game: its hand size of tiles from the hand's own shuffle of the set. */
export function deepHand(id: number, game: DeepGame = DEEP_TN51): Tile[] {
  const [tiles] = shuffle(game.rules.tiles, seedRng([id + 1, 0, game.mark, 3]));
  return tiles.slice(0, game.rules.handSize);
}

const entryAt = (rules: Ruleset, points: number): BidEntry => ({
  seat: 0,
  bid: { points, marks: points === rules.allPoints ? 2 : 1, nello: false },
});

/** The table for hand `id`, game `game`: the hand at seat 0, which won the bid at `points`; the rest dealt. */
export function tableFor(dg: DeepGame, hand: readonly Tile[], id: number, game: number, points: number): GameState {
  const { rules } = dg;
  const size = rules.handSize;
  const rest = rules.tiles.filter((t) => !hand.includes(t));
  const [shuffled] = shuffle(rest, seedRng([id + 1, game + 1, dg.dealMark, 4]));
  const seats = Array.from({ length: rules.seatRing.seats }, (_, s) => s);
  const hands = seats.map((s) => (s === 0 ? hand : shuffled.slice((s - 1) * size, s * size)));
  const entry = entryAt(rules, points);
  return {
    ...newGame(rules, DEFAULT_OPTIONS, [1, 0, 0, 0]).state,
    phase: "contract",
    hands: hands as unknown as PerSeat<readonly Tile[]>,
    bids: [entry],
    high: entry,
    turn: 0,
  };
}

/** The contract the bot names for this hand after winning the lowest bid (it sees only its own tiles). */
export function deepContract(id: number, dg: DeepGame = DEEP_TN51): Contract {
  return contractsFor(id, dg)[0] ?? { kind: "pip", pip: 7 };
}

/**
 * The contracts tried for hand `id`: the bot's own pick, then the runner-up of every other contract the game allows
 * (each trump, doubles and no trump), by the bot's judged chance at the lowest bid, when it comes close.
 */
export function contractsFor(id: number, dg: DeepGame = DEEP_TN51): Contract[] {
  const hand = deepHand(id, dg);
  const seen = view(tableFor(dg, hand, id, 0, dg.rules.minBid), 0);
  const action = chooseAction(seen);
  const pick: Contract = action?.type === "contract" ? action.contract : { kind: "pip", pip: 7 };
  const choices = seen.legal.flatMap((a) => (a.type === "contract" && a.contract.kind !== "nello" ? [a.contract] : []));
  return [pick, ...runnerUp(choices, pick, (c) => chanceWith(dg, hand, c, dg.rules.minBid))];
}

/** Of `choices` other than `pick`, the one judged likeliest, if it is close enough to `pick` to try. */
export function runnerUp(choices: readonly Contract[], pick: Contract, chance: (c: Contract) => number): Contract[] {
  const named = JSON.stringify(pick);
  let best: Contract | null = null;
  let bestChance = -1;
  for (const c of choices) {
    const p = JSON.stringify(c) === named ? -1 : chance(c);
    if (p > bestChance) [best, bestChance] = [c, p];
  }
  const close = bestChance >= Math.max(WORTH_TRYING, chance(pick) - CLOSE);
  return best !== null && close ? [best] : [];
}

/** The contract in a word: the trump pip, or the contract's kind. */
export function contractWord(c: Contract): string {
  if (c.kind === "doubles") return c.followMe ? "doubles" : "doubles-high";
  return c.kind === "pip" ? String(c.pip) : c.kind;
}

/** Whether the bid at `points` is made on this deal, the bots playing every seat. */
function madeAt(dg: DeepGame, id: number, game: number, points: number, contract: Contract): boolean {
  const named = apply(tableFor(dg, deepHand(id, dg), id, game, points), 0, { type: "contract", contract });
  if (!named.ok) throw new Error(`the study's contract was refused: ${named.message}`);
  let state = named.state;
  while (state.phase === "play") {
    const action = chooseAction(view(state, state.turn)) ?? view(state, state.turn).legal[0];
    if (action === undefined) break;
    const result = apply(state, state.turn, action);
    if (!result.ok) throw new Error(`the study's move was refused: ${result.message}`);
    state = result.state;
  }
  return state.result?.outcome === "made";
}

/** Games `from` up to (not including) `to` of hand `id`, each played at every level with the bot's trump, and with
 * the runner-up on the same deal when there is one. */
export function playDeep(id: number, from: number, to: number, dg: DeepGame = DEEP_TN51): DeepTally {
  const [pick = { kind: "pip", pip: 7 }, second] = contractsFor(id, dg);
  const zero = dg.levels.map(() => 0);
  const made = [...zero];
  const other = [...zero];
  for (let g = from; g < to; g++)
    dg.levels.forEach((points, i) => {
      if (madeAt(dg, id, g, points, pick)) made[i] = (made[i] ?? 0) + 1;
      if (second !== undefined && madeAt(dg, id, g, points, second)) other[i] = (other[i] ?? 0) + 1;
    });
  const tried = second === undefined ? zero : dg.levels.map(() => to - from);
  const trump2 = second === undefined ? "" : contractWord(second);
  const top = second ? made : zero;
  return {
    trump: contractWord(pick),
    trump2,
    games: to - from,
    made,
    split: tried,
    top,
    second: other,
    widows: [],
    choices: [],
  };
}
