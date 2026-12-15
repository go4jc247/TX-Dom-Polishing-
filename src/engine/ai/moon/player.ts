// Texas Moon's bot: one answer for each phase that asks a seat for a move. It bids by judging its hand over every
// tile the widow could be (bidding.ts); as bid winner it keeps the hand that bids best, with or without the widow,
// and names the trump most likely to make the bid (judge.ts); then it plays (play.ts). Everything comes from the
// seat's view, so like every bot it knows only what a person in its seat would.

import { skills } from "../character.ts";
import type { Tile } from "../../tiles.ts";
import { moonContractChoices } from "../../moon/bidding.ts";
import type { MoonAction, MoonBid } from "../../moon/state.ts";
import { GAME_POINTS, MOON_HAND_SIZE, MOON_SEAT_RING } from "../../moon/state.ts";
import { atSeat } from "../../seats.ts";
import type { MoonView } from "../../moon/view.ts";
import { chooseMoonBid } from "./bidding.ts";
import type { MoonHand } from "./judge.ts";
import { chanceOf, handsWithWidow, prospects } from "./judge.ts";
import type { Plan } from "./odds.ts";
import { bestPlan, SHORTLIST } from "./odds.ts";
import { bidIsOpen, knowMoon, moonPlayMove } from "./play.ts";
import { moonPlanLead } from "./plan-lead.ts";
import { MOON_BIDDING } from "./weights.ts";
import { contractWord, note, tileWord } from "../why.ts";

/**
 * Last to bid, with a plain bid that would win the game, the bot bids the lowest such instead of shooting (John,
 * 2026-12-11): nobody is left to shoot over it, it needs no more tricks than the shoot, and failing it costs far less.
 * A plain bid wins when its points reach 21 above everyone else, even if they took every other trick.
 */
export function safeWin(view: MoonView, bid: MoonBid, choices: readonly MoonBid[]): MoonBid {
  if (!bid.shoot || view.bids.length !== MOON_SEAT_RING.seats - 1) return bid;
  const mine = atSeat(view.scores, view.seat);
  const others = view.scores.filter((_, seat) => seat !== view.seat);
  const wins = (b: MoonBid): boolean =>
    !b.shoot && mine + b.tricks >= GAME_POINTS && others.every((o) => mine + b.tricks > o + MOON_HAND_SIZE - b.tricks);
  const safe = choices.find(wins);
  if (safe !== undefined && !safe.shoot) note(`Bid ${safe.tricks} instead of shooting: last to bid, it wins the game`);
  return safe ?? bid;
}

function bidMove(view: MoonView): MoonAction | null {
  const choices = view.legal.flatMap((a): MoonBid[] => (a.type === "bid" ? [a.bid] : []));
  const bid = chooseMoonBid(MOON_BIDDING, view.hand, moonContractChoices(view.options), choices);
  if (bid !== null) return { type: "bid", bid: safeWin(view, bid, choices) };
  return view.legal.find((a) => a.type === "pass") ?? null;
}

/** The plans worth playing out, best by the formula first: its top few, and its best no trump and best suit if not. */
export function shortlist(view: MoonView, hands: readonly MoonHand[], gives: readonly (Tile | null)[]): Plan[] {
  const bid = view.high?.bid ?? null;
  if (bid === null) return [];
  const contracts = view.legal.some((a) => a.type === "contract")
    ? view.legal.flatMap((a) => (a.type === "contract" ? [a.contract] : []))
    : moonContractChoices(view.options);
  const rated = hands.flatMap((hand, i) =>
    prospects(MOON_BIDDING, hand, contracts).map((p) => ({
      plan: { give: gives[i] ?? null, contract: p.contract },
      chance: chanceOf(MOON_BIDDING, p, bid),
      expected: p.expected,
    })),
  );
  rated.sort((a, b) => b.chance - a.chance || b.expected - a.expected);
  const top = rated.slice(0, SHORTLIST);
  for (const noTrump of [true, false]) {
    const best = rated.find((r) => (r.plan.contract.kind === "noTrump") === noTrump);
    if (best !== undefined && !top.includes(best)) top.push(best);
  }
  return top.map((r) => r.plan);
}

/**
 * Which tile, if any, the bid winner trades for the widow, with the trump it means to name: the shortlisted plan
 * that makes the bid most often when played out (odds.ts).
 */
export function widowTrade(view: MoonView): Tile | null {
  if (view.widow === null || view.high?.bid == null) return null;
  const hands: MoonHand[] = handsWithWidow(view.hand, view.widow);
  const gives = hands.map((hand, i) => (i === 0 ? null : hand.shown));
  return bestPlan(view, shortlist(view, hands, gives))?.give ?? null;
}

function widowMove(view: MoonView): MoonAction | null {
  if (!view.legal.some((a) => a.type === "keep")) return null;
  const given = widowTrade(view);
  note(
    given === null
      ? "Kept its hand: no trade with the widow makes the bid more often"
      : `Traded ${tileWord(given)} for the widow: makes the bid most often`,
  );
  return given === null ? { type: "keep" } : { type: "swap", tile: given };
}

/** The trump that makes the bid most often with the hand kept, played out (odds.ts); the widow spot's tile now out. */
function contractMove(view: MoonView): MoonAction | null {
  if (view.widow === null || view.high?.bid == null || !view.legal.some((a) => a.type === "contract")) return null;
  const plan = bestPlan(view, shortlist(view, [{ tiles: view.hand, shown: view.widow }], [null]));
  if (plan !== undefined) note(`Named ${contractWord(plan.contract)}: makes the bid most often when played out`);
  return plan === undefined ? null : { type: "contract", contract: plan.contract };
}

/** The bidder's lead by John's run-out or damage control while its bid is open, when playing it out does better (R-088). */
function planMove(view: MoonView): MoonAction | null {
  if (skills().trump < 8) return null;
  if (!bidIsOpen(view) || view.trick.length !== 0 || view.turn !== view.seat) return null;
  const tile = moonPlanLead(view, knowMoon(view), moonPlayMove);
  return tile === null ? null : { type: "play", tile };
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
      return planMove(view) ?? moonPlayMove(view);
    case "handOver":
    case "gameOver":
      return null;
  }
}
