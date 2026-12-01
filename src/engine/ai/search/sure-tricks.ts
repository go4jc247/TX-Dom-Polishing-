// Sure tricks: at a trick's start, the tricks the leader takes by leading its winners one after another, whatever
// the others hold or play. The search uses them as a bound that settles a question without searching: the bidding
// side leading needs nothing more if its sure tricks reach the target; the other side leading puts the target out of
// reach if what its sure tricks take away leaves too little.
//
// A trump the leader holds above every trump held elsewhere wins when led, and still does after the tricks before it.
// Once nobody else holds a trump (or in no trump), so does a tile above every tile held elsewhere in the suit it leads:
// nobody can beat it in its suit or trump it, and tiles held elsewhere only ever leave.

import type { CompiledRules } from "./rules.ts";
import { bit, SUITS, TRUMP } from "./rules.ts";

/**
 * What the leader's sure tricks are worth to the side that takes them: 1 a trick, plus the count of the leader's own
 * tile in each when `countsPoints` (the others' tiles in those tricks are not counted, so it is a lower bound).
 * `hand`: the leader's tiles; `outside`: every other tile still in a hand.
 */
export function sureTricks(rules: CompiledRules, hand: number, outside: number, countsPoints: boolean): number {
  let sure = topOfSuit(rules, TRUMP, hand, outside, countsPoints);
  if ((outside & rules.trumpMask) !== 0) return sure;
  for (let s = 0; s < SUITS; s++) if (s !== TRUMP) sure += topOfSuit(rules, s, hand, outside, countsPoints);
  return sure;
}

/** The worth of the leader's tiles leading suit `s` that rank above every tile of it held `outside`. */
function topOfSuit(rules: CompiledRules, s: number, hand: number, outside: number, countsPoints: boolean): number {
  const order = rules.bySuitRank[s] ?? [];
  let sure = 0;
  for (let i = order.length - 1; i >= 0; i--) {
    const t = order[i] ?? 0;
    if ((outside & bit(t)) !== 0) return sure;
    if ((hand & bit(t)) !== 0 && rules.led[t] === s) sure += 1 + (countsPoints ? (rules.count[t] ?? 0) : 0);
  }
  return sure;
}

/**
 * The highest trump still in a hand, or -1 when none is (or the contract has no trumps). It takes the trick it is
 * played to, whoever leads and whatever the others hold: a trump beats every tile that isn't one, and no trump ranks
 * above it.
 */
export function topTrump(rules: CompiledRules, live: number): number {
  const order = rules.bySuitRank[TRUMP] ?? [];
  for (let i = order.length - 1; i >= 0; i--) {
    const t = order[i] ?? 0;
    if ((live & bit(t)) !== 0) return t;
  }
  return -1;
}
