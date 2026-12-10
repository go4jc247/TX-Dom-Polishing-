// The study's Deep mode for the partnership games, Tennessee 51 and Texas 42 (John, 2026-12-09): random hands rather
// than chosen shapes, to learn the odds of every bid on hands of every kind. Hand N is the same six tiles on every phone; the bot names its trump as it would
// after winning the bid; then each game reshuffles the other 30 tiles (game G of hand N is the same deal everywhere)
// and plays the deal once at each bid level, the bots playing to that bid. A level counts as made when the hand ends
// made. The hand's shape (trumps, doubles, offs, voids, count) is worked out later from its tiles and trump.

import type { Contract } from "../engine/core/contract.ts";
import { chooseAction } from "../engine/ai/bot.ts";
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
  readonly levels: readonly number[];
  readonly mark: number;
  /** The seed word for each game's deal of the other tiles. */
  readonly dealMark: number;
}

export const DEEP_TN51: DeepGame = { rules: TN51, levels: [34, 37, 40, 43, 46, 51], mark: 0xd1, dealMark: 0xd2 };
export const DEEP_T42: DeepGame = { rules: T42, levels: [30, 32, 35, 38, 42], mark: 0x42, dealMark: 0x43 };

/** Tennessee 51's levels, for the tests and the results file's default. */
export const LEVELS: readonly number[] = DEEP_TN51.levels;
/** How many hands Deep mode numbers: more than any night can play. */
export const DEEP_HANDS = 10_000_000;

export interface DeepTally {
  /** The bot's trump for the hand, in a word (`contractWord`). */
  readonly trump: string;
  readonly games: number;
  /** Games made at each of `LEVELS`, in order. */
  readonly made: readonly number[];
}

export const NO_DEEP: DeepTally = { trump: "", games: 0, made: [] };

export const noDeep = (levels: readonly number[]): DeepTally => ({ trump: "", games: 0, made: levels.map(() => 0) });

export function addDeep(a: DeepTally, b: DeepTally): DeepTally {
  const longer = a.made.length >= b.made.length ? a.made : b.made;
  const made = longer.map((_, i) => (a.made[i] ?? 0) + (b.made[i] ?? 0));
  return { trump: b.trump === "" ? a.trump : b.trump, games: a.games + b.games, made };
}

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
function tableFor(dg: DeepGame, hand: readonly Tile[], id: number, game: number, points: number): GameState {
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
  const state = tableFor(dg, deepHand(id, dg), id, 0, dg.rules.minBid);
  const action = chooseAction(view(state, 0));
  return action?.type === "contract" ? action.contract : { kind: "pip", pip: 7 };
}

/** The contract in a word: the trump pip, or the contract's kind. */
export function contractWord(c: Contract): string {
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

/** Games `from` up to (not including) `to` of hand `id`, each played at every level. */
export function playDeep(id: number, from: number, to: number, dg: DeepGame = DEEP_TN51): DeepTally {
  const contract = deepContract(id, dg);
  const made = dg.levels.map(() => 0);
  for (let g = from; g < to; g++)
    dg.levels.forEach((points, i) => {
      if (madeAt(dg, id, g, points, contract)) made[i] = (made[i] ?? 0) + 1;
    });
  return { trump: contractWord(contract), games: to - from, made };
}
