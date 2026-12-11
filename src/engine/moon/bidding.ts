// Texas Moon's auction and what its winner may name (docs/RULES-MOON.md sections 2 and 4). One bid or pass per seat,
// the dealer's left first and the dealer last. A bid is tricks, 4 to 7, and must beat the high bid; Shoot the Moon
// beats any plain bid, and once someone has shot nobody may bid over it, not even another shoot (John, 2026-12-11).
// The shoot is part of the bid, so it belongs to the winning bid only.

import type { Contract } from "../core/contract.ts";
import { trumpContracts } from "../core/contract.ts";
import { DOUBLE_SIX_PIPS } from "../tiles.ts";
import type { Options } from "../t42/options.ts";
import { followMeChoices } from "../t42/options.ts";
import type { MoonBid } from "./state.ts";
import { MIN_TRICKS, MOON_HAND_SIZE } from "./state.ts";

export const SHOOT: MoonBid = { tricks: MOON_HAND_SIZE, shoot: true };

/** Every bid legal over `high`, lowest first, the shoot last: a plain bid must be higher, a shoot beats any plain bid,
 * and nothing may be bid over a shoot. */
export function moonBidChoices(high: MoonBid | null): MoonBid[] {
  if (high?.shoot === true) return [];
  const lowest = high === null ? MIN_TRICKS : high.tricks + 1;
  const plain: MoonBid[] = [];
  for (let tricks = lowest; tricks <= MOON_HAND_SIZE; tricks++) plain.push({ tricks, shoot: false });
  return [...plain, SHOOT];
}

/**
 * The contracts the bid winner may name: a pip 0 to 6 (with the blanks gone, blank trump is the double blank alone),
 * doubles with the table's Doubles Follow Me, or no trump. Texas Moon has no Nello.
 */
export function moonContractChoices(options: Options): Contract[] {
  return trumpContracts(DOUBLE_SIX_PIPS, followMeChoices(options));
}
