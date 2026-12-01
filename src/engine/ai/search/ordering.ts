// Which of a seat's legal tiles the solver tries, and in what order. Tiles that are alike in the position are tried
// once: two tiles that follow only the same one suit, with the same count, and no tile still out (in a hand or in the
// trick) ranked between them, win and lose the same tricks whichever is played. So are two tiles that aren't trumps
// whose differences lie only in suits nobody else holds any more (see `deadAlike`). The order puts the moves most
// likely to settle the question first, so the search can stop early: winning cheaply, keeping a partner's trick,
// ducking. Both run at every node of the search, so they work on masks and the search's own buffers, allocating
// nothing.

import type { Measure } from "./objective.ts";
import type { CompiledRules } from "./rules.ts";
import { bit, lowestIn, SUITS, TRUMP } from "./rules.ts";

/** The seat to play and the trick in progress, as move ordering sees them. */
export interface Turn {
  seat: number;
  /** The led tile, or -1 when the seat is leading. */
  lead: number;
  /** The tile winning the trick so far, and its seat (unused when leading). */
  best: number;
  bestSeat: number;
  /** Tiles still out in the other seats' hands. */
  others: number;
}

/** Where ordered moves are written: `tiles` from `at` on, with a score each in `scores`. */
export interface MoveList {
  readonly tiles: Int8Array;
  readonly scores: Int16Array;
  at: number;
}

/** The next tile above `t` in its only suit that is still out, or -1. */
function nextLiveAbove(rules: CompiledRules, t: number, suit: number, live: number): number {
  let next = -1;
  for (let rest = (rules.aboveInSuit[t] ?? 0) & live; rest !== 0; rest &= rest - 1) {
    const u = lowestIn(rest);
    if (next < 0 || rules.rankOf(u, suit) < rules.rankOf(next, suit)) next = u;
  }
  return next;
}

/** The legal tile just above `t` that is alike to it, or -1. `live`: every tile still in a hand or in the trick. */
function alikeAbove(rules: CompiledRules, t: number, legal: number, live: number): number {
  const suit = rules.soleSuit[t] ?? -1;
  if (suit < 0) return -1;
  const above = nextLiveAbove(rules, t, suit, live);
  const alike = above >= 0 && (legal & bit(above)) !== 0 && rules.count[above] === rules.count[t];
  return alike ? above : -1;
}

/** Whether tiles `t` and `u` stand the same in suit `s` against the tiles of it held `outside` the mover's hand. */
function sameInSuit(rules: CompiledRules, s: number, t: number, u: number, outside: number): boolean {
  const inSuit = rules.suitMask[s] ?? 0;
  const held = inSuit & outside;
  if (held === 0) return true;
  const followsT = (inSuit & bit(t)) !== 0;
  if (followsT !== ((inSuit & bit(u)) !== 0)) return false;
  if (!followsT) return true;
  const n = rules.tiles.length;
  // The tiles above the lower of the two and not above the higher: the higher itself and those between them.
  const between = ((rules.above[s * n + t] ?? 0) ^ (rules.above[s * n + u] ?? 0)) & ~bit(t) & ~bit(u);
  return (between & held) === 0;
}

/** Whether leading `t` or `u` asks the others for the same suit, or for suits nobody else holds. */
function sameLead(rules: CompiledRules, t: number, u: number, outside: number): boolean {
  const leadT = rules.led[t] ?? 0;
  const leadU = rules.led[u] ?? 0;
  if (leadT === leadU) return true;
  return ((rules.suitMask[leadT] ?? 0) & outside) === 0 && ((rules.suitMask[leadU] ?? 0) & outside) === 0;
}

/**
 * Whether two tiles in the mover's hand, neither a trump, are alike: same count, and every suit still held `outside`
 * the mover's hand (by the other seats, or in the trick) sees them the same, both following it or neither, with no
 * tile of it held outside ranked between them; and when one leads a suit held outside, the other leads that suit
 * too. A suit nobody else holds can only be led by the mover, and then nobody has to follow it, so which tile leads
 * it makes no difference. Under Doubles Follow Me no two tiles are alike.
 */
function deadAlike(rules: CompiledRules, t: number, u: number, outside: number): boolean {
  if (rules.followMe || rules.count[t] !== rules.count[u] || (rules.trumpMask & (bit(t) | bit(u))) !== 0) return false;
  if (!sameLead(rules, t, u, outside)) return false;
  for (let s = 0; s < SUITS; s++) if (s !== TRUMP && !sameInSuit(rules, s, t, u, outside)) return false;
  return true;
}

/**
 * Whether some suit of `tiles` is held nowhere `outside`. Two different tiles differ in some suit they follow, so
 * without such a suit none are alike by `deadAlike`: a quick test before comparing them pair by pair.
 */
function touchesDeadSuit(rules: CompiledRules, tiles: number, outside: number): boolean {
  for (let s = 0; s < SUITS; s++) {
    const inSuit = rules.suitMask[s] ?? 0;
    if ((inSuit & tiles) !== 0 && (inSuit & outside) === 0) return true;
  }
  return false;
}

/** `moves` without each tile that has a higher-numbered tile in `moves` alike to it by `deadAlike`. */
function withoutDeadAlike(rules: CompiledRules, moves: number, outside: number): number {
  if (!touchesDeadSuit(rules, moves & ~rules.trumpMask, outside)) return moves;
  let kept = moves;
  for (let rest = moves & ~rules.trumpMask; rest !== 0; rest &= rest - 1) {
    const t = lowestIn(rest);
    for (let higher = rest & (rest - 1); higher !== 0; higher &= higher - 1) {
      if (!deadAlike(rules, t, lowestIn(higher), outside)) continue;
      kept &= ~bit(t);
      break;
    }
  }
  return kept;
}

/** Runs of alike tiles in one suit cut to their top tile. */
function runTops(rules: CompiledRules, legal: number, live: number): number {
  let kept = legal;
  for (let rest = legal; rest !== 0; rest &= rest - 1) {
    const t = lowestIn(rest);
    if (alikeAbove(rules, t, legal, live) >= 0) kept &= ~bit(t);
  }
  return kept;
}

/**
 * `legal` with one tile of each set of alike tiles. `live`: every tile still in a hand or in the trick; `outside`:
 * those not in the mover's hand.
 */
export function distinctMoves(rules: CompiledRules, legal: number, live: number, outside: number): number {
  return withoutDeadAlike(rules, runTops(rules, legal, live), outside);
}

/** The tile searched in place of `t`: the one `distinctMoves` keeps of those alike to it. */
export function representative(rules: CompiledRules, t: number, legal: number, live: number, outside: number): number {
  let top = t;
  for (let above = alikeAbove(rules, top, legal, live); above >= 0; above = alikeAbove(rules, top, legal, live))
    top = above;
  const kept = distinctMoves(rules, legal, live, outside);
  if ((kept & bit(top)) !== 0) return top;
  for (let rest = kept & ~rules.trumpMask; rest !== 0; rest &= rest - 1)
    if (deadAlike(rules, top, lowestIn(rest), outside)) return lowestIn(rest);
  return top;
}

/** A tile's strength for ordering: its rank in the suit it would lead, trumps above every other suit. */
function strength(rules: CompiledRules, t: number): number {
  const trump = (rules.trumpMask & bit(t)) !== 0 ? 16 : 0;
  return trump + rules.rankOf(t, rules.led[t] ?? 0);
}

/**
 * How good a lead `t` is for a seat that wants the trick: a tile nobody else can beat in its suit (and, when it isn't
 * trump, nobody can trump) first, then one nobody can beat in its suit, then by strength.
 */
function leadValue(rules: CompiledRules, t: number, others: number): number {
  if ((rules.outranks[t] ?? 0) & others) return strength(rules, t);
  const trumpLead = (rules.trumpMask & bit(t)) !== 0;
  return (trumpLead || (rules.trumpMask & others) === 0 ? 64 : 32) + strength(rules, t);
}

/** How much the seat to play would like playing `t` now: higher is tried first. */
function preference(rules: CompiledRules, t: number, turn: Turn, measure: Measure): number {
  const { favoured, scores, countsPoints } = measure;
  const wantsOwnTrick = favoured[turn.seat] === scores[turn.seat];
  const count = countsPoints ? (rules.count[t] ?? 0) : 0;
  if (turn.lead < 0) return wantsOwnTrick ? leadValue(rules, t, turn.others) : -strength(rules, t);
  const wins = rules.beats(t, turn.best, turn.lead);
  const goodNow = favoured[turn.seat] === scores[turn.bestSeat];
  const goodAfter = wins ? wantsOwnTrick : goodNow;
  if (!goodAfter) return -1000 - 4 * count - strength(rules, t);
  if (wins) return 1000 - strength(rules, t);
  return 1000 + 4 * count + (countsPoints ? -strength(rules, t) : strength(rules, t));
}

/** Moves tile `t`, one of the `n` moves in `list`, to the front, keeping the others' order. */
export function promote(list: MoveList, n: number, t: number): void {
  const { tiles, at } = list;
  let i = tiles.subarray(at, at + n).indexOf(t);
  if (i < 0) return;
  for (; i > 0; i--) tiles[at + i] = tiles[at + i - 1] ?? 0;
  tiles[at] = t;
}

/** Writes `moves` into `list`, best first, and returns how many there are. */
export function orderMoves(rules: CompiledRules, moves: number, turn: Turn, measure: Measure, list: MoveList): number {
  const { tiles, scores, at } = list;
  let n = 0;
  for (let rest = moves; rest !== 0; rest &= rest - 1) {
    const t = lowestIn(rest);
    const score = preference(rules, t, turn, measure);
    let i = at + n;
    for (; i > at && (scores[i - 1] ?? 0) < score; i--) {
      tiles[i] = tiles[i - 1] ?? 0;
      scores[i] = scores[i - 1] ?? 0;
    }
    tiles[i] = t;
    scores[i] = score;
    n++;
  }
  return n;
}
