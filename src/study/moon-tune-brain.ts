// The Texas Moon bidding tuner's brain (John, 2026-12-11): what the rounds played so far have learned, and the bid it
// leads to. John: the bot should bid from the real odds, not its formula's (which called a hand 96% to shoot that made
// about 60%), and from the score: careful when ahead, a Hail Mary when far behind.
//
// Two tables, filled from every hand of every round:
// - the real odds: for each bid (4, 5, 6, 7, shoot) and each tenth of the formula's chance, how often a bid the formula
//   rated so was made;
// - what a score is worth: for each player's score against the best of the others', how often that player went on to
//   win the game; and the same for a player who left the hand to the others (passed or was outbid), as passing is
//   worth less than the score it leaves when the others often shoot.
// The tuned bot weighs each bid it may make (and passing) by its real chance and the worth of the score each outcome
// leaves, and makes the one that gives it the best chance of winning the game.

import type { Seat } from "../engine/seats.ts";

/** Bids the odds are kept for: 4, 5, 6 and 7 tricks, then the shoot. */
export const KINDS = 5;
/** Tenths of the formula's chance. */
export const BINS = 10;
/** Score rows: your score from -21 to 20 in threes; columns: the best other score from 0 to 20 in threes. */
export const MINE = 14;
export const THEIRS = 7;
export const ODDS_SIZE = KINDS * BINS * 2;
export const WORTH_SIZE = MINE * THEIRS * 2;

/** What the rounds so far have learned: made and tried per bid and tenth; won and seen per score, and per score passed. */
export interface Brain {
  readonly odds: readonly number[];
  readonly worth: readonly number[];
  readonly passed: readonly number[];
}

/** The bid's row: 0 to 3 for 4 to 7 tricks, 4 for the shoot. */
export const kindOf = (bid: { readonly tricks: number; readonly shoot: boolean }): number =>
  bid.shoot ? 4 : Math.min(3, Math.max(0, bid.tricks - 4));

export const binOf = (chance: number): number => Math.min(BINS - 1, Math.max(0, Math.floor(chance * BINS)));

/** Where a score is kept: your score and the best of the others'. */
export function cellOf(mine: number, theirs: number): number {
  const row = Math.min(MINE - 1, Math.max(0, Math.floor((mine + 21) / 3)));
  const col = Math.min(THEIRS - 1, Math.max(0, Math.floor(theirs / 3)));
  return row * THEIRS + col;
}

/** How much the formula's own chance counts, as so many hands, until the real ones outnumber it. */
const TRUST = 6;
/** How much the guess of a score's worth counts, as so many games, until real ones outnumber it. */
const GUESS = 8;

/** The real chance of making `bid` when the formula says `judged`: what the rounds saw, the formula's while they saw little. */
export function realChance(brain: Brain, kind: number, judged: number): number {
  const at = (kind * BINS + binOf(judged)) * 2;
  const made = brain.odds[at] ?? 0;
  const tried = brain.odds[at + 1] ?? 0;
  return (made + judged * TRUST) / (tried + TRUST);
}

/** The game won outright, or lost: 21 or more and alone on top. */
function decided(mine: number, theirs: number): number | null {
  if (mine >= 21 && mine > theirs) return 1;
  if (theirs >= 21 && theirs >= mine) return 0;
  return null;
}

/** How likely a player at `mine` with the best other at `theirs` goes on to win: seen, or guessed while unseen. */
export function worthOf(brain: Brain, mine: number, theirs: number, table: "worth" | "passed" = "worth"): number {
  const end = decided(mine, theirs);
  if (end !== null) return end;
  const at = cellOf(mine, theirs) * 2;
  const guess = Math.min(0.95, Math.max(0.03, 1 / 3 + (mine - theirs) / 40));
  const seen = brain[table];
  return ((seen[at] ?? 0) + guess * GUESS) / ((seen[at + 1] ?? 0) + GUESS);
}

export interface BidChoice {
  readonly bid: { readonly tricks: number; readonly shoot: boolean } | null;
  /** The formula's chance of making it; unused for a pass. */
  readonly judged: number;
}

/** The scores after a hand with `bid` made or failed: yours, and roughly the best of the others'. */
function after(bid: { readonly tricks: number; readonly shoot: boolean }, made: boolean, mine: number, theirs: number) {
  if (bid.shoot) return made ? [mine + 21, theirs] : [mine - 21, theirs + 3.5];
  const others = 7 - (made ? bid.tricks : bid.tricks - 1);
  return made ? [mine + bid.tricks, theirs + others / 2] : [mine, theirs + bid.tricks + others / 2];
}

/** A choice's chance of winning the game: a pass is worth what passing from this score was seen to be. */
export function choiceWorth(brain: Brain, choice: BidChoice, mine: number, theirs: number): number {
  if (choice.bid === null) return worthOf(brain, mine, theirs, "passed");
  const p = realChance(brain, kindOf(choice.bid), choice.judged);
  const [madeMine = mine, madeTheirs = theirs] = after(choice.bid, true, mine, theirs);
  const [failMine = mine, failTheirs = theirs] = after(choice.bid, false, mine, theirs);
  return p * worthOf(brain, madeMine, madeTheirs) + (1 - p) * worthOf(brain, failMine, failTheirs);
}

/** The choice with the best chance of winning the game; the first on a tie (the list starts with passing). */
export function bestChoice(
  brain: Brain,
  choices: readonly BidChoice[],
  scores: readonly number[],
  me: Seat,
): BidChoice | undefined {
  const mine = scores[me] ?? 0;
  const theirs = Math.max(...scores.filter((_, seat) => seat !== me));
  let best: BidChoice | undefined;
  let top = -1;
  for (const c of choices) {
    const w = choiceWorth(brain, c, mine, theirs);
    if (w > top) [best, top] = [c, w];
  }
  return best;
}

/** A brain from saved text; an empty one (no rounds yet) from anything else. */
export function brainFrom(text: string | undefined): Brain | null {
  if (text === undefined || text === "") return null;
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== "object" || parsed === null) return null;
  const { odds, worth, passed } = parsed as { odds?: unknown; worth?: unknown; passed?: unknown };
  const numbers = (v: unknown, n: number): v is number[] =>
    Array.isArray(v) && v.length === n && v.every((x) => typeof x === "number");
  const good = numbers(odds, ODDS_SIZE) && numbers(worth, WORTH_SIZE) && numbers(passed, WORTH_SIZE);
  return good ? { odds, worth, passed } : null;
}
