// The study's Moon discard check (John, 2026-12-09): with the widow, the bid winner holds eight tiles and throws one
// away, the widow itself (keeping the hand) or any of its own seven. So for each of a hand's 15 widows, all 8 choices
// are played: 120 options, the bot naming its trump for each and playing on, at every bid. Game G of widow W is the
// main Moon study's game 15G + W, so every option plays the very same deals, and the bot's own choice (the main
// study's) can be compared with the best one.

import { applyMoon } from "../engine/moon/game.ts";
import type { MoonAction } from "../engine/moon/state.ts";
import type { Tile } from "../engine/tiles.ts";
import type { DeepTally } from "./deep.ts";
import { MOON_LEVELS, moonChoices, moonHand, moonWidows, playOn, tableFor, WIDOWS } from "./deep-moon.ts";

/** Choices with each widow: throw the widow back, or throw away one of the hand's seven. */
export const DISCARDS = 8;
/** Options a hand is checked with: every widow, every discard. */
export const OPTIONS = WIDOWS * DISCARDS;

/** The options' names, widow by widow: "53-keep", then "53-x64" for throwing the 6-4 away with the 5-3 as widow. */
export function optionNames(id: number): string[] {
  const hand = moonHand(id);
  return moonWidows(id).flatMap((w) => [`${w}-keep`, ...hand.map((t) => `${w}-x${t}`)]);
}

/** Option `option` (0: keep, then each of the hand's tiles in order) as the bid winner's move. */
function moveFor(hand: readonly Tile[], option: number): MoonAction {
  const tile = hand[option - 1];
  return option === 0 || tile === undefined ? { type: "keep" } : { type: "swap", tile };
}

/** Whether option `o` (widow o / 8, discard o % 8) made the bid on game `game`, the bot naming trump and playing on. */
function madeWith(hand: readonly Tile[], id: number, game: number, o: number, level: number): boolean {
  const start = tableFor(hand, id, WIDOWS * game + Math.floor(o / DISCARDS), level);
  const moved = applyMoon(start, 0, moveFor(hand, o % DISCARDS));
  if (!moved.ok) throw new Error(`the study's widow move was refused: ${moved.message}`);
  return playOn(moved.state, null).result?.made === true;
}

/** The option the bot itself chose, from its choice ("keep/4" or "64/noTrump"). */
export function optionOf(hand: readonly Tile[], choice: string): number {
  const given = choice.split("/")[0] ?? "keep";
  return given === "keep" ? 0 : hand.indexOf(given as Tile) + 1;
}

/** Games `from` up to `to` of every option of Moon hand `id`, at every bid. */
export function playMoonCheck(id: number, from: number, to: number): DeepTally {
  const hand = moonHand(id);
  const k = MOON_LEVELS.length;
  const widows = Array.from({ length: OPTIONS * k }, () => 0);
  for (let g = from; g < to; g++)
    for (let o = 0; o < OPTIONS; o++)
      MOON_LEVELS.forEach((level, i) => {
        if (madeWith(hand, id, g, o, level)) widows[o * k + i] = (widows[o * k + i] ?? 0) + 1;
      });
  const choices = from === 0 ? moonChoices(id) : [];
  const zero = MOON_LEVELS.map(() => 0);
  const games = to - from;
  // The bot's own makes are its chosen option's counts (`choices`, `optionOf`), so `made` stays empty: summed over 15
  // widows it would exceed the games per option.
  return { trump: "widow", trump2: "", games, made: zero, split: zero, top: zero, second: zero, widows, choices };
}
