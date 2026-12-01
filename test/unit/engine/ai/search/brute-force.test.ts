// The solver against a plain minimax written straight on the engine's rules (no masks, no pruning, no table), on
// random endings of three tricks or fewer, some of them in the middle of a trick.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Play } from "../../../../../src/engine/core/contract.ts";
import { legalPlays, trickWinner } from "../../../../../src/engine/core/contract.ts";
import type { Objective } from "../../../../../src/engine/ai/search/objective.ts";
import type { Position } from "../../../../../src/engine/ai/search/position.ts";
import { bestPoints, solveMoves } from "../../../../../src/engine/ai/search/solver.ts";
import type { RngState } from "../../../../../src/engine/rng.ts";
import { seedRng } from "../../../../../src/engine/rng.ts";
import type { Seat } from "../../../../../src/engine/seats.ts";
import { trickPoints } from "../../../../../src/engine/t42/play.ts";
import type { Tile } from "../../../../../src/engine/tiles.ts";
import type { Dealt } from "../../../../../tools/solver-deals.ts";
import { pick, randomPosition, seatToPlay } from "../../../../../tools/solver-deals.ts";
import { games } from "../../../scale.ts";

function after(p: Position, seat: Seat, tile: Tile): Position {
  const hands = p.hands.map((h, s) => (s === seat ? h.filter((t) => t !== tile) : h));
  const trick: Play[] = [...p.trick, { seat, tile }];
  if (trick.length < 4 - p.sittingOut.length) return { ...p, hands, trick };
  const winner = trickWinner(trick, p.contract).seat;
  const points = p.points.map((v, side) => (side === winner % 2 ? v + trickPoints(trick.map((x) => x.tile)) : v));
  return {
    ...p,
    hands,
    trick: [],
    leader: winner,
    points,
    doubleCalled: false,
  };
}

/** Whether the bidding side meets `objective` with best play from `p`; `caught` says a Nello bidder took a trick. */
function bruteMakes(p: Position, objective: Objective, lostTrick: boolean): boolean {
  const seat = seatToPlay(p);
  const hand = p.hands[seat] ?? [];
  if (hand.length === 0) return finalMakes(p, objective, lostTrick);
  const ours = (s: Seat): boolean => (objective.kind === "nello" ? s === p.bidder : s % 2 === p.bidder % 2);
  const outcomes = legalPlays(hand, p.trick[0]?.tile ?? null, p.contract, {
    forceTrumpDouble: p.doubleCalled,
  }).map((tile) => {
    const next = after(p, seat, tile);
    const finished = next.trick.length === 0;
    const loses = finished && ours(next.leader) === (objective.kind === "nello");
    return bruteMakes(next, objective, lostTrick || loses);
  });
  return ours(seat) ? outcomes.some((m) => m) : outcomes.every((m) => m);
}

function finalMakes(p: Position, objective: Objective, lostTrick: boolean): boolean {
  if (objective.kind === "points") return (p.points[p.bidder % 2] ?? 0) >= objective.target;
  return !lostTrick;
}

/** The bidding side's final points with best play from `p`. */
function brutePoints(p: Position): number {
  const seat = seatToPlay(p);
  const hand = p.hands[seat] ?? [];
  if (hand.length === 0) return p.points[p.bidder % 2] ?? 0;
  const values = legalPlays(hand, p.trick[0]?.tile ?? null, p.contract, {
    forceTrumpDouble: p.doubleCalled,
  }).map((tile) => brutePoints(after(p, seat, tile)));
  return seat % 2 === p.bidder % 2 ? Math.max(...values) : Math.min(...values);
}

/** A random ending: one to three tricks left, and up to two tiles already in the trick. */
function randomEnding(rng: RngState): [Dealt, RngState] {
  const [tricksLeft, afterTricks] = pick(3, rng);
  const [played, afterPlayed] = pick(3, afterTricks);
  return randomPosition(afterPlayed, tricksLeft + 1, played);
}

/** Whether the objective already failed before `p`: a Nello bidder caught, or a trick lost when all were bid. */
function alreadyLost(p: Position, objective: Objective): boolean {
  const ours = p.points[p.bidder % 2] ?? 0;
  const theirs = p.points[(p.bidder + 1) % 2] ?? 0;
  if (objective.kind === "nello") return ours > 0;
  return objective.kind === "allTricks" && theirs > 0;
}

test("the solver's yes/no answers agree with brute force on random endings", () => {
  let rng = seedRng([9, 9, 9, 9]);
  for (let n = 0; n < games(150, 1500); n++) {
    const [{ position, objective }, afterDeal] = randomEnding(rng);
    rng = afterDeal;
    const seat = seatToPlay(position);
    for (const m of solveMoves(position, objective, 1e7).moves) {
      const expected = bruteMakes(after(position, seat, m.tile), objective, alreadyLost(position, objective));
      assert.equal(m.makes, expected, `${JSON.stringify(position)} ${JSON.stringify(objective)} ${m.tile}`);
    }
  }
});

test("the solver's best points agree with brute force on random endings", () => {
  let rng = seedRng([3, 1, 4, 1]);
  for (let n = 0; n < games(150, 1500); n++) {
    const [{ position }, afterDeal] = randomEnding(rng);
    rng = afterDeal;
    if (position.contract.kind === "nello") continue;
    const seat = seatToPlay(position);
    for (const m of bestPoints(position, 1e7).moves)
      assert.equal(m.points, brutePoints(after(position, seat, m.tile)), `${JSON.stringify(position)} ${m.tile}`);
  }
});
