// How a Texas Moon bot plays its tiles. Nobody has a partner, but while the bid can still be made or beaten the two
// players against the bidder want the same thing (a set gives each of them the bid), so the bot reads the table as
// the bidder against the other two; once the bid is made or beaten, everyone plays for their own tricks. Every trick is
// worth one point and there is no count: a bot leaves a trick to its side when the side surely has it, takes what it
// surely can with its cheapest winner, and otherwise throws the tile it needs least. The reading of the table (who
// may hold what) is the one every game shares, knowledge.ts and reading.ts, given Moon's set and seats.

import type { Seat, SeatRing } from "../../seats.ts";
import type { Tile } from "../../tiles.ts";
import { MOON_SET } from "../../tiles.ts";
import { isTrump } from "../../core/contract.ts";
import type { MoonAction } from "../../moon/state.ts";
import { MOON_HAND_SIZE, MOON_SEAT_RING } from "../../moon/state.ts";
import type { MoonView } from "../../moon/view.ts";
import type { Knowledge } from "../knowledge.ts";
import { knowFrom, onMyTeam, seatsAfterMe, winningSoFar } from "../knowledge.ts";
import { callsForDouble, opponentsMayHoldTrump, sureWinners } from "../play.ts";
import { couldBeTaken, keepValue, lowest, wouldLead } from "../reading.ts";

/** Whether the hand's bid is still open: the bidder hasn't yet taken the tricks bid, nor lost the chance to. */
export function bidIsOpen(view: MoonView): boolean {
  const { high } = view;
  if (high === null || high.bid === null) return false;
  const taken = view.tricks.filter((t) => t.winner === high.seat).length;
  const lost = view.tricks.length - taken;
  return taken < high.bid.tricks && MOON_HAND_SIZE - lost >= high.bid.tricks;
}

/** Who plays together now: the bidder against the other two while the bid is open, else each for themselves. */
function playingSides(view: MoonView): SeatRing {
  const bidder = view.high?.seat ?? null;
  if (bidder === null || !bidIsOpen(view)) return MOON_SEAT_RING;
  return { seats: MOON_SEAT_RING.seats, sideOf: (seat: Seat) => (seat === bidder ? 0 : 1) };
}

/** What a Moon seat knows while a hand is played; the widow spot's tile, face up by then, is out of play. */
export function knowMoon(view: MoonView): Knowledge {
  const shown = view.widowShown && view.widow !== null ? [view.widow] : [];
  return knowFrom(view, { seatRing: playingSides(view), tiles: MOON_SET }, { sittingOut: [], shown });
}

function cheapest(k: Knowledge, tiles: readonly Tile[]): Tile {
  return lowest(tiles, (t) => keepValue(k, t));
}

const pipsOf = (t: Tile): number => Number(t[0]) + Number(t[1]);
const isDouble = (t: Tile): boolean => t[0] === t[1];

/**
 * The bidder's lead at no trump while its bid is open (John, 2026-12-11): every double is the top of its suit, so lead
 * the doubles first, lowest first, which also draws out the tiles that could beat the offs; once two or more offs
 * remain, cash an off that nothing left can beat before the next double; with nothing sure, lead the lowest off and
 * keep the better ones to get back in. On the bot's own no trump choices in John's Moon check-up (10,259 of them, 30
 * new deals each) this made the bid 78% of the time to the old lead's 69%.
 */
function noTrumpLead(k: Knowledge, legal: readonly Tile[]): Tile {
  const doubles = legal.filter(isDouble).sort((a, b) => pipsOf(a) - pipsOf(b));
  const offs = legal.filter((t) => !isDouble(t));
  const [sure] = sureWinners(k, offs);
  const [low] = doubles;
  if (low !== undefined && (sure === undefined || offs.length < 2)) return low;
  return sure ?? low ?? lowest(offs, pipsOf);
}

/**
 * The bidder draws trump first while anyone else may hold one: from the top while its best trump can't be beaten, or
 * low to flush out the higher ones. Then everyone cashes a sure winner, or leads the plain tile it needs least. At no
 * trump the bidder leads as John does while its bid is open (`noTrumpLead`).
 */
function lead(k: Knowledge, legal: readonly Tile[], open: boolean): Tile {
  if (open && k.me === k.bidder && k.contract.kind === "noTrump") return noTrumpLead(k, legal);
  const sure = sureWinners(k, legal);
  const trumps = legal.filter((t) => isTrump(t, k.contract));
  if (k.me === k.bidder && trumps.length > 0 && opponentsMayHoldTrump(k)) {
    const boss = trumps.filter((t) => sure.includes(t));
    return boss.length > 0 ? lowest(boss, (t) => -keepValue(k, t)) : cheapest(k, trumps);
  }
  if (sure.length > 0) return cheapest(k, sure);
  const plain = legal.filter((t) => !isTrump(t, k.contract));
  return cheapest(k, plain.length > 0 ? plain : legal);
}

/**
 * Following: leave the trick to the side when the side surely has it; take it with the cheapest sure winner; with no
 * help still to come against a rival's tile, try the strongest tile that wins for now; else throw the least needed.
 */
function follow(k: Knowledge, legal: readonly Tile[]): Tile {
  const winning = winningSoFar(k);
  const sideHasIt = winning !== null && onMyTeam(k, winning.seat);
  if (sideHasIt && !couldBeTaken(k, k.trick)) return cheapest(k, legal);
  const sure = sureWinners(k, legal);
  if (sure.length > 0) return cheapest(k, sure);
  const helpToCome = seatsAfterMe(k).some((s) => onMyTeam(k, s));
  const winners = legal.filter((t) => wouldLead(k, t));
  if (!sideHasIt && !helpToCome && winners.length > 0) return lowest(winners, (t) => -keepValue(k, t));
  return cheapest(k, legal);
}

/** The bot's move in the play: a certain lay-down, the call for the trump double, or a tile. */
export function moonPlayMove(view: MoonView): MoonAction | null {
  const down = view.legal.find((a) => a.type === "layDown");
  if (down !== undefined) return down;
  if (view.legal.some((a) => a.type === "callDouble"))
    return { type: "callDouble", call: callsForDouble(view.hand, view.contract) };
  const legal = view.legal.flatMap((a): Tile[] => (a.type === "play" ? [a.tile] : []));
  if (legal.length === 0) return null;
  const k = knowMoon(view);
  return { type: "play", tile: k.trick.length === 0 ? lead(k, legal, bidIsOpen(view)) : follow(k, legal) };
}
