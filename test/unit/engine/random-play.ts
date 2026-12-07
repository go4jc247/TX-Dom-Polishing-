// What every game's random-games test plays with: seeded dice, a key equal moves share, and the tiles a value shows.

import type { RngState, Seed } from "../../../src/engine/rng.ts";
import { next, seedRng } from "../../../src/engine/rng.ts";
import type { Tile } from "../../../src/engine/tiles.ts";
import { DOUBLE_SEVEN, DOUBLE_SEVEN_PIPS } from "../../../src/engine/tiles.ts";

/** Moves every game has, as anyone could send them: passing, the play's moves, and the contracts that aren't a pip. */
export const SHARED_MOVES: readonly unknown[] = [
  { type: "pass" },
  { type: "layDown" },
  { type: "callDouble", call: true },
  { type: "callDouble", call: false },
  { type: "contract", contract: { kind: "noTrump" } },
  { type: "contract", contract: { kind: "doubles", followMe: true } },
  { type: "contract", contract: { kind: "doubles", followMe: false } },
];

/** A pip contract for every pip and a play of every tile, of any game's set. */
export const EVERY_PIP_AND_TILE: readonly unknown[] = [
  ...DOUBLE_SEVEN_PIPS.map((pip) => ({ type: "contract", contract: { kind: "pip", pip } })),
  ...DOUBLE_SEVEN.map((tile) => ({ type: "play", tile })),
];

/** The same text for equal values whatever order their fields were written in. */
export function actionKey(value: unknown): string {
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(actionKey).join(",")}]`;
  // a lay-down's claim only says why it is certain; the move is the same without it (engine/core/moves.ts findListed)
  const fields = Object.entries(value)
    .filter(([k]) => k !== "claim")
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${fields.map(([k, v]) => `${k}:${actionKey(v)}`).join(",")}}`;
}

/** Every tile id anywhere in `value` (any game's: the double-seven set holds them all), added to `out`. */
export function tilesIn(value: unknown, out: Set<Tile>): Set<Tile> {
  if (typeof value === "string" && DOUBLE_SEVEN.includes(value as Tile)) out.add(value as Tile);
  else if (Array.isArray(value)) for (const v of value) tilesIn(v, out);
  else if (typeof value === "object" && value !== null) for (const v of Object.values(value)) tilesIn(v, out);
  return out;
}

export class Dice {
  private state: RngState;
  constructor(seed: number) {
    this.state = seedRng([seed, 0, 0, 0]);
  }
  word(): number {
    const [r, after] = next(this.state);
    this.state = after;
    return r;
  }
  below(n: number): number {
    return this.word() % n;
  }
  /** A deal's seed, standing in for the host's crypto RNG. */
  seed(): Seed {
    return [this.word(), this.word(), this.word(), this.word()];
  }
  pick<T>(items: readonly T[]): T {
    const item = items[this.below(items.length)];
    if (item === undefined) throw new Error("pick from an empty list");
    return item;
  }
}
