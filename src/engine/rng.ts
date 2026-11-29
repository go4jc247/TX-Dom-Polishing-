// Seeded randomness (sfc32). The state is four 32-bit numbers so it can live in JSON game state and a game can be
// replayed exactly. Nothing in the engine calls Math.random.

export type RngState = readonly [number, number, number, number];

/** A starting state from any 32-bit seed. */
export function seedRng(seed: number): RngState {
  let s: RngState = [0x9e3779b9, 0x243f6a88, 0xb7e15162, seed >>> 0];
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
