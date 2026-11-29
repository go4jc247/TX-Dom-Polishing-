// Dominoes as data. A tile is a two-character id, high end first: "64" is the 6-4, "00" the double blank. Pips go up
// to 7 for the double-seven set; each game plays with one of the sets below.

export type Pip = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
type PipChar = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7";
export type Tile = `${PipChar}${PipChar}`;

/** The pips of the double-six set, 0 to 6: the suits and pip trumps of Texas 42 and Texas Moon. */
export const DOUBLE_SIX_PIPS: readonly Pip[] = [0, 1, 2, 3, 4, 5, 6];
/** The pips of the double-seven set, 0 to 7: the suits and pip trumps of Tennessee 51. */
export const DOUBLE_SEVEN_PIPS: readonly Pip[] = [...DOUBLE_SIX_PIPS, 7];

/** Every tile with both ends among `pips`, highest high end last, in a fixed order. */
function setOf(pips: readonly Pip[]): Tile[] {
  return pips.flatMap((hi) => pips.filter((lo) => lo <= hi).map((lo) => tile(hi, lo)));
}

/** The double-six set, 28 tiles (Texas 42). */
export const DOUBLE_SIX: readonly Tile[] = setOf(DOUBLE_SIX_PIPS);

/** The double-seven set, 36 tiles (Tennessee 51). */
export const DOUBLE_SEVEN: readonly Tile[] = setOf(DOUBLE_SEVEN_PIPS);

/** Texas Moon's 22 tiles: the double-six set without the six blanks, keeping the double blank (RULES-MOON.md 1.3). */
export const MOON_SET: readonly Tile[] = DOUBLE_SIX.filter((t) => low(t) !== 0 || isDouble(t));

export function tile(a: Pip, b: Pip): Tile {
  return (a >= b ? `${a}${b}` : `${b}${a}`) as Tile;
}

export function high(t: Tile): Pip {
  return Number(t[0]) as Pip;
}

export function low(t: Tile): Pip {
  return Number(t[1]) as Pip;
}

export function isDouble(t: Tile): boolean {
  return t[0] === t[1];
}

export function hasPip(t: Tile, pip: Pip): boolean {
  return high(t) === pip || low(t) === pip;
}

/** The end that isn't `pip` (for a double, `pip` itself). */
export function otherEnd(t: Tile, pip: Pip): Pip {
  return high(t) === pip ? low(t) : high(t);
}

/** Count points: 10 for tiles whose pips total 10, 5 for tiles totalling 5, else 0. */
export function countPoints(t: Tile): number {
  const total = high(t) + low(t);
  if (total === 10) return 10;
  if (total === 5) return 5;
  return 0;
}

/** Highest tile first, the order hands are dealt in. Tiles are two digits, so comparing the text compares the tiles. */
export function byHighFirst(a: Tile, b: Tile): number {
  if (a === b) return 0;
  return a > b ? -1 : 1;
}

/** Whether `value` is a tile of any set (every set's tiles are in the double-seven set). */
export function isTile(value: unknown): value is Tile {
  return typeof value === "string" && (DOUBLE_SEVEN as readonly string[]).includes(value);
}
