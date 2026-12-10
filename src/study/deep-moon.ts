// The study's Deep mode for Texas Moon (John, 2026-12-09): a Moon bid is a bet on the widow as well as the hand. The
// widow is one of the 15 tiles the bidder can't see, and some of them help the hand. So the widow is systematic, not
// random: game G of hand N (the same seven tiles on every phone) has the hand's (G mod 15)th unseen tile as its widow,
// so every widow is played equally often and its own make rate shows, and only the other two hands are shuffled
// (game G the same deal everywhere). The bot that won the bid swaps or keeps, names its trump and plays, as in a real hand, once at
// each bid: 4, 5, 6 and 7 tricks (a shoot needs the same seven tricks as a 7, so it is made exactly when the 7 is).
// Once the widow is settled, the runner-up of every other contract (each trump, doubles, no trump), by the bot's own
// judgement, is also played on the same deal when it comes close to the bot's pick (John, 2026-12-09).

import { chooseAction } from "../engine/ai/bot.ts";
import { chanceOf, prospects } from "../engine/ai/moon/judge.ts";
import { MOON_BIDDING } from "../engine/ai/moon/weights.ts";
import type { Contract } from "../engine/core/contract.ts";
import { seedRng, shuffle } from "../engine/rng.ts";
import type { PerSeat } from "../engine/seats.ts";
import type { Tile } from "../engine/tiles.ts";
import { byHighFirst, MOON_SET } from "../engine/tiles.ts";
import { applyMoon, newMoonGame } from "../engine/moon/game.ts";
import type { MoonBid, MoonBidEntry, MoonState } from "../engine/moon/state.ts";
import { MOON_HAND_SIZE } from "../engine/moon/state.ts";
import { moonView } from "../engine/moon/view.ts";
import { DEFAULT_OPTIONS } from "../engine/t42/options.ts";
import type { DeepTally } from "./deep.ts";
import { contractWord, runnerUp } from "./deep.ts";

/** The bids each deal is played at, in tricks. */
export const MOON_LEVELS: readonly number[] = [4, 5, 6, 7];
const HAND_MARK = 0x30;
/** 0x31 dealt the widow at random too (15.72 and 15.73); this layout's deals are new. */
const DEAL_MARK = 0x32;
/** The tiles a Moon hand can't see, each of which can be the widow. */
export const WIDOWS = MOON_SET.length - MOON_HAND_SIZE;

/** Hand `id`: seven tiles from its own shuffle of the Moon set. */
export function moonHand(id: number): Tile[] {
  const [tiles] = shuffle(MOON_SET, seedRng([id + 1, 0, HAND_MARK, 3]));
  return tiles.slice(0, MOON_HAND_SIZE);
}

/** The widows hand `id` is played with, in a fixed order: the tiles it can't see, highest first. */
export function moonWidows(id: number): Tile[] {
  const hand = moonHand(id);
  return MOON_SET.filter((t) => !hand.includes(t)).sort(byHighFirst);
}

const bidAt = (level: number): MoonBid => ({ tricks: level, shoot: false });

/** Game `game` of hand `id` with seat 0 holding the bid at `level`, about to swap or keep. */
export function tableFor(hand: readonly Tile[], id: number, game: number, level: number): MoonState {
  const unseen = moonWidows(id);
  const widow = unseen[game % WIDOWS] ?? unseen[0] ?? "00";
  const [others] = shuffle(
    unseen.filter((t) => t !== widow),
    seedRng([id + 1, game + 1, DEAL_MARK, 4]),
  );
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

/** Plays on with the bots until the hand ends or reaches `until`. */
export function playOn(start: MoonState, until: MoonState["phase"] | null): MoonState {
  let state = start;
  while (state.phase !== until && (state.phase === "widow" || state.phase === "contract" || state.phase === "play")) {
    const seen = moonView(state, state.turn);
    const action = chooseAction(seen) ?? seen.legal[0];
    if (action === undefined) break;
    const result = applyMoon(state, state.turn, action);
    if (!result.ok) throw new Error(`the study's Moon move was refused: ${result.message}`);
    state = result.state;
  }
  return state;
}

/** Whether naming `contract` and playing on makes the bid. */
function madeWith(state: MoonState, contract: Contract): boolean {
  const named = applyMoon(state, 0, { type: "contract", contract });
  if (!named.ok) throw new Error(`the study's Moon contract was refused: ${named.message}`);
  return playOn(named.state, null).result?.made === true;
}

/** The bot's trump once the widow is settled, and the runner-up when it comes close. */
function contractsAt(state: MoonState): Contract[] {
  const seen = moonView(state, 0);
  const action = chooseAction(seen);
  const bid = state.high?.bid;
  if (action?.type !== "contract" || bid === undefined || bid === null || seen.widow === null) return [];
  const choices = seen.legal.flatMap((a) => (a.type === "contract" && a.contract.kind !== "nello" ? [a.contract] : []));
  const judged = prospects(MOON_BIDDING, { tiles: seen.hand, shown: seen.widow }, choices);
  const chance = (c: Contract): number => {
    const p = judged.find((j) => JSON.stringify(j.contract) === JSON.stringify(c));
    return p === undefined ? 0 : chanceOf(MOON_BIDDING, p, bid);
  };
  return [action.contract, ...runnerUp(choices, action.contract, chance)];
}

/** One deal at one bid: whether the bot's trump made it, and the runner-up's result when one was tried. */
function playLevel(hand: readonly Tile[], id: number, game: number, level: number): [boolean, boolean | null] {
  const settled = playOn(tableFor(hand, id, game, level), "contract");
  const [pick, second] = contractsAt(settled);
  if (pick === undefined) return [settled.result?.made === true, null];
  return [madeWith(settled, pick), second === undefined ? null : madeWith(settled, second)];
}

/** What the bot does at the widow and trump with `widow` at `level`: "keep" or the tile thrown away, then the trump. */
function choiceAt(hand: readonly Tile[], id: number, slot: number, level: number): string {
  const start = tableFor(hand, id, slot, level);
  const move = chooseAction(moonView(start, 0));
  const settled = playOn(start, "contract");
  const named = chooseAction(moonView(settled, 0));
  const kept = move?.type === "swap" ? move.tile : "keep";
  return `${kept}/${named?.type === "contract" ? contractWord(named.contract) : "?"}`;
}

/** The bot's widow and trump choices for every widow at every level, widow by widow (`DeepTally.choices`). */
export function moonChoices(id: number): string[] {
  const hand = moonHand(id);
  return Array.from({ length: WIDOWS }, (_, slot) =>
    MOON_LEVELS.map((level) => choiceAt(hand, id, slot, level)),
  ).flat();
}

/** Games `from` up to (not including) `to` of Moon hand `id`, each played at every bid. */
export function playDeepMoon(id: number, from: number, to: number): DeepTally {
  const hand = moonHand(id);
  const zero = (): number[] => MOON_LEVELS.map(() => 0);
  const [made, split, top, second] = [zero(), zero(), zero(), zero()];
  const widows = Array.from({ length: WIDOWS * MOON_LEVELS.length }, () => 0);
  const add = (row: number[], i: number, yes: boolean): void => {
    if (yes) row[i] = (row[i] ?? 0) + 1;
  };
  for (let g = from; g < to; g++)
    MOON_LEVELS.forEach((level, i) => {
      const [mine, other] = playLevel(hand, id, g, level);
      add(made, i, mine);
      add(widows, (g % WIDOWS) * MOON_LEVELS.length + i, mine);
      if (other === null) return;
      add(split, i, true);
      add(top, i, mine);
      add(second, i, other);
    });
  const choices = from === 0 ? moonChoices(id) : [];
  return { trump: "widow", trump2: "widow", games: to - from, made, split, top, second, widows, choices };
}
