// The engine's trick rules (core/contract.ts) compiled into tables over tile numbers, so the solver can ask "what
// may this hand play" and "does this tile beat that one" with bit masks instead of tile strings. Every table is filled
// by asking contract.ts, never by restating a rule; only the order in which legalPlays tries its cases is restated
// here, and the tests hold both to the same answers on many random positions.
//
// A hand is a bit mask over the set's tile numbers, so a set may have at most 32 tiles: Texas 42's 28 fit, Tennessee
// 51's 36 would need a mask of two words.

import type { Contract, Suit } from "../../core/contract.ts";
import { follows, isTrump, ledSuit, rankIn } from "../../core/contract.ts";
import type { Pip, Tile } from "../../tiles.ts";
import { countPoints, hasPip, high, isDouble } from "../../tiles.ts";

/** The most tiles a set may have for the masks here: one bit each in a 32-bit number. */
export const MAX_TILES = 32;

/** Suit numbers: the pips 0 to 7 as themselves, then trump, then the doubles as a suit of their own (Nello). */
export const TRUMP = 8;
const DOUBLES = 9;
export const SUITS = 10;

function suitNumber(suit: Suit): number {
  if (suit === "trump") return TRUMP;
  if (suit === "doubles") return DOUBLES;
  return suit;
}

function suitOf(n: number): Suit {
  if (n === TRUMP) return "trump";
  if (n === DOUBLES) return "doubles";
  return n as Pip;
}

/** The bit of tile number `n`. */
export function bit(n: number): number {
  return 1 << n;
}

/** The lowest tile number in a mask that isn't empty. */
export function lowestIn(mask: number): number {
  return 31 - Math.clz32(mask & -mask);
}

/** The tile numbers in `mask`, lowest first. */
export function tilesIn(mask: number): number[] {
  const out: number[] = [];
  for (let rest = mask; rest !== 0; rest &= rest - 1) out.push(lowestIn(rest));
  return out;
}

function maskWhere(tiles: readonly Tile[], keep: (t: Tile, i: number) => boolean): number {
  return tiles.reduce((mask, t, i) => (keep(t, i) ? mask | bit(i) : mask), 0);
}

/** One contract's rules over one set's tile numbers. */
export class CompiledRules {
  readonly tiles: readonly Tile[];
  readonly contract: Contract;
  /** Each tile's count points. */
  readonly count: Int8Array;
  /** The suit each tile calls for when led. */
  readonly led: Int8Array;
  /** Per suit, the tiles that follow it. */
  readonly suitMask: Int32Array;
  readonly trumpMask: number;
  /** Call for the Double: the trump double, in a pip contract. */
  readonly trumpDoubleMask: number;
  /** Per suit, its tiles from lowest rank to highest. */
  readonly bySuitRank: readonly (readonly number[])[];
  /**
   * The one suit a tile follows, or -1 when it follows more than one. Under Doubles Follow Me every tile is -1: which
   * double is led decides what the others must play, so no two doubles are alike.
   */
  readonly soleSuit: Int8Array;
  /** Per tile, the tiles that follow the suit it leads and outrank it there. */
  readonly outranks: Int32Array;
  /** For a tile with one suit, the tiles ranked above it in that suit; else empty. */
  readonly aboveInSuit: Int32Array;
  /** Per suit and tile, at `suit * tiles + tile`: the tiles that follow the suit and rank above the tile there. */
  readonly above: Int32Array;
  /** Doubles Follow Me: which double is led decides what the others must play. */
  readonly followMe: boolean;
  /** Rank of each tile in each suit, at `suit * tiles + tile`; higher wins. */
  private readonly rank: Int8Array;
  /** Doubles Follow Me: per pip, the tiles with that pip. */
  private readonly pipMask: Int32Array;

  constructor(tiles: readonly Tile[], contract: Contract) {
    if (tiles.length > MAX_TILES) throw new RangeError(`a set of ${tiles.length} tiles is too big for one mask`);
    this.tiles = tiles;
    this.contract = contract;
    this.followMe = contract.kind === "doubles" && contract.followMe;
    this.count = Int8Array.from(tiles, countPoints);
    this.led = Int8Array.from(tiles, (t) => suitNumber(ledSuit(t, contract)));
    this.suitMask = Int32Array.from({ length: SUITS }, (_, s) =>
      maskWhere(tiles, (t) => follows(t, suitOf(s), contract)),
    );
    this.rank = new Int8Array(SUITS * tiles.length);
    for (let s = 0; s < SUITS; s++)
      tiles.forEach((t, i) => (this.rank[s * tiles.length + i] = rankIn(t, suitOf(s), contract)));
    this.pipMask = Int32Array.from({ length: 8 }, (_, p) => maskWhere(tiles, (t) => hasPip(t, p as Pip)));
    this.bySuitRank = Array.from({ length: SUITS }, (_, s) =>
      tilesIn(this.suitMask[s] ?? 0).sort((a, b) => this.rankOf(a, s) - this.rankOf(b, s)),
    );
    this.trumpMask = maskWhere(tiles, (t) => isTrump(t, contract));
    this.trumpDoubleMask = contract.kind === "pip" ? maskWhere(tiles, (t) => isTrump(t, contract) && isDouble(t)) : 0;
    this.soleSuit = Int8Array.from(tiles, (_, i) => this.onlySuit(i));
    this.outranks = Int32Array.from(tiles, (_, i) => {
      const suit = this.led[i] ?? 0;
      return maskWhere(
        tiles,
        (_t, u) => ((this.suitMask[suit] ?? 0) & bit(u)) !== 0 && this.rankOf(u, suit) > this.rankOf(i, suit),
      );
    });
    this.above = Int32Array.from({ length: SUITS * tiles.length }, (_, at) => {
      const s = Math.floor(at / tiles.length);
      const inSuit = this.suitMask[s] ?? 0;
      const rank = this.rankOf(at % tiles.length, s);
      return maskWhere(tiles, (_t, u) => (inSuit & bit(u)) !== 0 && this.rankOf(u, s) > rank);
    });
    this.aboveInSuit = Int32Array.from(tiles, (_, i) => {
      const suit = this.soleSuit[i] ?? -1;
      const order = suit < 0 ? [] : (this.bySuitRank[suit] ?? []);
      return order.slice(order.indexOf(i) + 1).reduce((mask, u) => mask | bit(u), 0);
    });
  }

  private onlySuit(i: number): number {
    if (this.followMe) return -1;
    const suits = this.suitMask.reduce<number[]>(
      (found, mask, s) => ((mask & bit(i)) !== 0 ? [...found, s] : found),
      [],
    );
    return suits.length === 1 ? (suits[0] ?? -1) : -1;
  }

  /** Tile `i`'s rank in suit `s`. */
  rankOf(i: number, s: number): number {
    return this.rank[s * this.tiles.length + i] ?? 0;
  }

  /** The tiles in `hand` a player may play onto a trick led by tile `lead` (-1: leading). */
  legal(hand: number, lead: number, doubleCalled: boolean): number {
    if (lead < 0) return hand;
    const suit = this.led[lead] ?? 0;
    const called = suit === TRUMP && doubleCalled ? hand & this.trumpDoubleMask : 0;
    if (called !== 0) return called;
    const following = hand & (this.suitMask[suit] ?? 0);
    if (following !== 0) return following;
    const followMe = suit === TRUMP ? this.followingTheDouble(hand, lead) : 0;
    return followMe !== 0 ? followMe : hand;
  }

  /** Doubles Follow Me, for a hand with no double: its tiles with the led double's pip. */
  private followingTheDouble(hand: number, lead: number): number {
    if (!this.followMe) return 0;
    return hand & (this.pipMask[high(this.tiles[lead] ?? "00")] ?? 0);
  }

  /** Whether tile `t` beats `best`, the tile winning a trick led by `lead` so far. */
  beats(t: number, best: number, lead: number): boolean {
    const bestTrump = (this.trumpMask & bit(best)) !== 0;
    if ((this.trumpMask & bit(t)) !== 0) return !bestTrump || this.rankOf(t, TRUMP) > this.rankOf(best, TRUMP);
    if (bestTrump) return false;
    const suit = this.led[lead] ?? 0;
    if (((this.suitMask[suit] ?? 0) & bit(t)) === 0) return false;
    return this.rankOf(t, suit) > this.rankOf(best, suit);
  }

  /** Whether leading tile `t` lets its leader call for the double: a trump that isn't the double, in a pip contract. */
  callable(t: number): boolean {
    return (this.trumpMask & ~this.trumpDoubleMask & bit(t)) !== 0 && this.contract.kind === "pip";
  }

  /** The tile number of `t` in this set. */
  numberOf(t: Tile): number {
    const i = this.tiles.indexOf(t);
    if (i < 0) throw new RangeError(`${t} is not in this set`);
    return i;
  }

  /** The mask of `tiles`. */
  maskOf(tiles: readonly Tile[]): number {
    return tiles.reduce((mask, t) => mask | bit(this.numberOf(t)), 0);
  }

  /** The tiles in `mask`. */
  tilesOf(mask: number): Tile[] {
    return tilesIn(mask).map((i) => this.tiles[i] ?? "00");
  }
}
