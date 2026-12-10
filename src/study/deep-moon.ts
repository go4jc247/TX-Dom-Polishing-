// The study's Deep mode for Texas Moon (John, 2026-12-09): a Moon bid is a bet on the widow as well as the hand. The
// widow is one of the 15 tiles the bidder can't see, and some of them help the hand, so hand N (the same seven tiles
// on every phone) is played with a fresh deal of those 15 every game (game G the same everywhere): the widow, then
// the other two hands. The bot that won the bid swaps or keeps, names its trump and plays, as in a real hand, once at
// each bid: 4, 5, 6 and 7 tricks (a shoot needs the same seven tricks as a 7, so it is made exactly when the 7 is).

import { chooseAction } from "../engine/ai/bot.ts";
import { seedRng, shuffle } from "../engine/rng.ts";
import type { PerSeat } from "../engine/seats.ts";
import type { Tile } from "../engine/tiles.ts";
import { MOON_SET } from "../engine/tiles.ts";
import { applyMoon, newMoonGame } from "../engine/moon/game.ts";
import type { MoonBid, MoonBidEntry, MoonState } from "../engine/moon/state.ts";
import { MOON_HAND_SIZE } from "../engine/moon/state.ts";
import { moonView } from "../engine/moon/view.ts";
import { DEFAULT_OPTIONS } from "../engine/t42/options.ts";
import type { DeepTally } from "./deep.ts";

/** The bids each deal is played at, in tricks. */
export const MOON_LEVELS: readonly number[] = [4, 5, 6, 7];
const HAND_MARK = 0x30;
const DEAL_MARK = 0x31;

/** Hand `id`: seven tiles from its own shuffle of the Moon set. */
export function moonHand(id: number): Tile[] {
  const [tiles] = shuffle(MOON_SET, seedRng([id + 1, 0, HAND_MARK, 3]));
  return tiles.slice(0, MOON_HAND_SIZE);
}

const bidAt = (level: number): MoonBid => ({ tricks: level, shoot: false });

/** Game `game` of hand `id` with seat 0 holding the bid at `level`, about to swap or keep. */
function tableFor(hand: readonly Tile[], id: number, game: number, level: number): MoonState {
  const rest = MOON_SET.filter((t) => !hand.includes(t));
  const [shuffled] = shuffle(rest, seedRng([id + 1, game + 1, DEAL_MARK, 4]));
  const [widow = rest[0] ?? hand[0] ?? "00", ...others] = shuffled;
  const hands = [hand, others.slice(0, MOON_HAND_SIZE), others.slice(MOON_HAND_SIZE)];
  const entry: MoonBidEntry = { seat: 0, bid: bidAt(level) };
  return {
    ...newMoonGame(DEFAULT_OPTIONS, [1, 0, 0, 0]).state,
    phase: "widow",
    hands: hands as unknown as PerSeat<readonly Tile[]>,
    widow,
    widowShown: false,
    bids: [entry],
    high: entry,
    turn: 0,
  };
}

/** Whether the bid at `level` is made on this deal, the bots playing every seat from the widow on. */
function madeAt(hand: readonly Tile[], id: number, game: number, level: number): boolean {
  let state = tableFor(hand, id, game, level);
  while (state.phase === "widow" || state.phase === "contract" || state.phase === "play") {
    const seen = moonView(state, state.turn);
    const action = chooseAction(seen) ?? seen.legal[0];
    if (action === undefined) break;
    const result = applyMoon(state, state.turn, action);
    if (!result.ok) throw new Error(`the study's Moon move was refused: ${result.message}`);
    state = result.state;
  }
  return state.result?.made === true;
}

/** Games `from` up to (not including) `to` of Moon hand `id`, each played at every bid. */
export function playDeepMoon(id: number, from: number, to: number): DeepTally {
  const hand = moonHand(id);
  const made = MOON_LEVELS.map(() => 0);
  for (let g = from; g < to; g++)
    MOON_LEVELS.forEach((level, i) => {
      if (madeAt(hand, id, g, level)) made[i] = (made[i] ?? 0) + 1;
    });
  return { trump: "widow", games: to - from, made };
}
