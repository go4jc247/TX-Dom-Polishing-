// A computer player. It sees exactly what a person in its seat would see (a SeatView) and answers with one of the
// moves listed in that view, so a bot can never cheat or make an illegal move. The same view always gets the same
// move: bots hold no state and use no randomness, which keeps games replayable from their event log.

import { partnerOf } from "../t42/table.ts";
import type { Tile } from "../tiles.ts";
import { tile } from "../tiles.ts";
import type { Bid } from "../t42/bidding.ts";
import type { Contract } from "../core/contract.ts";
import type { Action } from "../t42/state.ts";
import type { SeatView } from "../t42/view.ts";
import { chooseBid, chooseContract } from "./bidding.ts";
import { know } from "./knowledge.ts";
import { nelloPlay } from "./nello.ts";
import type { PlayStrategy } from "./play.ts";
import { trumpPlay } from "./play.ts";
import type { Player } from "./player.ts";
import { movesBy } from "./player.ts";
import { STAND_IN } from "./stand-in.ts";

function strategyFor(c: Contract): PlayStrategy {
  return c.kind === "nello" ? nelloPlay : trumpPlay;
}

function bidAction(view: SeatView): Action | null {
  const bids = view.legal.flatMap((a): Bid[] => (a.type === "bid" ? [a.bid] : []));
  const partnerHigh = view.high !== null && view.high.seat === partnerOf(view.seat) ? view.high.bid : null;
  const bid = chooseBid(view.hand, bids, partnerHigh);
  if (bid !== null) return { type: "bid", bid };
  return view.legal.find((a) => a.type === "pass") ?? null;
}

function contractAction(view: SeatView): Action | null {
  const choices = view.legal.flatMap((a): Contract[] => (a.type === "contract" ? [a.contract] : []));
  const bid = view.high?.bid ?? null;
  if (choices.length === 0 || bid === null) return null;
  return { type: "contract", contract: chooseContract(view.hand, choices, bid) };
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

const T42_PLAYER: Player = { bid: bidAction, contract: contractAction, play: playAction };

/** Each game's bot: Texas 42's own, and a stand-in for Tennessee 51 until its bots are fitted. */
const PLAYERS: { readonly [Game in SeatView["game"]]: Player } = { t42: T42_PLAYER, tn51: STAND_IN };

/** The bot's move for `view`, or null when the view lists none (it isn't this seat's turn). */
export function chooseAction(view: SeatView): Action | null {
  return movesBy(PLAYERS[view.game], view) ?? view.legal[0] ?? null;
}
