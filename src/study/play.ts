// Plays a study hand's games with the bots (John, 2026-12-09): seat 0 holds the hand, has bid all 51 points for two
// marks with its trump named, and leads; the other five seats get the other 30 tiles, shuffled from a seed made of
// the hand's number and the game's number, so game 7 of hand 120 is the same deal on every phone. A game stops at the
// first trick the bidder's team loses (defenders play on rather than lay down): a loss to a trump is a trump-control failure, any other an off-control one.

import { isTrump } from "../engine/core/contract.ts";
import type { Play } from "../engine/core/contract.ts";
import { chooseAction } from "../engine/ai/bot.ts";
import { seedRng, shuffle } from "../engine/rng.ts";
import type { PerSeat } from "../engine/seats.ts";
import { teamOf } from "../engine/seats.ts";
import type { Tile } from "../engine/tiles.ts";
import { DOUBLE_SEVEN } from "../engine/tiles.ts";
import { apply, newGame } from "../engine/t42/game.ts";
import { DEFAULT_OPTIONS } from "../engine/t42/options.ts";
import type { Action, BidEntry, GameEvent, GameState } from "../engine/t42/state.ts";
import { view } from "../engine/t42/view.ts";
import { TN51 } from "../engine/tn51/ruleset.ts";
import type { Combo } from "./combos.ts";

/** A seed word that marks the study's deals apart from any game's. */
const STUDY_MARK = 0x51;

export interface Tally {
  readonly games: number;
  readonly swept: number;
  /** Games whose first lost trick went to a trump. */
  readonly lostToTrump: number;
  /** Games whose first lost trick went to a tile outside trump. */
  readonly lostOther: number;
}

export const NO_GAMES: Tally = { games: 0, swept: 0, lostToTrump: 0, lostOther: 0 };

/** Two tallies of different games added together. */
export function addTally(a: Tally, b: Tally): Tally {
  return {
    games: a.games + b.games,
    swept: a.swept + b.swept,
    lostToTrump: a.lostToTrump + b.lostToTrump,
    lostOther: a.lostOther + b.lostOther,
  };
}

/** Game `game` of hand `combo`: the hand in play at seat 0, the other tiles dealt from the game's own seed. */
export function dealFor(combo: Combo, game: number): GameState {
  const rest = DOUBLE_SEVEN.filter((t) => !combo.hand.includes(t));
  const [shuffled] = shuffle(rest, seedRng([combo.id + 1, game + 1, STUDY_MARK, 2]));
  const hands = [0, 1, 2, 3, 4, 5].map((s) => (s === 0 ? combo.hand : shuffled.slice((s - 1) * 6, s * 6)));
  const entry: BidEntry = { seat: 0, bid: { points: TN51.allPoints, marks: 2, nello: false } };
  return {
    ...newGame(TN51, DEFAULT_OPTIONS, [1, 0, 0, 0]).state,
    phase: "play",
    hands: hands as unknown as PerSeat<readonly Tile[]>,
    bids: [entry],
    high: entry,
    contract: { kind: "pip", pip: combo.pip },
    sittingOut: [],
    turn: 0,
  };
}

/** How a trick ended, if `action` ended one: whether the bidder's team took it, and whether a trump won it. */
function trickEnd(state: GameState, action: Action, events: readonly GameEvent[]): "won" | "trump" | "other" | null {
  const won = events.find((e) => e.type === "trickWon");
  if (won?.type !== "trickWon") return null;
  if (teamOf(won.seat) === 0) return "won";
  const plays: Play[] = action.type === "play" ? [...state.trick, { seat: state.turn, tile: action.tile }] : [];
  const winning = plays.find((p) => p.seat === won.seat);
  return winning !== undefined && state.contract !== null && isTrump(winning.tile, state.contract) ? "trump" : "other";
}

/** The bot's move; a defender plays on rather than lay down, so the trick it was sure of shows who takes it. */
function moveFor(state: GameState): Action | undefined {
  const seen = view(state, state.turn);
  const legal = teamOf(state.turn) === 0 ? seen.legal : seen.legal.filter((a) => a.type !== "layDown");
  return chooseAction({ ...seen, legal }) ?? legal[0];
}

/** One game played out to the first lost trick or the end of the hand. */
export function playOne(combo: Combo, game: number): Tally {
  let state = dealFor(combo, game);
  while (state.phase === "play") {
    const action = moveFor(state);
    if (action === undefined) break;
    const result = apply(state, state.turn, action);
    if (!result.ok) throw new Error(`the study's move was refused: ${result.message}`);
    const end = trickEnd(state, action, result.events);
    if (end === "trump") return { ...NO_GAMES, games: 1, lostToTrump: 1 };
    if (end === "other") return { ...NO_GAMES, games: 1, lostOther: 1 };
    state = result.state;
  }
  const made = state.result?.outcome === "made";
  return { ...NO_GAMES, games: 1, swept: made ? 1 : 0, lostOther: made ? 0 : 1 };
}

/** Games `from` up to (not including) `to` of a hand, added up. */
export function playRange(combo: Combo, from: number, to: number): Tally {
  let tally = NO_GAMES;
  for (let g = from; g < to; g++) tally = addTally(tally, playOne(combo, g));
  return tally;
}
