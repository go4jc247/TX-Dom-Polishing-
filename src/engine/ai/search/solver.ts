// The double-dummy solver's entry: for a position with every hand open, what each legal move leads to. `solveMoves`
// answers yes or no per move (can the bidding side still meet its objective?); `bestPoints` finds, per move, the most
// points the bidding side can be sure of, by repeated yes/no questions that share one transposition table. Both stop
// at the caller's budget of search nodes; a move not settled by then is answered null.

import type { Tile } from "../../tiles.ts";
import { nextSeat } from "../../seats.ts";
import type { Seat } from "../../seats.ts";
import type { Objective } from "./objective.ts";
import { measureOf, stillNeeded } from "./objective.ts";
import { representative } from "./ordering.ts";
import type { Position } from "./position.ts";
import { CompiledRules, tilesIn } from "./rules.ts";
import { OutOfBudget, Search } from "./search.ts";

export interface MoveAnswer {
  readonly tile: Tile;
  /** Whether the bidding side can still meet the objective after this move; null when the budget ran out first. */
  readonly makes: boolean | null;
  /** Leading this tile, the leader should call for the double (only ever true when the call changes the answer). */
  readonly call: boolean;
}

export interface MovePoints {
  readonly tile: Tile;
  /** The bidding side's points at the end of the hand, with best play by all; null when the budget ran out. */
  readonly points: number | null;
  readonly call: boolean;
}

export interface Solved<Answer> {
  readonly moves: readonly Answer[];
  /** Search nodes visited. */
  readonly nodes: number;
}

function startSearch(position: Position, objective: Objective, budget: number, rules: CompiledRules): Search {
  const { seatRing, sittingOut } = position;
  const seats = Array.from({ length: seatRing.seats }, (_, s) => s as Seat);
  const playing = seats.filter((s) => !sittingOut.includes(s));
  return new Search({
    rules,
    measure: measureOf(objective, position),
    nextSeat: seats.map((s) => nextSeat(seatRing, s, sittingOut)),
    inPlay: playing.length,
    hands: seats.map((s) => (playing.includes(s) ? rules.maskOf(position.hands[s] ?? []) : 0)),
    trickTiles: position.trick.map((p) => rules.numberOf(p.tile)),
    trickSeats: position.trick.map((p) => p.seat),
    leader: position.leader,
    doubleCalled: position.doubleCalled,
    callOpen: position.callOpen,
    budget,
  });
}

/** For each move, what `ask` finds without and (when leading allows it) with a call; the mover keeps the better. */
function perMove<Value>(
  position: Position,
  objective: Objective,
  budget: number,
  ask: (search: Search, t: number, call: boolean) => Value,
  rules: CompiledRules = new CompiledRules(position.tiles, position.contract),
): Solved<{
  readonly tile: Tile;
  readonly value: Value | null;
  readonly call: boolean;
}> {
  const search = startSearch(position, objective, budget, rules);
  const favoured = measureOf(objective, position).favoured[search.toPlay] === 1;
  const legal = search.legalMoves();
  const live = search.live();
  const found = new Map<number, { value: Value | null; call: boolean }>();
  const better = (a: Value, b: Value): boolean => (favoured ? a > b : a < b);
  const answerFor = (t: number): { value: Value | null; call: boolean } => {
    try {
      const plain = ask(search, t, false);
      if (!search.mayCall(t)) return { value: plain, call: false };
      const called = ask(search, t, true);
      return better(called, plain) ? { value: called, call: true } : { value: plain, call: false };
    } catch (error) {
      if (error instanceof OutOfBudget) return { value: null, call: false };
      throw error;
    }
  };
  const moves = tilesIn(legal).map((t) => {
    const top = representative(search.rules, t, legal, live, search.outside());
    const answer = found.get(top) ?? answerFor(top);
    found.set(top, answer);
    return { tile: position.tiles[t] ?? "00", ...answer };
  });
  return { moves, nodes: search.nodes };
}

/**
 * Whether the bidding side can still meet `objective` after each legal move of the seat to play. `rules`: the
 * position's contract compiled, which a caller solving many positions of one contract compiles once.
 */
export function solveMoves(
  position: Position,
  objective: Objective,
  budget: number,
  rules: CompiledRules = new CompiledRules(position.tiles, position.contract),
): Solved<MoveAnswer> {
  const ask = (search: Search, t: number, call: boolean): boolean =>
    search.reachesAfter(t, call, stillNeeded(objective, position, search.tricksToPlay));
  const solved = perMove(position, objective, budget, ask, rules);
  return {
    moves: solved.moves.map((m) => ({
      tile: m.tile,
      makes: m.value,
      call: m.call,
    })),
    nodes: solved.nodes,
  };
}

/** The most the measure can be sure to gain after `t`: the highest yes, searched by halving. */
function mostAfter(search: Search, t: number, call: boolean): number {
  let low = 0;
  let high = search.most();
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (search.reachesAfter(t, call, mid)) low = mid;
    else high = mid - 1;
  }
  return low;
}

/** The bidding side's final points after each legal move of the seat to play, with best play by every seat. */
export function bestPoints(position: Position, budget: number): Solved<MovePoints> {
  const objective: Objective = { kind: "points", target: 0 };
  const sofar = position.points[position.seatRing.sideOf(position.bidder)] ?? 0;
  const solved = perMove(position, objective, budget, mostAfter);
  const moves = solved.moves.map((m) => ({
    tile: m.tile,
    points: m.value === null ? null : sofar + m.value,
    call: m.call,
  }));
  return { moves, nodes: solved.nodes };
}

/** `ask` on a fresh search of `position`, or null when the budget ran out first. */
function askAtStart<Answer>(
  position: Position,
  objective: Objective,
  budget: number,
  rules: CompiledRules,
  ask: (search: Search) => Answer,
): Answer | null {
  try {
    return ask(startSearch(position, objective, budget, rules));
  } catch (error) {
    if (error instanceof OutOfBudget) return null;
    throw error;
  }
}

/**
 * Of `targets` (ascending), the highest the bidding side's points reach from `position` with best play by every seat,
 * as its index (-1: none); null when the budget ran out first. One search and table, the targets found by halving:
 * for judging a hand before it is played, where only the bid levels matter.
 */
export function highestReached(
  position: Position,
  targets: readonly number[],
  budget: number,
  rules: CompiledRules = new CompiledRules(position.tiles, position.contract),
): number | null {
  const sofar = position.points[position.seatRing.sideOf(position.bidder)] ?? 0;
  return askAtStart(position, { kind: "points", target: 0 }, budget, rules, (search) => {
    let low = -1;
    let high = targets.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high + 1) / 2);
      if (search.reaches((targets[mid] ?? 0) - sofar)) low = mid;
      else high = mid - 1;
    }
    return low;
  });
}

/** Whether the bidding side meets `objective` from `position` with best play by all; null when the budget ran out. */
export function meets(
  position: Position,
  objective: Objective,
  budget: number,
  rules: CompiledRules = new CompiledRules(position.tiles, position.contract),
): boolean | null {
  return askAtStart(position, objective, budget, rules, (search) =>
    search.reaches(stillNeeded(objective, position, search.tricksToPlay)),
  );
}
