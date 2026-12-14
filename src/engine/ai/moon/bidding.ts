// How a Texas Moon bot bids. It bids before it sees the widow, but the bid winner may trade a tile for it, so the
// bot weighs every tile the widow could be (each tile it doesn't hold, equally likely): for each, the hand it would
// keep and that hand's chance of making the bid (judge.ts). It shoots the moon by John's rule (shoot.ts), and
// otherwise bids the most tricks it is confident of making.

import type { Tile } from "../../tiles.ts";
import { MOON_SET } from "../../tiles.ts";
import type { Contract } from "../../core/contract.ts";
import type { MoonBid } from "../../moon/state.ts";
import type { MoonBiddingModel, Prospect } from "./judge.ts";
import { bestHand, handsWithWidow, prospects } from "./judge.ts";
import { SHOOT_WIDOWS, shootWidows } from "./shoot.ts";
import { note } from "../why.ts";

/** A bot bids only the tricks it expects to make at least this often. */
const CONFIDENCE = 0.6;

/** For each tile the widow could be, how each hand the bot could then keep stands with each contract. */
type WidowFutures = readonly (readonly (readonly Prospect[])[])[];

function widowFutures(model: MoonBiddingModel, hand: readonly Tile[], contracts: readonly Contract[]): WidowFutures {
  const unseen = MOON_SET.filter((t) => !hand.includes(t));
  return unseen.map((widow) => handsWithWidow(hand, widow).map((kept) => prospects(model, kept, contracts)));
}

/** The chance of making `bid`, over every tile the widow could be, keeping the best hand for each. */
function chanceOver(model: MoonBiddingModel, futures: WidowFutures, bid: MoonBid): number {
  const total = futures.reduce((sum, hands) => sum + bestHand(model, hands, bid).standing.chance, 0);
  return total / Math.max(1, futures.length);
}

/** The chance `hand` makes `bid` naming one of `contracts`, before it has seen the widow. */
export function chanceOfMoonBid(
  model: MoonBiddingModel,
  hand: readonly Tile[],
  contracts: readonly Contract[],
  bid: MoonBid,
): number {
  return chanceOver(model, widowFutures(model, hand, contracts), bid);
}

/** The bid to make from `choices` (the legal bids), or null to pass. */
export function chooseMoonBid(
  model: MoonBiddingModel,
  hand: readonly Tile[],
  contracts: readonly Contract[],
  choices: readonly MoonBid[],
): MoonBid | null {
  const futures = widowFutures(model, hand, contracts);
  const shoot = choices.find((b) => b.shoot);
  const widows = shootWidows(hand, contracts);
  if (shoot !== undefined && widows >= SHOOT_WIDOWS) {
    note(`Shot the moon: the hand shoots with ${widows} of the possible widows`, { widows, needs: SHOOT_WIDOWS });
    return shoot;
  }
  let best: MoonBid | null = null;
  const weighed: { tricks: number; chance: number }[] = [];
  for (const b of choices) {
    if (b.shoot) continue;
    const chance = chanceOver(model, futures, b);
    weighed.push({ tricks: b.tricks, chance: Math.round(chance * 1000) / 1000 });
    if (best !== null && b.tricks <= best.tricks) continue;
    if (chance >= CONFIDENCE) best = b;
  }
  note(
    best === null
      ? "Passed: no bid it is confident of making"
      : `Bid ${best.tricks}: the most tricks it is confident of`,
    {
      needs: CONFIDENCE,
      weighed,
    },
  );
  return best;
}
