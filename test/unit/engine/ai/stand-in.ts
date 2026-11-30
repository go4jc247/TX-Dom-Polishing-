// The stand-in that played Tennessee 51 before its bots were fitted (docs/PLAN-TN51-MOON.md stage 3), kept as a test
// opponent the real bots must beat. It makes legal, plausible moves and no attempt to play well. Like the real bots it
// answers from its seat's view alone, and the same view always gets the same move.

import type { Pip } from "../../../../src/engine/tiles.ts";
import { hasPip } from "../../../../src/engine/tiles.ts";
import type { Action } from "../../../../src/engine/t42/state.ts";
import type { SeatView } from "../../../../src/engine/t42/view.ts";
import type { Player } from "../../../../src/engine/ai/player.ts";

/** The dealer bids the lowest bid when everyone before has passed, so a table of stand-ins plays every hand out. */
function bidAction(view: SeatView): Action | null {
  const lowest = view.legal.find((a) => a.type === "bid");
  if (view.seat === view.dealer && view.high === null && lowest !== undefined) return lowest;
  return view.legal.find((a) => a.type === "pass") ?? null;
}

/** Trump is the pip the hand holds most of (the higher pip on a tie); anything else only when no pip is offered. */
function contractAction(view: SeatView): Action | null {
  const held = (pip: Pip): number => view.hand.filter((t) => hasPip(t, pip)).length;
  let best: Action | null = null;
  let bestHeld = -1;
  for (const move of view.legal) {
    if (move.type !== "contract" || move.contract.kind !== "pip") continue;
    const count = held(move.contract.pip);
    if (count >= bestHeld) [best, bestHeld] = [move, count];
  }
  return best ?? view.legal[0] ?? null;
}

/** It lays down whenever it may (a lay-down is offered only when it is certain), never calls, else plays a legal tile. */
function playAction(view: SeatView): Action | null {
  if (view.legal.some((a) => a.type === "callDouble")) return { type: "callDouble", call: false };
  return view.legal.find((a) => a.type === "layDown") ?? view.legal[0] ?? null;
}

export const STAND_IN: Player = { bid: bidAction, contract: contractAction, play: playAction };
