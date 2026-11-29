// Dominoes as data. A tile is a two-character id, high end first: "64" is the 6-4, "00" the double blank.

export type Pip = 0 | 1 | 2 | 3 | 4 | 5 | 6;
type PipChar = "0" | "1" | "2" | "3" | "4" | "5" | "6";
export type Tile = `${PipChar}${PipChar}`;

export const PIPS: readonly Pip[] = [0, 1, 2, 3, 4, 5, 6];

/** The double-six set, 28 tiles, in a fixed order. */
export const DOUBLE_SIX: readonly Tile[] = PIPS.flatMap((hi) =>
  PIPS.filter((lo) => lo <= hi).map((lo) => tile(hi, lo)),
);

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

export function isTile(value: unknown): value is Tile {
  return typeof value === "string" && (DOUBLE_SIX as readonly string[]).includes(value);
}
