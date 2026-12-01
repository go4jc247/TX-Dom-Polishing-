// The features of a Texas 42 hand that chances.ts judges a contract by, fast enough to judge thousands of hands in one
// bid decision. Everything about a tile under a contract that doesn't depend on the hand (is it trump, which tiles
// beat it in the suit it leads, which ones it can duck under in Nello) is worked out once per contract as bit masks
// over the set's 28 tiles; a hand is then a mask, and each feature a few mask operations.

import type { Contract } from "../core/contract.ts";
import { follows, isTrump, ledSuit, rankIn, trumpContracts } from "../core/contract.ts";
import type { Tile } from "../tiles.ts";
import { countPoints, hasPip, isDouble } from "../tiles.ts";
import { T42 } from "../t42/ruleset.ts";
import { layDownIsCertain } from "../core/laydown.ts";
import { suitsFollowed } from "./shape.ts";

const TILES = T42.tiles;
const INDEX: ReadonlyMap<Tile, number> = new Map(TILES.map((t, i) => [t, i]));
const COUNT: readonly number[] = TILES.map(countPoints);
const DOUBLES = maskWhere(isDouble);
const SIXES = maskWhere((t) => hasPip(t, 6));
const BLANKS = maskWhere((t) => hasPip(t, 0));

/** Everything about the tiles under one contract that a hand's features read. */
interface ContractTable {
  readonly trumps: number;
  /** Per tile: the tiles that beat it in the suit it leads (for a trump, none counted). */
  readonly beatenBy: readonly number[];
  /** The trumps, highest first. */
  readonly trumpOrder: readonly number[];
  /** Per plain suit: its tiles that aren't trump. */
  readonly plainSuits: readonly number[];
  /** Per tile: the tiles that follow the suit it leads and rank below it. */
  readonly underLead: readonly number[];
  /** Per tile, per suit it follows: the tiles that lead that suit and rank below it. */
  readonly underFollow: readonly (readonly number[])[];
}

function bit(i: number): number {
  return 1 << i;
}

function maskWhere(pick: (u: Tile) => boolean): number {
  return TILES.reduce((mask, u, i) => (pick(u) ? mask | bit(i) : mask), 0);
}

function popcount(mask: number): number {
  let n = 0;
  for (let m = mask; m !== 0; m &= m - 1) n++;
  return n;
}

function tableOf(c: Contract): ContractTable {
  const trumps = maskWhere((u) => isTrump(u, c));
  const below = (suit: ReturnType<typeof ledSuit>, t: Tile, follow: boolean): number =>
    maskWhere(
      (u) => (follow ? follows(u, suit, c) : ledSuit(u, c) === suit) && rankIn(u, suit, c) < rankIn(t, suit, c),
    );
  return {
    trumps,
    beatenBy: TILES.map((t) => {
      const suit = ledSuit(t, c);
      return maskWhere((u) => follows(u, suit, c) && rankIn(u, suit, c) > rankIn(t, suit, c));
    }),
    trumpOrder: TILES.map((_, i) => i)
      .filter((i) => (trumps & bit(i)) !== 0)
      .sort((a, b) => rankIn(TILES[b] ?? "00", "trump", c) - rankIn(TILES[a] ?? "00", "trump", c)),
    plainSuits: T42.pips
      .filter((p) => !(c.kind === "pip" && c.pip === p))
      .map((p) => maskWhere((u) => !isTrump(u, c) && hasPip(u, p))),
    underLead: TILES.map((t) => below(ledSuit(t, c), t, true)),
    underFollow: TILES.map((t) => suitsFollowed(t, c).map((suit) => below(suit, t, false))),
  };
}
/** Each contract's place among the tables: the pips, doubles with and without Follow Me, no trump, the two Nellos. */
function slotOf(c: Contract): number {
  if (c.kind === "pip") return c.pip;
  if (c.kind === "doubles") return c.followMe ? 7 : 8;
  if (c.kind === "noTrump") return 9;
  return c.doublesOwnSuit ? 11 : 10;
}

const CONTRACTS: readonly Contract[] = [
  ...trumpContracts(T42.pips, [true, false]),
  { kind: "nello", doublesOwnSuit: false },
  { kind: "nello", doublesOwnSuit: true },
];

const TABLES: readonly ContractTable[] = CONTRACTS.map((_, slot) =>
  tableOf(CONTRACTS.find((c) => slotOf(c) === slot) ?? { kind: "noTrump" }),
);

function tableFor(c: Contract): ContractTable {
  const table = TABLES[slotOf(c)];
  if (table === undefined) throw new Error(`no table for contract ${JSON.stringify(c)}`);
  return table;
}

export function maskOf(hand: readonly Tile[]): number {
  return hand.reduce((mask, t) => mask | bit(INDEX.get(t) ?? 0), 0);
}

function lowestTile(mask: number): number {
  return 31 - Math.clz32(mask & -mask);
}

function countIn(mask: number): number {
  let sum = 0;
  for (let m = mask; m !== 0; m &= m - 1) sum += COUNT[lowestTile(m)] ?? 0;
  return sum;
}

/** The most features a contract has: a buffer this long takes any contract's. */
export const MOST_FEATURES = 17;

/** How many unseen tiles can beat each tile outside trump, by kind (none, one, more), and the loose ones' count. */
function looseTiles(hand: number, table: ContractTable, out: Float64Array): void {
  let sure = 0;
  let once = 0;
  let more = 0;
  let count = 0;
  let tens = 0;
  for (let m = hand & ~table.trumps; m !== 0; m &= m - 1) {
    const i = lowestTile(m);
    const beaters = popcount((table.beatenBy[i] ?? 0) & ~hand);
    if (beaters === 0) sure++;
    else {
      if (beaters === 1) once++;
      else more++;
      count += COUNT[i] ?? 0;
      tens += Number(COUNT[i] === 10);
    }
  }
  out[8] = sure;
  out[9] = once;
  out[10] = more;
  out[11] = count / 5;
  out[12] = tens;
  out[15] = Number(once + more === 0);
  out[16] = Number(once + more === 1);
}

function topRun(hand: number, table: ContractTable): number {
  let run = 0;
  while (run < table.trumpOrder.length && (hand & bit(table.trumpOrder[run] ?? 0)) !== 0) run++;
  return run;
}

/**
 * A trump contract's features: trumps held (with steps at 3 to 6), the unbroken run from the top trump, the count in
 * trumps; the other tiles by how many unseen tiles could beat them once trumps are out (none: a sure trick; one;
 * more), the count and the tens among those that could be beaten, all the count, empty suits, and whether none or one
 * of the other tiles could be beaten.
 */
function trumpFeatures(hand: number, c: Contract, table: ContractTable, out: Float64Array): number {
  const n = popcount(hand & table.trumps);
  out[0] = 1;
  out[1] = n;
  out[2] = Number(n >= 3);
  out[3] = Number(n >= 4);
  out[4] = Number(n >= 5);
  out[5] = Number(n >= 6);
  out[6] = c.kind === "noTrump" ? 0 : topRun(hand, table);
  out[7] = countIn(hand & table.trumps) / 5;
  looseTiles(hand, table, out);
  out[13] = countIn(hand) / 5;
  let voids = 0;
  for (const suit of table.plainSuits) voids += Number((suit & hand & ~table.trumps) === 0);
  out[14] = voids;
  return MOST_FEATURES;
}

/**
 * How exposed a hand is in Nello (the measure shape.ts's `nelloExposure` takes): its best opening lead's tiles that
 * can duck under it, then for each tile and each suit it follows, the unseen tiles that lead that suit below it.
 */
function exposureOf(hand: number, table: ContractTable): number {
  let opening = 99;
  let exposure = 0;
  for (let m = hand; m !== 0; m &= m - 1) {
    const i = lowestTile(m);
    opening = Math.min(opening, popcount((table.underLead[i] ?? 0) & ~hand));
    for (const under of table.underFollow[i] ?? []) exposure += popcount(under & ~hand);
  }
  return exposure + (hand === 0 ? 0 : opening);
}

/** A Nello's features: how exposed the hand is, its doubles, its sixes and its blanks. */
function nelloFeatures(hand: number, table: ContractTable, out: Float64Array): number {
  const exposure = exposureOf(hand, table);
  out[0] = 1;
  out[1] = Math.log1p(exposure);
  out[2] = exposure / 10;
  out[3] = popcount(hand & DOUBLES);
  out[4] = popcount(hand & SIXES);
  out[5] = popcount(hand & BLANKS);
  return 6;
}

/**
 * Writes the features of `hand` (a mask, `maskOf`) for contract `c` into `out` (MOST_FEATURES long), and answers how
 * many there are. Into a buffer, not a new array: a bid decision judges thousands of hands.
 */
export function writeFeatures(hand: number, c: Contract, out: Float64Array): number {
  const table = tableFor(c);
  return c.kind === "nello" ? nelloFeatures(hand, table, out) : trumpFeatures(hand, c, table, out);
}

export function featuresOf(hand: readonly Tile[], c: Contract): number[] {
  const out = new Float64Array(MOST_FEATURES);
  return [...out.subarray(0, writeFeatures(maskOf(hand), c, out))];
}

/**
 * Whether `hand` (a mask) could lay down at its first lead naming `c`: it takes every trick whatever the others hold
 * (core/laydown.ts). Checked only once no tile outside trump could be beaten, which most hands fail at once.
 */
export function laysDown(hand: number, c: Contract): boolean {
  if (c.kind === "nello") return false;
  const table = tableFor(c);
  for (let m = hand & ~table.trumps; m !== 0; m &= m - 1)
    if (((table.beatenBy[lowestTile(m)] ?? 0) & ~hand) !== 0) return false;
  return layDownIsCertain(
    TILES.filter((_, i) => (hand & bit(i)) !== 0),
    TILES.filter((_, i) => (hand & bit(i)) === 0),
    c,
  );
}
