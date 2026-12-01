// What Texas 42 hands make, by solving (R-042 stage 3): seeded hands for the bidder (seat 0), and for each contract it
// could name the other three hands dealt many times and each deal solved double-dummy with the bidder leading. A
// trump contract's answer per deal is the highest bid level (30 to 42 points) its side reaches, 42 being every trick
// (so also 84); a Nello's is whether the bidder loses every trick. `tools/fit-bidding.ts` turns these into the
// bidding model. Hand `i` is dealt from seed `i` alone, so any range of hands can be solved apart (in parallel) and
// joined. Run: node tools/bid-deals.ts <first hand> <hands> <deals a contract> <out.json>

import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Contract } from "../src/engine/core/contract.ts";
import { trumpContracts } from "../src/engine/core/contract.ts";
import type { Position } from "../src/engine/ai/search/position.ts";
import { CompiledRules } from "../src/engine/ai/search/rules.ts";
import { highestReached, meets } from "../src/engine/ai/search/solver.ts";
import type { RngState } from "../src/engine/rng.ts";
import { seedRng, shuffle } from "../src/engine/rng.ts";
import type { Seat } from "../src/engine/seats.ts";
import type { Tile } from "../src/engine/tiles.ts";
import { hasPip } from "../src/engine/tiles.ts";
import { T42 } from "../src/engine/t42/ruleset.ts";

/** The bid levels of one mark: 30 to 42. */
export const LEVELS: readonly number[] = Array.from({ length: 13 }, (_, i) => T42.minBid + i);

/** Every contract a Texas 42 bidder may name. */
export const BID_CONTRACTS: readonly Contract[] = [
  ...trumpContracts(T42.pips, [true, false]),
  { kind: "nello", doublesOwnSuit: false },
  { kind: "nello", doublesOwnSuit: true },
];

/** A deal the solver gives up on (far past the usual cost) is left out rather than guessed. */
const BUDGET = 3_000_000;

export interface SolvedHand {
  readonly hand: readonly Tile[];
  /**
   * Per contract (as BID_CONTRACTS), per deal: a trump contract's highest level reached as an index into LEVELS (-1
   * none), a Nello's 1 made or 0 caught; deals the solver gave up on are left out.
   */
  readonly results: readonly (readonly number[])[];
}

function handSeed(i: number): RngState {
  return seedRng([0x42b1d, i >>> 0, 0x5eed, 3]);
}

function positionFor(hands: (readonly Tile[])[], contract: Contract): Position {
  const nello = contract.kind === "nello";
  return {
    seatRing: T42.seatRing,
    tiles: T42.tiles,
    contract,
    hands,
    trick: [],
    leader: 0 as Seat,
    sittingOut: nello ? [2 as Seat] : [],
    bidder: 0 as Seat,
    points: [0, 0],
    doubleCalled: false,
    callOpen: contract.kind === "pip",
  };
}

function solveDeal(hands: (readonly Tile[])[], contract: Contract, rules: CompiledRules): number | null {
  const position = positionFor(hands, contract);
  if (contract.kind !== "nello") return highestReached(position, LEVELS, BUDGET, rules);
  const made = meets(position, { kind: "nello" }, BUDGET, rules);
  return made === null ? null : Number(made);
}

/** Hand `i` and its deals solved under every contract. */
/** `hand` with the other tiles (`rest`) dealt `deals` times, solved under each contract `solved` picks. */
function solveDealt(
  hand: readonly Tile[],
  rest: readonly Tile[],
  start: RngState,
  deals: number,
  solved: (contract: Contract) => boolean,
): SolvedHand {
  let rng = start;
  const dealt: (readonly Tile[])[][] = [];
  for (let d = 0; d < deals; d++) {
    const [others, after] = shuffle(rest, rng);
    rng = after;
    dealt.push([hand, others.slice(0, 7), others.slice(7, 14), others.slice(14)]);
  }
  const results = BID_CONTRACTS.map((contract) => {
    if (!solved(contract)) return [];
    const rules = new CompiledRules(T42.tiles, contract);
    return dealt.flatMap((hands) => {
      const answer = solveDeal(hands, contract, rules);
      return answer === null ? [] : [answer];
    });
  });
  return { hand, results };
}

/** Hand `i` and its deals solved under every contract. */
export function solveHand(i: number, deals: number): SolvedHand {
  const [tiles, afterHand] = shuffle(T42.tiles, handSeed(i));
  return solveDealt(tiles.slice(0, 7), tiles.slice(7), afterHand, deals, () => true);
}

/**
 * Strong hand `i`: five to seven trumps of one pip (by `i`) and the rest at random, solved with that pip trump. Such
 * hands are rare among dealt ones, yet they are the ones that bid high, 84 among them, so they get hands of their own.
 */
export function solveStrongHand(i: number, deals: number): SolvedHand {
  const pip = T42.pips[i % T42.pips.length] ?? 6;
  const [suit, afterSuit] = shuffle(
    T42.tiles.filter((t) => hasPip(t, pip)),
    seedRng([0x42b1d, i >>> 0, 0x5eed, 4]),
  );
  const trumps = suit.slice(0, 5 + (Math.floor(i / T42.pips.length) % 3));
  const [others, afterOthers] = shuffle(
    T42.tiles.filter((t) => !trumps.includes(t)),
    afterSuit,
  );
  const hand = [...trumps, ...others.filter((t) => !hasPip(t, pip)).slice(0, 7 - trumps.length)];
  const rest = T42.tiles.filter((t) => !hand.includes(t));
  return solveDealt(hand, rest, afterOthers, deals, (c) => c.kind === "pip" && c.pip === pip);
}

function main(): void {
  const [first = "0", count = "10", deals = "16", out, strong] = process.argv.slice(2);
  if (out === undefined) {
    console.error("usage: node tools/bid-deals.ts <first hand> <hands> <deals a contract> <out.json> [strong]");
    process.exitCode = 2;
    return;
  }
  const solve = strong === "strong" ? solveStrongHand : solveHand;
  const solved: SolvedHand[] = [];
  const start = performance.now();
  for (let i = Number(first); i < Number(first) + Number(count); i++) solved.push(solve(i, Number(deals)));
  writeFileSync(out, JSON.stringify(solved));
  console.log(`${solved.length} hands in ${((performance.now() - start) / 1000).toFixed(1)} s`);
}

// Run as a script, not when fit-bidding.ts reads its contracts and levels.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
