// A computer player. It sees exactly what a person in its seat would see (a SeatView) and answers with one of the
// moves listed in that view, so a bot can never cheat or make an illegal move. The same view always gets the same
// move: bots hold no state and use no randomness, which keeps games replayable from their event log. Given a
// partnership game's view (Texas 42, Tennessee 51) it answers with that game's move; given any game's, with any.

import type { Tile } from "../tiles.ts";
import { tile } from "../tiles.ts";
import type { Bid } from "../t42/bidding.ts";
import type { Contract } from "../core/contract.ts";
import type { ContractMove } from "../t42/moves.ts";
import { T42 } from "../t42/ruleset.ts";
import type { Action } from "../t42/state.ts";
import type { SeatView } from "../t42/view.ts";
import type { Action as AnyAction, SeatView as AnyView } from "../games.ts";
import type { MoonAction } from "../moon/state.ts";
import type { MoonView } from "../moon/view.ts";
import { TN51 } from "../tn51/ruleset.ts";
import type { HandJudge } from "./bidding.ts";
import { chooseBid, chooseContract } from "./bidding.ts";
import { know } from "./knowledge.ts";
import { nelloPlay } from "./nello.ts";
import type { PlayStrategy } from "./play.ts";
import { trumpPlay } from "./play.ts";
import type { Player } from "./player.ts";
import { movesBy } from "./player.ts";
import { chooseOpponentOut } from "./sit-out.ts";
import { T42_BIDDING } from "./t42/weights.ts";
import { TN51_BIDDING } from "./tn51/weights.ts";

function strategyFor(c: Contract): PlayStrategy {
  return c.kind === "nello" ? nelloPlay : trumpPlay;
}

function bidAction(judge: HandJudge, view: SeatView): Action | null {
  const bids = view.legal.flatMap((a): Bid[] => (a.type === "bid" ? [a.bid] : []));
  const { seatRing } = judge.rules;
  const high = view.high;
  const teamHigh = high !== null && seatRing.sideOf(high.seat) === seatRing.sideOf(view.seat) ? high.bid : null;
  const bid = chooseBid(judge, view.hand, bids, teamHigh);
  if (bid !== null) return { type: "bid", bid };
  return view.legal.find((a) => a.type === "pass") ?? null;
}

/**
 * The contract most likely to make the winning bid. Where a Nello is offered once per opponent the bidder may sit out
 * (Tennessee 51), the opponent is picked by `chooseOpponentOut`.
 */
function contractAction(judge: HandJudge, view: SeatView): Action | null {
  const moves = view.legal.filter((a): a is ContractMove => a.type === "contract");
  const bid = view.high?.bid ?? null;
  if (moves.length === 0 || bid === null) return null;
  const contract = chooseContract(
    judge,
    view.hand,
    moves.map((m) => m.contract),
    bid,
  );
  const named = JSON.stringify(contract);
  const opponents = moves.flatMap((m) =>
    m.opponentOut !== undefined && JSON.stringify(m.contract) === named ? [m.opponentOut] : [],
  );
  if (opponents.length === 0) return { type: "contract", contract };
  return { type: "contract", contract, opponentOut: chooseOpponentOut(view, opponents) };
}

/** Call for the trump double only when this hand doesn't hold it: calling then forces it out on the first trick. */
function callAction(view: SeatView): Action {
  const c = view.contract;
  const double = c?.kind === "pip" ? tile(c.pip, c.pip) : null;
  return { type: "callDouble", call: double !== null && !view.hand.includes(double) };
}

function playAction(view: SeatView): Action | null {
  if (view.legal.some((a) => a.type === "callDouble")) return callAction(view);
  if (view.legal.some((a) => a.type === "layDown")) return { type: "layDown" };
  const tiles = view.legal.flatMap((a): Tile[] => (a.type === "play" ? [a.tile] : []));
  if (tiles.length === 0) return null;
  const k = know(view);
  return { type: "play", tile: strategyFor(k.contract).choose(k, tiles) };
}

/** A partnership game's bot, judging hands by `judge`; everything after the contract reads the game from the view. */
function partnershipPlayer(judge: HandJudge): Player {
  return {
    bid: (view) => bidAction(judge, view),
    contract: (view) => contractAction(judge, view),
    play: playAction,
  };
}

/** Each partnership game's bot: the same play, each judging hands by its own game's fitted weights. */
const PLAYERS: { readonly [Game in SeatView["game"]]: Player } = {
  t42: partnershipPlayer({ rules: T42, model: T42_BIDDING }),
  tn51: partnershipPlayer({ rules: TN51, model: TN51_BIDDING }),
};

/**
 * Texas Moon's bot until stage 6 of docs/PLAN-TN51-MOON.md fits its own: a PLACEHOLDER that makes the first legal move
 * (the lowest bid, the first swap, the first trump, the first playable tile), so a room with bots never waits on it.
 */
function moonPlaceholder(view: MoonView): MoonAction | null {
  return view.legal[0] ?? null;
}

/** The bot's move for `view`, or null when the view lists none (it isn't this seat's turn). */
export function chooseAction(view: SeatView): Action | null;
export function chooseAction(view: AnyView): AnyAction | null;
export function chooseAction(view: AnyView): AnyAction | null {
  if (view.game === "moon") return moonPlaceholder(view);
  return movesBy(PLAYERS[view.game], view) ?? view.legal[0] ?? null;
}
