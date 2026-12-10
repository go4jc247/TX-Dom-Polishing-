// The study's Deep mode (John, 2026-12-09): random Tennessee 51 hands rather than chosen shapes, to learn the odds of
// every bid on hands of every kind. Hand N is the same six tiles on every phone; the bot names its trump as it would
// after winning the bid; then each game reshuffles the other 30 tiles (game G of hand N is the same deal everywhere)
// and plays the deal once at each bid level, the bots playing to that bid. A level counts as made when the hand ends
// made. The hand's shape (trumps, doubles, offs, voids, count) is worked out later from its tiles and trump.

import type { Contract } from "../engine/core/contract.ts";
import { chooseAction } from "../engine/ai/bot.ts";
import { seedRng, shuffle } from "../engine/rng.ts";
import type { PerSeat } from "../engine/seats.ts";
import type { Tile } from "../engine/tiles.ts";
import { DOUBLE_SEVEN } from "../engine/tiles.ts";
import { apply, newGame } from "../engine/t42/game.ts";
import { DEFAULT_OPTIONS } from "../engine/t42/options.ts";
import type { BidEntry, GameState } from "../engine/t42/state.ts";
import { view } from "../engine/t42/view.ts";
import { TN51 } from "../engine/tn51/ruleset.ts";

/** The bid levels each deal is played at; 51 is all points, bid for two marks. */
export const LEVELS: readonly number[] = [34, 37, 40, 43, 46, 51];
/** How many hands Deep mode numbers: more than any night can play. */
export const DEEP_HANDS = 10_000_000;
/** Seed words that mark Deep mode's deals apart from any game's and the sweep study's. */
const HAND_MARK = 0xd1;
const DEAL_MARK = 0xd2;

export interface DeepTally {
  /** The bot's trump for the hand, in a word (`contractWord`). */
  readonly trump: string;
  readonly games: number;
  /** Games made at each of `LEVELS`, in order. */
  readonly made: readonly number[];
}

export const NO_DEEP: DeepTally = { trump: "", games: 0, made: LEVELS.map(() => 0) };

export function addDeep(a: DeepTally, b: DeepTally): DeepTally {
  const made = a.made.map((m, i) => m + (b.made[i] ?? 0));
  return { trump: b.trump === "" ? a.trump : b.trump, games: a.games + b.games, made };
}

/** Hand `id`: six tiles from its own shuffle of the set, highest first as dealt. */
export function deepHand(id: number): Tile[] {
  const [tiles] = shuffle(DOUBLE_SEVEN, seedRng([id + 1, 0, HAND_MARK, 3]));
  return tiles.slice(0, TN51.handSize);
}

const entryAt = (points: number): BidEntry => ({
  seat: 0,
  bid: { points, marks: points === TN51.allPoints ? 2 : 1, nello: false },
});

/** The table for hand `id`, game `game`: the hand at seat 0, which won the bid at `points`; the rest dealt. */
function tableFor(hand: readonly Tile[], id: number, game: number, points: number): GameState {
  const rest = DOUBLE_SEVEN.filter((t) => !hand.includes(t));
  const [shuffled] = shuffle(rest, seedRng([id + 1, game + 1, DEAL_MARK, 4]));
  const hands = [0, 1, 2, 3, 4, 5].map((s) => (s === 0 ? hand : shuffled.slice((s - 1) * 6, s * 6)));
  const entry = entryAt(points);
  return {
    ...newGame(TN51, DEFAULT_OPTIONS, [1, 0, 0, 0]).state,
    phase: "contract",
    hands: hands as unknown as PerSeat<readonly Tile[]>,
    bids: [entry],
    high: entry,
    turn: 0,
  };
}

/** The contract the bot names for this hand after winning the bid at 34 (it sees only its own tiles). */
export function deepContract(id: number): Contract {
  const state = tableFor(deepHand(id), id, 0, TN51.minBid);
  const action = chooseAction(view(state, 0));
  return action?.type === "contract" ? action.contract : { kind: "pip", pip: 7 };
}

/** The contract in a word: the trump pip, or the contract's kind. */
export function contractWord(c: Contract): string {
  return c.kind === "pip" ? String(c.pip) : c.kind;
}

/** Whether the bid at `points` is made on this deal, the bots playing every seat. */
function madeAt(hand: readonly Tile[], id: number, game: number, points: number, contract: Contract): boolean {
  const named = apply(tableFor(hand, id, game, points), 0, { type: "contract", contract });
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
export function playDeep(id: number, from: number, to: number): DeepTally {
  const hand = deepHand(id);
  const contract = deepContract(id);
  const made = LEVELS.map(() => 0);
  for (let g = from; g < to; g++)
    LEVELS.forEach((points, i) => {
      if (madeAt(hand, id, g, points, contract)) made[i] = (made[i] ?? 0) + 1;
    });
  return { trump: contractWord(contract), games: to - from, made };
}
