// Texas Moon's bot: one answer for each phase that asks a seat for a move. It bids by judging its hand over every
// tile the widow could be (bidding.ts); as bid winner it keeps the hand that bids best, with or without the widow,
// and names the trump most likely to make the bid (judge.ts); then it plays (play.ts). Everything comes from the
// seat's view, so like every bot it knows only what a person in its seat would.

import type { Tile } from "../../tiles.ts";
import { moonContractChoices } from "../../moon/bidding.ts";
import type { MoonAction, MoonBid } from "../../moon/state.ts";
import type { MoonView } from "../../moon/view.ts";
import { chooseMoonBid } from "./bidding.ts";
import type { MoonHand } from "./judge.ts";
import { bestHand, bestProspect, handsWithWidow, prospects } from "./judge.ts";
import { moonPlayMove } from "./play.ts";
import { MOON_BIDDING } from "./weights.ts";

function bidMove(view: MoonView): MoonAction | null {
  const choices = view.legal.flatMap((a): MoonBid[] => (a.type === "bid" ? [a.bid] : []));
  const bid = chooseMoonBid(MOON_BIDDING, view.hand, moonContractChoices(view.options), choices);
  if (bid !== null) return { type: "bid", bid };
  return view.legal.find((a) => a.type === "pass") ?? null;
}

/**
 * Which tile, if any, the bid winner trades for the widow: the trade that leaves the hand that bids best, by its
 * chance of making the bid with its best trump; keeping the hand on a tie.
 */
export function widowTrade(view: MoonView): Tile | null {
  const bid = view.high?.bid ?? null;
  if (view.widow === null || bid === null) return null;
  const contracts = moonContractChoices(view.options);
  const hands: MoonHand[] = handsWithWidow(view.hand, view.widow);
  const { index } = bestHand(
    MOON_BIDDING,
    hands.map((hand) => prospects(MOON_BIDDING, hand, contracts)),
    bid,
  );
  return index === 0 ? null : (hands[index]?.shown ?? null);
}

function widowMove(view: MoonView): MoonAction | null {
  if (!view.legal.some((a) => a.type === "keep")) return null;
  const given = widowTrade(view);
  return given === null ? { type: "keep" } : { type: "swap", tile: given };
}

/** The trump most likely to make the bid with the hand kept, the widow spot's tile now out of play. */
function contractMove(view: MoonView): MoonAction | null {
  const bid = view.high?.bid ?? null;
  const contracts = view.legal.flatMap((a) => (a.type === "contract" ? [a.contract] : []));
  if (view.widow === null || bid === null || contracts.length === 0) return null;
  const choices = prospects(MOON_BIDDING, { tiles: view.hand, shown: view.widow }, contracts);
  return { type: "contract", contract: bestProspect(MOON_BIDDING, choices, bid).contract };
}

/** The bot's move for a Texas Moon `view`; null in a phase where nobody moves. */
export function moonMove(view: MoonView): MoonAction | null {
  switch (view.phase) {
    case "bidding":
      return bidMove(view);
    case "widow":
      return widowMove(view);
    case "contract":
      return contractMove(view);
    case "play":
      return moonPlayMove(view);
    case "handOver":
    case "gameOver":
      return null;
  }
}
