// Seeded randomness (sfc32), so a game can be replayed exactly from its seeds. Nothing in the engine calls
// Math.random. sfc32 is fast, not secret: a player who saw enough of one stream could work out the rest of it. So each
// deal gets its own 128-bit seed, which the host draws from a crypto RNG and never shows the players.

export type RngState = readonly [number, number, number, number];

/** Four 32-bit words: 128 bits, far too many to find by trying them all. */
export type Seed = readonly [number, number, number, number];

/** Four whole numbers from 0 to 2^32 - 1. Anything else would quietly shrink the seed, so it is refused. */
export function isSeed(value: unknown): value is Seed {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every((word) => Number.isInteger(word) && word >= 0 && word <= 0xffffffff)
  );
}

/** A starting state from a seed. */
export function seedRng(seed: Seed): RngState {
  let s: RngState = [
    (seed[0] ^ 0x9e3779b9) >>> 0,
    (seed[1] ^ 0x243f6a88) >>> 0,
    (seed[2] ^ 0xb7e15162) >>> 0,
    seed[3] >>> 0,
  ];
  for (let i = 0; i < 12; i++) s = next(s)[1];
  return s;
}

/** One step: a 32-bit unsigned number and the next state. */
export function next(s: RngState): [number, RngState] {
  let [a, b, c, d] = s;
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  return [t >>> 0, [a, b, c, d]];
}

/** A shuffled copy (Fisher-Yates) and the next state. */
export function shuffle<T>(items: readonly T[], s: RngState): [T[], RngState] {
  const out = items.slice();
  let state = s;
  for (let i = out.length - 1; i > 0; i--) {
    const [r, after] = next(state);
    state = after;
    const j = r % (i + 1);
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return [out, state];
}
