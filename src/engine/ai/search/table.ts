// The solver's transposition table: what it has proved about a position at the start of a trick, so a position
// reached again by another order of play is not searched again. A position is the hands left and who leads; what it
// keeps is a lower and an upper bound on what the bidding side can still gain from there, which every yes/no
// question about that position can use, whatever the target.

import { next, seedRng } from "../../rng.ts";
import type { RngState } from "../../rng.ts";
import { MAX_TILES } from "./rules.ts";

const MAX_SEATS = 6;

/** A fixed random number per (seat, tile) and per leader, so a position's key is the XOR of its parts (Zobrist). */
function zobristNumbers(): Int32Array {
  const out = new Int32Array(MAX_SEATS * MAX_TILES + MAX_SEATS);
  let state: RngState = seedRng([42, 51, 7, 2026]);
  for (let i = 0; i < out.length; i++) {
    const [value, after] = next(state);
    out[i] = value;
    state = after;
  }
  return out;
}

const ZOBRIST: Int32Array = zobristNumbers();

/** The key part for `seat` holding tile `t`. */
export function tileKey(seat: number, t: number): number {
  return ZOBRIST[seat * MAX_TILES + t] ?? 0;
}

/** The key part for `seat` leading. */
export function leaderKey(seat: number): number {
  return ZOBRIST[MAX_SEATS * MAX_TILES + seat] ?? 0;
}

interface Entry {
  readonly hands: Int32Array;
  readonly leader: number;
  lower: number;
  upper: number;
  /** The lead that last settled a question here, tried first next time; -1 if none has. */
  move: number;
}

/** That the bidding side can (or can't) gain `need` from a position that can gain at most `most`. */
export interface Answer {
  readonly need: number;
  readonly reached: boolean;
  readonly most: number;
  /** The lead that settled it, or -1. */
  readonly move: number;
}

function sameHands(a: Int32Array, b: Int32Array): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export class TranspositionTable {
  private readonly entries = new Map<number, Entry>();

  /** The bounds known for this position, or null. */
  find(key: number, hands: Int32Array, leader: number): Entry | null {
    const entry = this.entries.get(key);
    if (entry === undefined || entry.leader !== leader || !sameHands(entry.hands, hands)) return null;
    return entry;
  }

  /** Records the answer to a question about this position. */
  record(key: number, hands: Int32Array, leader: number, answer: Answer): void {
    let entry = this.find(key, hands, leader);
    if (entry === null) {
      entry = {
        hands: hands.slice(),
        leader,
        lower: 0,
        upper: answer.most,
        move: -1,
      };
      this.entries.set(key, entry);
    }
    if (answer.reached) entry.lower = Math.max(entry.lower, answer.need);
    else entry.upper = Math.min(entry.upper, answer.need - 1);
    if (answer.move >= 0) entry.move = answer.move;
  }

  get size(): number {
    return this.entries.size;
  }
}
