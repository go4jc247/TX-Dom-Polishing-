// How a Texas Moon bot plays its tiles. Nobody has a partner, but while the bid can still be made or beaten the two
// players against the bidder want the same thing (a set gives each of them the bid), so the bot reads the table as
// the bidder against the other two; once the bid is made or beaten, everyone plays for their own tricks. Every trick is
// worth one point and there is no count: a bot leaves a trick to its side when the side surely has it, takes what it
// surely can with its cheapest winner, and otherwise throws the tile it needs least. The reading of the table (who
// may hold what) is the one every game shares, knowledge.ts and reading.ts, given Moon's set and seats.

import type { Seat, SeatRing } from "../../seats.ts";
import type { Tile } from "../../tiles.ts";
import { MOON_SET } from "../../tiles.ts";
import { follows, isTrump, ledSuit, rankIn } from "../../core/contract.ts";
import type { MoonAction } from "../../moon/state.ts";
import { MOON_HAND_SIZE, MOON_SEAT_RING } from "../../moon/state.ts";
import type { MoonView } from "../../moon/view.ts";
import type { Knowledge } from "../knowledge.ts";
import { knowFrom, onMyTeam, possibleTiles, seatsAfterMe, winningSoFar } from "../knowledge.ts";
import { callsForDouble, opponentsMayHoldTrump, sureWinners } from "../play.ts";
import { couldBeTaken, keepValue, lowest, wouldLead } from "../reading.ts";
import { note, tileWord } from "../why.ts";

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

/** How many tiles of `t`'s suit have been played: the more gone, the likelier its off walks. */
function playedInSuit(k: Knowledge, t: Tile): number {
  const suit = ledSuit(t, k.contract);
  return [...k.played].filter((p) => follows(p, suit, k.contract)).length;
}

/**
 * The bidder's lead at no trump while its bid is open (John, 2026-12-11). Every double is the top of its suit and wins.
 * Lead first the doubles that cover none of the offs (an off of the double's suit), lowest first: they run the others
 * short, so a guard over an off is more likely to fall. An off that nothing left can beat is led at once. Then the
 * doubles that cover an off, the one whose suit has the most played first, as a walker after each double draws the
 * suit further; with nothing sure, the lowest off, keeping the better ones to get back in.
 */
function noTrumpLead(k: Knowledge, legal: readonly Tile[]): Tile {
  const offs = legal.filter((t) => !isDouble(t));
  const covers = (d: Tile): boolean => offs.some((o) => ledSuit(o, k.contract) === ledSuit(d, k.contract));
  const doubles = legal.filter(isDouble).sort((a, b) => pipsOf(a) - pipsOf(b));
  const [quiet] = doubles.filter((d) => !covers(d));
  if (quiet !== undefined) return quiet;
  const [sure] = sureWinners(k, offs);
  if (sure !== undefined) return sure;
  const [covering] = [...doubles].sort((a, b) => playedInSuit(k, b) - playedInSuit(k, a));
  return covering ?? lowest(offs, pipsOf);
}

/**
 * A tile's worth to a player against the bidder while the bid is open: how many tiles the bidder may still hold that
 * it would beat when the bidder leads them, then its usual worth. A 6-5 kept against a bidder who may hold the 6-3
 * outweighs a 5-5 that no five of the bidder's is left to meet (John, 2026-12-11: the bots threw the 6-5 and lost
 * the set).
 */
function guardValue(k: Knowledge, t: Tile): number {
  const beats = possibleTiles(k, k.bidder).filter((u) => {
    const suit = ledSuit(u, k.contract);
    return follows(t, suit, k.contract) && rankIn(t, suit, k.contract) > rankIn(u, suit, k.contract);
  });
  return 100 * beats.length + keepValue(k, t);
}

/** The tile to give up: against an open bid, the one guarding least; else the one needed least. */
function spare(k: Knowledge, legal: readonly Tile[], open: boolean): Tile {
  return open && k.me !== k.bidder ? lowest(legal, (t) => guardValue(k, t)) : cheapest(k, legal);
}

/**
 * The bidder's lead with trumps out of the others' hands while its bid is open (John, 2026-12-11), as at no trump:
 * an off that nothing left can beat at once; then its other sure winners, spare trumps first, then the doubles that
 * cover no off, lowest first, running the others short; the doubles that cover an off last, the one whose suit has the
 * most played first, so that its guard is likelier to fall. With twos trump, the 1-1 and 6-6 and the 6-4 its only
 * off, this made a shoot 99% of the time where cashing the 6-6 straight after the trumps made 34%. Null with no sure
 * winner.
 */
function savingLead(k: Knowledge, legal: readonly Tile[]): Tile | null {
  const offs = legal.filter((t) => !isDouble(t) && !isTrump(t, k.contract));
  const [walker] = sureWinners(k, offs);
  if (walker !== undefined) return walker;
  const sure = sureWinners(k, legal);
  const covers = (d: Tile): boolean => offs.some((o) => ledSuit(o, k.contract) === ledSuit(d, k.contract));
  const [spareTrump] = sure.filter((t) => isTrump(t, k.contract));
  if (spareTrump !== undefined) return spareTrump;
  const [quiet] = sure.filter((t) => !covers(t)).sort((a, b) => pipsOf(a) - pipsOf(b));
  if (quiet !== undefined) return quiet;
  const [covering] = [...sure].sort((a, b) => playedInSuit(k, b) - playedInSuit(k, a));
  return covering ?? null;
}

/** The bidder's trump lead while anyone else may hold one: its top trump if sure, else a low one; else null. */
function drawTrump(k: Knowledge, legal: readonly Tile[], sure: readonly Tile[]): Tile | null {
  const trumps = legal.filter((t) => isTrump(t, k.contract));
  if (k.me !== k.bidder || trumps.length === 0 || !opponentsMayHoldTrump(k)) return null;
  const boss = trumps.filter((t) => sure.includes(t));
  return boss.length > 0 ? lowest(boss, (t) => -keepValue(k, t)) : cheapest(k, trumps);
}

/**
 * The bidder draws trump first while anyone else may hold one: from the top while its best trump can't be beaten, or
 * low to flush out the higher ones. Then everyone cashes a sure winner, or leads the plain tile it needs least. While
 * its bid is open the bidder leads as John does: at no trump `noTrumpLead`, else `savingLead` once trumps are drawn.
 */
function lead(k: Knowledge, legal: readonly Tile[], open: boolean): Tile {
  const bidding = open && k.me === k.bidder;
  if (bidding && k.contract.kind === "noTrump")
    return said(noTrumpLead(k, legal), "bidder's no-trump lead (John's order)");
  const sure = sureWinners(k, legal);
  const drawing = drawTrump(k, legal, sure);
  if (drawing !== null) return said(drawing, "bidder draws trump while others may hold one");
  const saved = bidding ? savingLead(k, legal) : null;
  if (saved !== null) return said(saved, "bidder cashes winners in John's order, guards last");
  if (sure.length > 0) return said(cheapest(k, sure), "cashes its cheapest sure winner");
  const plain = legal.filter((t) => !isTrump(t, k.contract));
  return said(cheapest(k, plain.length > 0 ? plain : legal), "no sure winner: leads the tile it needs least");
}

/** Notes why `t` was played (why.ts) and answers it. */
function said(t: Tile, why: string): Tile {
  note(`${tileWord(t)}: ${why}`);
  return t;
}

/**
 * Following: leave the trick to the side when the side surely has it; take it with the cheapest sure winner; with no
 * help still to come against a rival's tile, try the strongest tile that wins for now; else throw the least needed,
 * which against an open bid is the one that guards least against the bidder's tiles (`spare`).
 */
function follow(k: Knowledge, legal: readonly Tile[], open: boolean): Tile {
  const winning = winningSoFar(k);
  const sideHasIt = winning !== null && onMyTeam(k, winning.seat);
  if (sideHasIt && !couldBeTaken(k, k.trick))
    return said(spare(k, legal, open), "its side has the trick: gives up a spare");
  const sure = sureWinners(k, legal);
  if (sure.length > 0) return said(cheapest(k, sure), "takes the trick with its cheapest sure winner");
  const helpToCome = seatsAfterMe(k).some((s) => onMyTeam(k, s));
  const winners = legal.filter((t) => wouldLead(k, t));
  if (!sideHasIt && !helpToCome && winners.length > 0)
    return said(
      lowest(winners, (t) => -keepValue(k, t)),
      "tries its strongest tile that wins for now",
    );
  const why =
    open && k.me !== k.bidder
      ? "can't win it: keeps the tiles that guard against the bidder"
      : "can't win it: throws the tile it needs least";
  return said(spare(k, legal, open), why);
}

/** The bot's move in the play: a certain lay-down, the call for the trump double, or a tile. */
export function moonPlayMove(view: MoonView): MoonAction | null {
  const down = view.legal.find((a) => a.type === "layDown");
  if (down !== undefined) {
    note("Laid down: every trick left is sure");
    return down;
  }
  if (view.legal.some((a) => a.type === "callDouble")) {
    const call = callsForDouble(view.hand, view.contract);
    note(call ? "Called for the double: it doesn't hold the trump double" : "Did not call: it holds the trump double");
    return { type: "callDouble", call };
  }
  const legal = view.legal.flatMap((a): Tile[] => (a.type === "play" ? [a.tile] : []));
  if (legal.length === 0) return null;
  const k = knowMoon(view);
  const open = bidIsOpen(view);
  return { type: "play", tile: k.trick.length === 0 ? lead(k, legal, open) : follow(k, legal, open) };
}
