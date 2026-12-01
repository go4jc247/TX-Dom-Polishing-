// The curve fits the calibration tools use to turn simulated hands into bidding weights: which hands are fitted, a
// least-squares line over a hand's shape (with how far the results scatter around it) printed as a points model, and a
// logistic curve for a chance of success.

import type { Kind } from "../src/engine/ai/bidding.ts";
import type { Shape } from "../src/engine/ai/shape.ts";

/** Every feature of a hand's shape, in the order a points model lists its weights. */
export const SHAPE_FEATURES: readonly (keyof Shape)[] = [
  "trumps",
  "topTrumps",
  "sideDoubles",
  "coveredOffs",
  "looseCount",
  "voids",
  "count",
];

/**
 * Only hands someone might bid with are fitted, so the weights describe the hands that matter, not the far more
 * common hopeless ones (a pip with one trump), which would otherwise dominate the fit.
 */
export function worthBidding(shape: Shape, kind: Kind): boolean {
  return kind === "noTrump" ? shape.sideDoubles >= 3 : shape.trumps >= 3;
}

/**
 * Solves the least-squares fit of `ys` against `rows` (each with a leading 1) by the normal equations, each row
 * counted `weights[r]` times (1 when not given), and `ridge` added to the diagonal to keep the solve steady.
 */
function leastSquares(
  rows: readonly (readonly number[])[],
  ys: readonly number[],
  weights?: readonly number[],
  ridge = 1e-6,
): number[] {
  const n = rows[0]?.length ?? 0;
  // The augmented matrix [XᵀX | Xᵀy], stored flat, n rows of n + 1.
  const width = n + 1;
  const a = new Array<number>(n * width).fill(0);
  const at = (i: number, j: number): number => a[i * width + j] ?? 0;
  const add = (i: number, j: number, v: number): void => {
    a[i * width + j] = at(i, j) + v;
  };
  rows.forEach((row, r) => {
    const y = ys[r] ?? 0;
    const w = weights?.[r] ?? 1;
    row.forEach((xi, i) => {
      row.forEach((xj, j) => add(i, j, w * xi * xj));
      add(i, n, w * xi * y);
    });
  });
  for (let i = 0; i < n; i++) add(i, i, ridge);
  for (let col = 0; col < n; col++) {
    const pivot = at(col, col);
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = at(r, col) / pivot;
      for (let c = col; c <= n; c++) add(r, c, -f * at(col, c));
    }
  }
  return Array.from({ length: n }, (_, i) => at(i, n) / at(i, i));
}

/** A fitted line: one coefficient per column (the first the base), and the spread of the results around it. */
export interface LinearFit {
  readonly coefficients: readonly number[];
  readonly spread: number;
}

/** The least-squares line through `ys` against `rows` (each with a leading 1), and its residual spread. */
export function linearFit(rows: readonly number[][], ys: readonly number[]): LinearFit {
  const coefficients = leastSquares(rows, ys);
  const sse = rows.reduce((sum, row, r) => {
    const fit = row.reduce((s, x, i) => s + x * (coefficients[i] ?? 0), 0);
    return sum + ((ys[r] ?? 0) - fit) ** 2;
  }, 0);
  return { coefficients, spread: Math.sqrt(sse / Math.max(1, rows.length - coefficients.length)) };
}

/** A sample's row for fitting `features`: a leading 1, then each feature of its shape. */
export function shapeRow(shape: Shape, features: readonly (keyof Shape)[]): number[] {
  return [1, ...features.map((f) => shape[f])];
}

/**
 * Fits `ys` against rows made by `shapeRow` over `features`, prints the result as a points model (a feature left out
 * of the fit has weight 0) and returns it.
 */
export function reportPoints(
  kind: Kind,
  features: readonly (keyof Shape)[],
  rows: readonly number[][],
  ys: readonly number[],
): LinearFit {
  const fit = linearFit(rows, ys);
  const [base = 0, ...rest] = fit.coefficients;
  const weightOf = (f: keyof Shape): number => rest[features.indexOf(f)] ?? 0;
  const weights = SHAPE_FEATURES.map((f) => `${f}: ${weightOf(f).toFixed(2)}`).join(", ");
  console.log(`${kind}: { base: ${base.toFixed(2)}, weights: { ${weights} }, spread: ${fit.spread.toFixed(2)} }`);
  return fit;
}

/** One band of a measure: from `lo` up to `hi`, and how many of the samples in it succeeded. */
export interface Band {
  readonly lo: number;
  readonly hi: number;
  readonly made: number;
  readonly of: number;
}

/** Prints, by `line`, how often samples succeeded in each band between consecutive `edges`, to check a fitted curve. */
export function printBands(
  edges: readonly number[],
  xs: readonly number[],
  ok: readonly boolean[],
  line: (band: Band) => string,
): void {
  for (let b = 0; b + 1 < edges.length; b++) {
    const lo = edges[b] ?? 0;
    const hi = edges[b + 1] ?? Infinity;
    const inBand = xs.flatMap((x, i) => (x >= lo && x < hi ? [ok[i] === true] : []));
    console.log(line({ lo, hi, made: inBand.filter(Boolean).length, of: inBand.length }));
  }
}

/**
 * Fits P(success) = logistic(offsets[r] + w · row) to success rates `ys` (0 to 1), each row counted `weights[r]` times
 * (offsets 0 when not given; the ridge then pulls a fit toward the offset alone), by Newton's
 * method as repeated weighted least squares. A small ridge keeps a feature that alone settles the answer (seven trumps
 * take every trick) from running off to infinity.
 */
export function logisticRegression(
  rows: readonly (readonly number[])[],
  ys: readonly number[],
  weights: readonly number[],
  offsets?: readonly number[],
): number[] {
  let w: number[] = new Array<number>(rows[0]?.length ?? 0).fill(0);
  for (let step = 0; step < 30; step++) {
    const z: number[] = [];
    const v: number[] = [];
    rows.forEach((row, r) => {
      const offset = offsets?.[r] ?? 0;
      const eta = offset + row.reduce((sum, x, i) => sum + x * (w[i] ?? 0), 0);
      const p = Math.min(1 - 1e-4, Math.max(1e-4, 1 / (1 + Math.exp(-eta))));
      z.push(eta - offset + ((ys[r] ?? 0) - p) / (p * (1 - p)));
      v.push((weights[r] ?? 1) * p * (1 - p));
    });
    const next = leastSquares(rows, z, v, 1);
    const moved = next.reduce((most, x, i) => Math.max(most, Math.abs(x - (w[i] ?? 0))), 0);
    w = next;
    if (moved < 1e-6) break;
  }
  return w;
}

/** Fits P(success) = logistic(b0 + b1·x) by Newton's method. */
export function logisticFit(xs: readonly number[], ok: readonly boolean[]): [number, number] {
  let b0 = 0;
  let b1 = 0;
  for (let step = 0; step < 50; step++) {
    let g0 = 0;
    let g1 = 0;
    let h00 = 0;
    let h01 = 0;
    let h11 = 0;
    xs.forEach((x, i) => {
      const p = 1 / (1 + Math.exp(-(b0 + b1 * x)));
      const err = (ok[i] ? 1 : 0) - p;
      const w = p * (1 - p);
      g0 += err;
      g1 += err * x;
      h00 += w;
      h01 += w * x;
      h11 += w * x * x;
    });
    const det = h00 * h11 - h01 * h01;
    b0 += (h11 * g0 - h01 * g1) / det;
    b1 += (h00 * g1 - h01 * g0) / det;
  }
  return [b0, b1];
}
