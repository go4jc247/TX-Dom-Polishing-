// How fast the double-dummy solver is: `node tools/bench-solver.ts [deals]` solves random Texas 42 positions with 7, 5
// and 3 tricks left (every legal move of the seat to play, yes/no for its objective, and best points for the trump
// hands) and prints nodes and milliseconds per solve, median and 95th percentile. It also times the engine's own
// legalPlays and trickWinner against the solver's compiled rules, the reason the solver has them.

import { performance } from "node:perf_hooks";
import { legalPlays, trickWinner } from "../src/engine/core/contract.ts";
import type { Play } from "../src/engine/core/contract.ts";
import { CompiledRules } from "../src/engine/ai/search/rules.ts";
import { bestPoints, solveMoves } from "../src/engine/ai/search/solver.ts";
import { seedRng, shuffle } from "../src/engine/rng.ts";
import type { Seat } from "../src/engine/seats.ts";
import { T42 } from "../src/engine/t42/ruleset.ts";
import { randomPosition } from "./solver-deals.ts";

const BUDGET = 20_000_000;

function percentile(sorted: readonly number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
}

interface Sample {
  readonly nodes: number;
  readonly ms: number;
}

function summary(label: string, samples: readonly Sample[]): string {
  const nodes = samples.map((s) => s.nodes).sort((a, b) => a - b);
  const ms = samples.map((s) => s.ms).sort((a, b) => a - b);
  const cell = (v: number): string => v.toFixed(v < 10 ? 2 : 0).padStart(9);
  return `${label.padEnd(26)} ${cell(percentile(nodes, 0.5))} ${cell(percentile(nodes, 0.95))} ${cell(percentile(ms, 0.5))} ${cell(percentile(ms, 0.95))} ${cell(Math.max(...ms))}`;
}

function timed<T>(run: () => T): [T, number] {
  const start = performance.now();
  const result = run();
  return [result, performance.now() - start];
}

interface Rows {
  readonly yesNo: Sample[];
  /** Yes/no with the target at the most the best move can reach: the closest question a position has. */
  readonly atPar: Sample[];
  readonly best: Sample[];
  unknown: number;
}

function measure(deals: number, tricksLeft: number): Rows {
  let rng = seedRng([tricksLeft, 42, 2026, 12]);
  const rows: Rows = { yesNo: [], atPar: [], best: [], unknown: 0 };
  for (let n = 0; n < deals; n++) {
    const [{ position, objective }, after] = randomPosition(rng, tricksLeft);
    rng = after;
    const [solved, ms] = timed(() => solveMoves(position, objective, BUDGET));
    rows.yesNo.push({ nodes: solved.nodes, ms });
    rows.unknown += solved.moves.filter((m) => m.makes === null).length;
    if (position.contract.kind === "nello") continue;
    const [points, pointsMs] = timed(() => bestPoints(position, BUDGET));
    rows.best.push({ nodes: points.nodes, ms: pointsMs });
    const par = Math.max(...points.moves.map((m) => m.points ?? 0));
    const [close, closeMs] = timed(() => solveMoves(position, { kind: "points", target: par }, BUDGET));
    rows.atPar.push({ nodes: close.nodes, ms: closeMs });
  }
  return rows;
}

/** Calls per millisecond of the engine's legalPlays + trickWinner, and of the compiled rules' legal + beats. */
function ruleSpeed(): string {
  const contract = { kind: "pip", pip: 4 } as const;
  const rules = new CompiledRules(T42.tiles, contract);
  const [tiles] = shuffle(T42.tiles, seedRng([1, 1, 1, 1]));
  const hand = tiles.slice(0, 7);
  const trick: Play[] = tiles.slice(7, 11).map((tile, i) => ({ seat: i as Seat, tile }));
  const lead = trick[0]?.tile ?? "00";
  const loops = 200_000;
  const [, engineMs] = timed(() => {
    for (let i = 0; i < loops; i++) {
      legalPlays(hand, lead, contract, { forceTrumpDouble: false });
      trickWinner(trick, contract);
    }
  });
  const mask = rules.maskOf(hand);
  const numbers = trick.map((p) => rules.numberOf(p.tile));
  const [, fastMs] = timed(() => {
    for (let i = 0; i < loops; i++) {
      rules.legal(mask, numbers[0] ?? 0, false);
      numbers.reduce((w, t) => (rules.beats(t, w, numbers[0] ?? 0) ? t : w), numbers[0] ?? 0);
    }
  });
  const rate = (ms: number): string => `${Math.round(loops / ms)} per ms (${((ms / loops) * 1e6).toFixed(0)} ns each)`;
  return `engine legalPlays+trickWinner: ${rate(engineMs)}; compiled legal+beats: ${rate(fastMs)}`;
}

const deals = Number(process.argv[2] ?? 1000);
console.log(ruleSpeed());
console.log(`${deals} random deals and contracts per row; budget ${BUDGET} nodes`);
console.log(
  `${"".padEnd(26)} ${"nodes p50".padStart(9)} ${"nodes p95".padStart(9)} ${"ms p50".padStart(9)} ${"ms p95".padStart(9)} ${"ms max".padStart(9)}`,
);
for (const tricksLeft of [7, 5, 3]) {
  const { yesNo, atPar, best, unknown } = measure(deals, tricksLeft);
  console.log(summary(`${tricksLeft} left, yes/no all moves`, yesNo));
  console.log(summary(`${tricksLeft} left, yes/no at par`, atPar));
  console.log(summary(`${tricksLeft} left, best points`, best));
  if (unknown > 0) console.log(`  ${unknown} answers ran out of budget`);
}
