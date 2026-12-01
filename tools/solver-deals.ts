// Random Texas 42 positions for the solver's tests and speed measure: a seeded deal, a contract (any trump, no trump,
// Nello either way), a bidder and an objective, played forward by random legal plays (the engine's rules) to the
// number of tricks left asked for.

import type { Contract, Play } from "../src/engine/core/contract.ts";
import { legalPlays, trickWinner, trumpContracts } from "../src/engine/core/contract.ts";
import type { Objective } from "../src/engine/ai/search/objective.ts";
import type { Position } from "../src/engine/ai/search/position.ts";
import type { RngState } from "../src/engine/rng.ts";
import { next, shuffle } from "../src/engine/rng.ts";
import type { Seat } from "../src/engine/seats.ts";
import { nextSeat } from "../src/engine/seats.ts";
import { trickPoints } from "../src/engine/t42/play.ts";
import { T42 } from "../src/engine/t42/ruleset.ts";

/** Every Texas 42 contract: each pip, doubles with and without Follow Me, no trump, both Nellos. */
export const T42_CONTRACTS: readonly Contract[] = [
  ...trumpContracts(T42.pips, [false, true]),
  { kind: "nello", doublesOwnSuit: false },
  { kind: "nello", doublesOwnSuit: true },
];

/** A whole number from 0 to `n` - 1, and the next state. */
export function pick(n: number, rng: RngState): [number, RngState] {
  const [r, after] = next(rng);
  return [r % n, after];
}

export interface Dealt {
  readonly position: Position;
  readonly objective: Objective;
}

/** A fresh Texas 42 hand: the deal, contract, bidder and objective, before any tile is played. */
function freshHand(rng: RngState): [Dealt, RngState] {
  const [tiles, afterShuffle] = shuffle(T42.tiles, rng);
  const [c, afterContract] = pick(T42_CONTRACTS.length, afterShuffle);
  const [b, afterBidder] = pick(4, afterContract);
  const [o, afterObjective] = pick(18, afterBidder);
  const contract = T42_CONTRACTS[c] ?? { kind: "noTrump" };
  const bidder = b as Seat;
  const nello = contract.kind === "nello";
  const objective: Objective = nello
    ? { kind: "nello" }
    : o < 5
      ? { kind: "allTricks" }
      : { kind: "points", target: 30 + o - 5 };
  const position: Position = {
    seatRing: T42.seatRing,
    tiles: T42.tiles,
    contract,
    hands: [0, 1, 2, 3].map((s) => tiles.slice(s * 7, s * 7 + 7)),
    trick: [],
    leader: bidder,
    sittingOut: nello ? [((bidder + 2) % 4) as Seat] : [],
    bidder,
    points: [0, 0],
    doubleCalled: false,
    callOpen: contract.kind === "pip",
  };
  return [{ position, objective }, afterObjective];
}

/** The position after the seat to play plays a random legal tile (taking the trick when it completes). */
export function seatToPlay(position: Position): Seat {
  const last = position.trick.at(-1);
  return last === undefined ? position.leader : nextSeat(position.seatRing, last.seat, position.sittingOut);
}

function playRandom(position: Position, rng: RngState): [Position, RngState] {
  const { trick, contract, sittingOut } = position;
  const seat = seatToPlay(position);
  const hand = position.hands[seat] ?? [];
  const legal = legalPlays(hand, trick[0]?.tile ?? null, contract, {
    forceTrumpDouble: position.doubleCalled,
  });
  const [i, after] = pick(legal.length, rng);
  const tile = legal[i] ?? hand[0] ?? "00";
  const hands = position.hands.map((h, s) => (s === seat ? h.filter((t) => t !== tile) : h));
  const plays: Play[] = [...trick, { seat, tile }];
  const base = { ...position, hands, callOpen: false };
  if (plays.length < 4 - sittingOut.length) return [{ ...base, trick: plays }, after];
  const winner = trickWinner(plays, contract).seat;
  const points = [...position.points];
  points[winner % 2] = (points[winner % 2] ?? 0) + trickPoints(plays.map((p) => p.tile));
  return [{ ...base, trick: [], leader: winner, points, doubleCalled: false }, after];
}

/** A random position with `tricksLeft` tricks to finish, `played` tiles already in the trick in progress. */
export function randomPosition(rng: RngState, tricksLeft: number, played = 0): [Dealt, RngState] {
  let [dealt, state] = freshHand(rng);
  let { position } = dealt;
  const inPlay = 4 - position.sittingOut.length;
  for (let n = (7 - tricksLeft) * inPlay + played; n > 0; n--) [position, state] = playRandom(position, state);
  return [{ ...dealt, position }, state];
}
