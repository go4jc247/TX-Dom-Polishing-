// A lay-down in plain words (John, R-069): why it is certain (the tile taking this trick and every one after it, the
// sure tricks whose points make or set the bid, or more trumps than anyone else can hold), said from your seat, for
// the lay-down card, its button naming the tile, and the hand's end.

import type { Seat } from "../../engine/seats.ts";
import { teamOf } from "../../engine/seats.ts";
import type { Tile } from "../../engine/tiles.ts";
import type { LayDownClaim } from "../../engine/core/laydown.ts";
import type { RoomInfo } from "../../protocol/messages.ts";
import { bidText } from "./hud.ts";
import type { PartnershipTable, Table } from "./table.ts";

/** The lay-down card's words: why the hand is certain, and its button naming the tiles it rests on (John). */
export interface LayDownOffer {
  readonly head: string;
  readonly button: string;
}

export function layDownOffer(table: Table, room: RoomInfo | null): LayDownOffer {
  const move = table.legal.find((a) => a.type === "layDown");
  const claim = move !== undefined && "claim" in move ? move.claim : undefined;
  if (claim === undefined || table.game === "moon") return { head: "Lay down your hand?", button: "Lay Down" };
  // a sweep's button names the tile it starts from (the one taking this trick, or its top tile)
  const named = claim.kind === "sweep" ? claim.keys.slice(0, 1) : claim.keys;
  return { head: claimWords(table, table.seat, claim, room), button: `Lay Down ${listed(named)}` };
}

const PIP_WORDS = ["blank", "one", "two", "three", "four", "five", "six", "seven"];

/** A tile as players say it: "6-4", or "double four". */
export function tileWords(tile: Tile): string {
  const [high, low] = [Number(tile[0]), Number(tile[1])];
  return high === low ? `double ${PIP_WORDS[high] ?? String(high)}` : `${high}-${low}`;
}

/** Tiles named in a list: "6-4", "double four and 6-4". */
function listed(tiles: readonly Tile[]): string {
  const words = tiles.map(tileWords);
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1) ?? ""}`;
}

/** Whose tiles they are, said from your seat: yours, a player's by name, your partner's, or an opponent's. */
function whose(table: PartnershipTable, seat: Seat, room: RoomInfo | null): string {
  if (seat === table.seat) return "Your";
  const info = room?.seats[seat];
  if (info?.kind === "human") return `${info.name}'s`;
  return teamOf(seat) === teamOf(table.seat) ? "Your partner's" : "An opponent's";
}

/**
 * Why a lay-down is certain, in plain words (John): the tile that wins this trick and every one after it; the sure
 * tricks (a tile taking this trick now, trumps nobody can beat) whose points make or set the bid; or more trumps than
 * anyone else can hold.
 */
export function claimWords(table: PartnershipTable, seat: Seat, claim: LayDownClaim, room: RoomInfo | null): string {
  const who = whose(table, seat, room);
  if (claim.kind === "sweep") return sweepWords(table, seat, who, claim);
  const why = claim.kind === "sure" ? sureWords(who, claim) : outnumberWords(who, claim);
  const bid = bidWords(table);
  if (claim.outcome === "made") return `${why}: enough to make the${bid}.`;
  return `${why}: that sets ${teamOf(seat) === teamOf(table.seat) ? "your opponents'" : "your"}${bid}.`;
}

type SureClaim = Extract<LayDownClaim, { kind: "sure" }>;

/** "Your 6-4 trump is sure to take 11 points", or "Your double four wins this trick ..., for 13 sure points". */
function sureWords(who: string, claim: SureClaim): string {
  const trumps = claim.keys.filter((t) => t !== claim.wins);
  const named = `${listed(trumps)} ${trumps.length > 1 ? "trumps" : "trump"}`;
  if (claim.wins === undefined)
    return `${who} ${named} ${trumps.length > 1 ? "are" : "is"} sure to take ${claim.points} points`;
  const their = who === "Your" ? "your" : "their";
  const more = trumps.length === 0 ? "" : ` and ${their} ${named} ${trumps.length > 1 ? "win more" : "wins another"}`;
  return `${who} ${tileWords(claim.wins)} wins this trick${more}, for ${claim.points} sure points`;
}

/** "Your 4 trumps outnumber the 3 out of your sight, so a trick is sure". */
function outnumberWords(who: string, claim: Extract<LayDownClaim, { kind: "outnumber" }>): string {
  const tricks = claim.tricks === 1 ? "a trick is" : `${claim.tricks} tricks are`;
  return `${who} ${claim.keys.length} trumps outnumber the ${claim.against} anyone else can hold, so ${tricks} sure`;
}

/**
 * A sweep in words: "An opponent's double four wins this trick, and their double six and double blank win every
 * trick after it" when it takes the trick on the table (its other tiles named while there are 3 or fewer), else
 * "Your double six wins the trick, and you'll win every trick after it".
 */
function sweepWords(
  table: PartnershipTable,
  seat: Seat,
  who: string,
  claim: Extract<LayDownClaim, { kind: "sweep" }>,
): string {
  const [first] = claim.keys;
  if (claim.wins === undefined || first === undefined) {
    return `${who} ${tileWords(first ?? "00")} wins the trick, and ${sweepAfter(table, seat)}.`;
  }
  const rest = claim.keys.slice(1);
  const their = who === "Your" ? "your" : "their";
  if (rest.length === 0) return `${who} ${tileWords(first)} wins this trick, the last one.`;
  const others =
    rest.length > 3 ? `${their} other tiles win` : `${their} ${listed(rest)} ${rest.length > 1 ? "win" : "wins"}`;
  return `${who} ${tileWords(first)} wins this trick, and ${others} every trick after it.`;
}

/** Who takes every trick after a sweep's first, said from your seat. */
function sweepAfter(table: PartnershipTable, seat: Seat): string {
  if (seat === table.seat) return "you'll win every trick after it";
  return teamOf(seat) === teamOf(table.seat) ? "your team wins every trick after it" : "they win every trick after it";
}

/** The bid being played, as players say it, with a space before it; empty when there is none. */
function bidWords(table: PartnershipTable): string {
  const high = table.result?.bid ?? table.high?.bid ?? null;
  return high === null ? "" : ` ${bidText(high)}`;
}
