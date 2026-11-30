// How a Texas Moon bot bids. It bids before it sees the widow, but the bid winner may trade a tile for it, so the
// bot weighs every tile the widow could be (each tile it doesn't hold, equally likely): for each, the hand it would
// keep and that hand's chance of making the bid (judge.ts). It shoots the moon with close to an even chance of all
// seven tricks (a made shoot all but wins the game), and otherwise bids the most tricks it is confident of making.

import type { Tile } from "../../tiles.ts";
import { MOON_SET } from "../../tiles.ts";
import type { Contract } from "../../core/contract.ts";
import type { MoonBid } from "../../moon/state.ts";
import type { MoonBiddingModel, Prospect } from "./judge.ts";
import { bestHand, handsWithWidow, prospects } from "./judge.ts";

/** A bot bids only the tricks it expects to make at least this often. */
const CONFIDENCE = 0.6;
/**
 * A shoot scores 21 made and -21 failed. Counted in points alone it pays once all seven tricks are more likely than
 * not, but a made shoot all but wins a game played to 21, so it pays sooner. In simulated games (400 each) of one bot
 * against two shooting from 0.55, the one shooting from 0.45 won 42% of games, from 0.3 or 0.2 44%, from 0.7 24%;
 * against two shooting from 0.3, the one shooting from 0.45 won 34% (a fair third), from 0.55 26%. From 0.2 to 0.45
 * the results are within the noise, so the bot shoots from 0.45, the least often of them (bots shooting from 0.3 shot
 * in nine hands in ten). Higher lose (1500 games each): one bot shooting from 0.5 against two from 0.45 won 33%, from
 * 0.55 29%, from 0.6 26%; one shooting from 0.45 against two from 0.5 won 36%. The shoot is a bet on the whole game
 * (made, it wins; failed, the shooter is out of it), so it pays from close to a seat's fair third, and three bots
 * shooting from 0.45 shoot in two hands in three. The chance is not overconfident: shoots judged 0.5 were made 55% of
 * the time, 0.7 75%, 0.9 98%.
 */
const SHOOT_CONFIDENCE = 0.45;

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
  if (shoot !== undefined && chanceOver(model, futures, shoot) >= SHOOT_CONFIDENCE) return shoot;
  let best: MoonBid | null = null;
  for (const b of choices) {
    if (b.shoot || (best !== null && b.tricks <= best.tricks)) continue;
    if (chanceOver(model, futures, b) >= CONFIDENCE) best = b;
  }
  return best;
}
