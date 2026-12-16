// A character's own touches on the full bot's move (R-098): how it judges and dares a bid, the special bids it knows,
// and the slips of a less steady, more forgetful or less team-minded player. The Professor's skills (character.ts's
// FULL) change nothing, so the full bot's move comes back as it was.

import type { Action as AnyAction, SeatView as AnyView } from "../games.ts";
import type { Tile } from "../tiles.ts";
import type { Bid } from "../t42/bidding.ts";
import type { Action } from "../t42/state.ts";
import type { SeatView } from "../t42/view.ts";
import type { MoonBid } from "../moon/state.ts";
import type { MoonView } from "../moon/view.ts";
import { trickWinner } from "../core/contract.ts";
import { moonContractChoices } from "../moon/bidding.ts";
import { teamOf } from "../seats.ts";
import { TN51 } from "../tn51/ruleset.ts";
import { chanceOf, choicesOf, outlookOf, partnerSaid } from "./auction.ts";
import { chanceOfBid } from "./bidding.ts";
import { maskOf } from "./hand-features.ts";
import { know } from "./knowledge.ts";
import { trumpPlay } from "./play.ts";
import type { Skills } from "./character.ts";
import { draw, skills } from "./character.ts";
import { chanceOfMoonBid } from "./moon/bidding.ts";
import { MOON_BIDDING } from "./moon/weights.ts";
import { T42_CHANCES } from "./t42/chance-model.ts";
import { TN51_BIDDING } from "./tn51/weights.ts";

/** A key for the position, so each of the character's chances is drawn once per position. */
const keyOf = (view: AnyView): string =>
  JSON.stringify([view.seat, view.handNo, view.hand, view.tricks.length, view.trick, view.phase]);

/** How much a hand looks worth at face value: its longest suit and its doubles. */
export function faceValue(hand: readonly Tile[]): number {
  let longest = 0;
  for (let pip = 0; pip <= 7; pip++) longest = Math.max(longest, hand.filter((t) => t.includes(String(pip))).length);
  return longest + hand.filter((t) => t[0] === t[1]).length;
}

/** Bid points by face value, Tennessee 51 then Texas 42: [face value, points] pairs, lowest first. */
const FACE_POINTS = {
  tn51: [
    [4, 34],
    [5, 36],
    [6, 38],
    [7, 40],
    [8, 42],
  ],
  t42: [
    [5, 30],
    [6, 32],
    [7, 34],
    [8, 36],
    [9, 38],
  ],
} as const;

function facePoints(view: SeatView): number | null {
  const fv = faceValue(view.hand);
  if (skills().bid === 0 && fv < LEARNER_FACE[view.game]) return null;
  let points: number | null = null;
  for (const [at, p] of FACE_POINTS[view.game]) if (fv >= at) points = p;
  return points;
}

/**
 * A partnership bid of `points` (or the next plain bid up) from the bids on offer. When the bidding is already past
 * `points`, the next bid up now and then by its Nerve, else a pass (John, 2026-12-15: a weak bot wanting 30 always bid 35 over a
 * 34): a player bids up to its own number, now and then a step over.
 */
function pickFrom(view: SeatView, points: number | null): Action {
  const pass: Action = { type: "pass" };
  const plain = view.legal.flatMap((a): Bid[] =>
    a.type === "bid" && !a.bid.nello && a.bid.marks === 1 ? [a.bid] : [],
  );
  const lowest = Math.min(...plain.map((b) => b.points));
  const at = plain.filter((b) => points !== null && b.points >= points).sort((a, b) => a.points - b.points)[0];
  const passed = view.legal.find((a) => a.type === "pass") ?? pass;
  if (at === undefined || points === null) return passed;
  if (points >= lowest) return { type: "bid", bid: at };
  return overbids(view) ? { type: "bid", bid: at } : passed;
}

/**
 * Whether a bot the bidding has passed goes over its number anyway, by its Nerve, the risk-taker scale: one time in
 * six at Nerve 5, like a die (John, 2026-12-15: "one out of six times it would go higher, and the rest of the time it
 * would pass"), one in thirty at Nerve 1, one in three at Nerve 10.
 */
const overbids = (view: AnyView): boolean => draw(`overbid${keyOf(view)}`) < skills().nerve / 30;

/**
 * How good a chance, by the full bot's own reckoning, a bid on a hand's look needs (John, 2026-12-16: "I don't want
 * any of them to be overbidders all the time, especially not in training or beginners"; the Newcomers were bidding
 * nearly every hand and going set on more than half): an even chance, so a beginner bids only a hand that looks good
 * and is, less often than the full bot does. A weaker one is passed, but for a risky bid now and then by Nerve.
 */
const FAIR = 0.5;

/** `points` from a hand's look, if the bid has an even chance (FAIR), or now and then anyway by Nerve; else none. */
function fairFace(view: SeatView, points: number | null): number | null {
  if (points === null) return null;
  const at = Math.max(points, lowestBid(view) ?? points);
  return chanceAt(view, at) >= FAIR || overbidsOnLook(view) ? points : null;
}

/** A risky bid on a hand's look, by Nerve: the die of `overbids`, drawn apart from it. */
const overbidsOnLook = (view: AnyView): boolean => draw(`look${keyOf(view)}`) < skills().nerve / 30;

/**
 * Whether a bold player (Nerve 8 and up) opens at the lowest bid on a near hand the full bot passes: now and then,
 * not always (more often the bolder), and only when the full bot's numbers give that bid a fair chance.
 */
const opensNear = (view: AnyView, s: Skills, fair: () => boolean): boolean =>
  s.nerve >= 8 && draw(`near${keyOf(view)}`) < (s.nerve - 5) / 10 && fair();

/** A Learner's (Bid 0) face value to bid at: only about one hand in ten looks this strong (R-100). */
const LEARNER_FACE = { t42: 7, tn51: 6, moon: 7 } as const;

const lowestBid = (view: SeatView): number | null =>
  view.legal.find((a): a is Extract<Action, { type: "bid" }> => a.type === "bid")?.bid.points ?? null;

/** The points of a plain partnership bid (one mark, not Nello); null for anything else. */
const plainPoints = (a: Action): number | null =>
  a.type === "bid" && a.bid.marks === 1 && !a.bid.nello ? a.bid.points : null;

/** Whether a middling bidder misjudges this hand by a step (never at 8 and over). */
const misjudges = (view: AnyView, s: Skills): boolean =>
  s.bid <= 7 && draw(`misjudge${keyOf(view)}`) < (8 - s.bid) * 0.1;

/** The special bids it doesn't know (Special 3 or less): Nello becomes a pass, a mark bid all the points. */
function plainOnly(view: SeatView, action: Action, s: Skills): Action {
  if (action.type !== "bid" || s.special > 3 || (!action.bid.nello && action.bid.marks === 1)) return action;
  return action.bid.nello ? pickFrom(view, null) : pickFrom(view, 42);
}

/** Its judgment: at face value when low, now and then a step off in the middle. */
function judged(view: SeatView, action: Action, s: Skills): Action {
  const chosen = plainOnly(view, action, s);
  if (s.bid <= 3) return pickFrom(view, fairFace(view, facePoints(view)));
  if (chosen.type !== "bid" || !misjudges(view, s)) return chosen;
  if (draw(`dir${keyOf(view)}`) < 0.5) return pickFrom(view, chosen.bid.points + 2);
  const lower = chosen.bid.points - 2;
  return lower < (lowestBid(view) ?? 0) ? pickFrom(view, null) : pickFrom(view, lower);
}

/**
 * A bold player's stretch past its bid (R-107, John, 2026-12-15: "A logical raise is fine and an illogical raise is
 * not. Just limit how bold bold can be"): a step up (2 points, a trick in Texas Moon), never more than a step past the
 * full bot's own bid, and only when the full bot's own numbers give the higher bid a fair chance: at least an even
 * chance in Texas 42 (where a mark made is worth a mark set), and within 0.1 of the confidence the full bot bids on in
 * Tennessee 51 (0.7) and Texas Moon (0.6).
 */
const STRETCH = { t42: 0.5, tn51: 0.6, moon: 0.5 } as const;

/**
 * Whether a character takes a logical stretch here, by chance, never always: more often the higher its Nerve over 5
 * (one time in five at Nerve 7, one in two at 10), and far less the weaker its bidding (by its Bid squared), so the
 * Newcomers almost never do and The Professor (Nerve 5) never does.
 */
const stretches = (view: AnyView, s: Skills): boolean =>
  s.nerve > 5 && draw(`stretch${keyOf(view)}`) < ((s.nerve - 5) / 10) * (s.bid / 10) ** 2;

/** The full bot's own chance of making a plain partnership bid of `points` with this hand. */
function chanceAt(view: SeatView, points: number): number {
  const bid = { points, marks: 1, nello: false };
  if (view.game === "tn51") return chanceOfBid({ rules: TN51, model: TN51_BIDDING }, view.hand, bid, []);
  return chanceOf(outlookOf(T42_CHANCES, maskOf(view.hand), choicesOf(view), partnerSaid(view), true), bid);
}

/** `chosen` (a bid of `points`), or now and then a logical step over it, at most a step past the full bot's `full`. */
function stretched(view: SeatView, chosen: Action, points: number, full: number | null, s: Skills): Action {
  if (!stretches(view, s)) return chosen;
  const raised = plainPoints(pickFrom(view, points + 2));
  if (raised === null || raised > (full ?? points) + 2) return chosen;
  return chanceAt(view, raised) >= STRETCH[view.game]
    ? { type: "bid", bid: { points: raised, marks: 1, nello: false } }
    : chosen;
}

/**
 * Its nerve: timid players bid lower or pass; bold ones now and then stretch a step (R-107), or now and then open on
 * a near hand with a fair chance.
 */
function dared(view: SeatView, chosen: Action, full: Action, s: Skills): Action {
  const shift = Math.trunc((s.nerve - 5) / 2);
  const points = plainPoints(chosen);
  if (points !== null && shift < 0) {
    const target = points + shift * 2;
    return target < (lowestBid(view) ?? 0) ? pickFrom(view, null) : pickFrom(view, target);
  }
  if (points !== null) return stretched(view, chosen, points, plainPoints(full), s);
  return chosen.type === "pass" ? openedNear(view, chosen, s) : chosen;
}

/** A pass, or now and then (opensNear) the lowest bid on a near hand. */
function openedNear(view: SeatView, pass: Action, s: Skills): Action {
  const near = faceValue(view.hand) >= (view.game === "tn51" ? 4 : 5);
  const lowest = lowestBid(view);
  if (!near || lowest === null) return pass;
  return opensNear(view, s, () => chanceAt(view, lowest) >= FAIR) ? pickFrom(view, lowest) : pass;
}

const listed = <A>(legal: readonly A[], action: A): boolean =>
  legal.some((a) => JSON.stringify(a) === JSON.stringify(action));

function partnerBid(view: SeatView, action: Action): Action {
  const s = skills();
  const chosen = dared(view, judged(view, action, s), action, s);
  return listed(view.legal, chosen) ? chosen : action;
}

/**
 * A Texas Moon bid of `tricks`, never a shoot. When the bidding is already past it, the next bid up now and then by
 * its Nerve, else a pass (John, 2026-12-15: weak bots wanting 4 always bid 6 over a 5, so even the Newcomers bid 6 and 7).
 */
function moonPick(view: MoonView, tricks: number | null): AnyAction {
  const pass = view.legal.find((a) => a.type === "pass") ?? { type: "pass" as const };
  if (tricks === null) return pass;
  const bids = view.legal.flatMap((a): MoonBid[] => (a.type === "bid" && !a.bid.shoot ? [a.bid] : []));
  if (tricks < Math.min(...bids.map((b) => b.tricks)) && !overbids(view)) return pass;
  const at = bids.filter((b) => b.tricks >= tricks).sort((a, b) => a.tricks - b.tricks)[0];
  return at === undefined ? pass : { type: "bid", bid: at };
}

/** The tricks of a Texas Moon bid that isn't a shoot; null for anything else. */
const moonTricks = (a: AnyAction): number | null =>
  a.type === "bid" && "tricks" in a.bid && !a.bid.shoot ? a.bid.tricks : null;

/** The tricks a Texas Moon hand is worth by its look (face value less 2); a Learner bids only a strong one. */
function moonFace(view: MoonView, s: Skills): number | null {
  const face = faceValue(view.hand);
  const least = s.bid === 0 ? LEARNER_FACE.moon : 6;
  return face >= least ? Math.min(7, face - 2) : null;
}

/** The full bot's own chance of making a Texas Moon bid of `tricks`. */
const moonChance = (view: MoonView, tricks: number): number =>
  chanceOfMoonBid(MOON_BIDDING, view.hand, moonContractChoices(view.options), { tricks, shoot: false });

/** `tricks` from a hand's look, if the bid has an even chance (FAIR), or now and then anyway by Nerve; else none. */
function moonFair(view: MoonView, tricks: number | null): number | null {
  if (tricks === null) return null;
  const lowest = Math.min(...view.legal.flatMap((a) => (moonTricks(a) === null ? [] : [moonTricks(a) ?? 0])));
  return moonChance(view, Math.max(tricks, lowest)) >= FAIR || overbidsOnLook(view) ? tricks : null;
}

function moonJudged(view: MoonView, action: AnyAction, s: Skills): AnyAction {
  const shoots = action.type === "bid" && "shoot" in action.bid && action.bid.shoot;
  const chosen = shoots && s.special <= 3 ? moonPick(view, 7) : action;
  if (s.bid <= 3) return moonPick(view, moonFair(view, moonFace(view, s)));
  const tricks = moonTricks(chosen);
  if (tricks === null || !misjudges(view, s)) return chosen;
  return moonPick(view, tricks + (draw(`dir${keyOf(view)}`) < 0.5 ? 1 : -1));
}

/** A Texas Moon stretch (R-107): now and then a trick over `tricks`, at most one past the full bot's `full`, if logical. */
function moonStretched(view: MoonView, chosen: AnyAction, tricks: number, full: number | null, s: Skills): AnyAction {
  if (!stretches(view, s)) return chosen;
  const raised = moonPick(view, tricks + 1);
  const at = moonTricks(raised);
  if (at === null || at > (full ?? tricks) + 1) return chosen;
  return moonChance(view, at) >= STRETCH.moon ? raised : chosen;
}

/** Its nerve in Texas Moon: timid players a trick lower for every three of Nerve under 5; bold ones stretch now and then. */
function moonDared(view: MoonView, chosen: AnyAction, full: AnyAction, s: Skills): AnyAction {
  const shift = Math.trunc((s.nerve - 5) / 3);
  const tricks = moonTricks(chosen);
  if (tricks !== null && shift < 0) return moonPick(view, tricks + shift);
  if (tricks !== null) return moonStretched(view, chosen, tricks, moonTricks(full), s);
  if (chosen.type !== "pass" || faceValue(view.hand) - 2 < 3) return chosen;
  const lowest = view.legal.flatMap((a) => (moonTricks(a) === null ? [] : [moonTricks(a)]))[0];
  if (lowest === undefined || lowest === null) return chosen;
  return opensNear(view, s, () => moonChance(view, lowest) >= FAIR) ? moonPick(view, lowest) : chosen;
}

function moonBid(view: MoonView, action: AnyAction): AnyAction {
  const s = skills();
  const dared = moonDared(view, moonJudged(view, action, s), action, s);
  return listed(view.legal, dared) ? dared : action;
}

/** In a partnership game, a tile that takes the trick from a team-mate who is winning it, if any. */
function overtake(view: AnyView, tiles: readonly Tile[]): Tile | null {
  if (view.game === "moon" || view.trick.length === 0 || view.contract?.kind !== "pip") return null;
  const contract = view.contract;
  const winning = trickWinner(view.trick, contract).seat;
  if (winning === view.seat || teamOf(winning) !== teamOf(view.seat)) return null;
  return (
    tiles.find((t) => trickWinner([...view.trick, { seat: view.seat, tile: t }], contract).seat === view.seat) ?? null
  );
}

/** The tile a slip plays instead: the plain play's choice if it differs, else another legal tile. */
function slipTile(view: AnyView, tiles: readonly Tile[], meant: Tile): Tile {
  const plain = view.game === "moon" || view.contract === null ? null : trumpPlay.choose(know(view), tiles);
  if (plain !== null && plain !== meant) return plain;
  const rest = tiles.filter((t) => t !== meant);
  return rest[Math.floor(draw(`pick${keyOf(view)}`) * rest.length)] ?? meant;
}

function slip(view: AnyView, action: AnyAction): AnyAction {
  if (action.type !== "play") return action;
  const s = skills();
  const tiles = view.legal.flatMap((a): Tile[] => (a.type === "play" ? [a.tile] : []));
  if (tiles.length < 2) return action;
  const key = keyOf(view);
  const over = s.team <= 4 ? overtake(view, tiles) : null;
  if (over !== null && over !== action.tile && draw(`over${key}`) < (5 - s.team) * 0.15)
    return { type: "play", tile: over };
  const done = view.tricks.length / Math.max(1, view.tricks.length + view.hand.length);
  const chance = (10 - s.steady) * 0.025 + (10 - s.memory) * 0.035 * done;
  return draw(`slip${key}`) < chance ? { type: "play", tile: slipTile(view, tiles, action.tile) } : action;
}

/** The full bot's `action` for `view`, as the character moving now (character.ts's `skills`) would make it. */
export function asCharacterWould(view: AnyView, action: AnyAction | null): AnyAction | null {
  if (action === null) return null;
  if (action.type === "bid" || action.type === "pass")
    return view.game === "moon" ? moonBid(view, action) : partnerBid(view, action as Action);
  return slip(view, action);
}
