// What the table shows around the tiles, as plain data: the score boxes, each seat's tag, the bids lying in the
// seats' cutouts (the bid that won stays through the hand), the trump marker, the LEAD box, a note, and Texas Moon's
// widow caption. The screen draws it (hud-view.ts); this module only decides what it says, from the table and the
// room's seats, and which frames move it as they land (R-063, R-064).

import type { Seat, Team } from "../../engine/seats.ts";
import { atSeat, seatAt, seatsOf } from "../../engine/seats.ts";
import type { GameEvent } from "../../engine/games.ts";
import { GAMES } from "../../engine/games.ts";
import type { Pip } from "../../engine/tiles.ts";
import type { Bid } from "../../engine/t42/bidding.ts";
import type { MoonBid } from "../../engine/moon/state.ts";
import type { Contract } from "../../engine/core/contract.ts";
import { ledSuit } from "../../engine/core/contract.ts";
import type { RoomInfo, SeatInfo } from "../../protocol/messages.ts";
import type { PerPlace } from "./layout/frame.ts";
import type { MoonTable, PartnershipTable, Table } from "./table.ts";
import { sittingOutOf } from "./table.ts";
import { takenBy } from "./history.ts";

/** A score box: a team's (its points this hand and its marks), or in Texas Moon a player's (game points). */
export interface Score {
  readonly name: string;
  /** Whose colour it wears: the team's, or in Texas Moon the player's seat's. */
  readonly side: number;
  readonly points: number;
  /** The tally marks; null in Texas Moon, which has none. */
  readonly marks: number | null;
  /** Texas Moon's line under the points: the winning bid and the tricks taken; empty before a bid wins. */
  readonly line: string | null;
}

export interface Tag {
  readonly name: string;
  /** Whose colour it wears: the seat's team, or in Texas Moon the seat itself (its side). */
  readonly side: number;
  /** It is this seat's move. */
  readonly turn: boolean;
  /** The bidder's partner in a Nello hand. */
  readonly out: boolean;
  /** A player who dropped: a bot plays for them, or will once their grace runs out. */
  readonly away: boolean;
  /** A bot plays this seat: a bot's own, or a player's it covers while they are gone (John, 2026-12-13). */
  readonly bot: boolean;
  /** A bot team-mate that reads the partner signal: its tag carries an ⓘ that explains the signal (R-087). */
  readonly signalInfo: boolean;
}

/** A bid lying in a seat's cutout: a bid, a pass, or the bid that won. */
export interface BidLabel {
  readonly text: string;
  readonly kind: "bid" | "pass" | "high";
}

/**
 * A suit as a marker shows it: a pip, or a letter on a colour (doubles, no trump, Nello). A Nello where doubles catch
 * doubles has its own marker, so the table tells the two Nellos apart at a glance (R-033).
 */
export type Mark =
  { readonly kind: "pip"; readonly pip: Pip } | { readonly kind: "doubles" | "noTrump" | "nello" | "nelloDoubles" };

export interface Hud {
  readonly scores: readonly Score[];
  readonly tags: PerPlace<Tag>;
  readonly labels: PerPlace<BidLabel | null>;
  readonly trump: Mark | null;
  /** The suit the trick's lead calls for, once a tile is led. */
  readonly lead: Mark | null;
  /** A call the whole table should see. */
  readonly note: string | null;
  /** Texas Moon's widow caption: WIDOW face down, DISCARD once face up; null in other games. */
  readonly widow: string | null;
  /** The high bid under the scores ("P4 bid 32"), in sight once tiles cover the bids (John); null without one. */
  readonly bid: string | null;
}

/** A bid as players say it: points, or marks ("2x"); a Nello has no points, so "Low" (its name at the table, R-065), with its marks when 2 or more. */
export function bidText(bid: Bid): string {
  const marks = bid.marks > 1 ? `${bid.marks}x` : "";
  if (bid.nello) return marks === "" ? "Low" : `${marks} Low`;
  return marks === "" ? String(bid.points) : marks;
}

/** A Texas Moon bid as players say it: the tricks bid, or Shoot. */
export function moonBidText(bid: MoonBid): string {
  return bid.shoot ? "Shoot" : String(bid.tricks);
}

/** Any game's bid as players say it. */
function anyBidText(bid: Bid | MoonBid): string {
  return "shoot" in bid ? moonBidText(bid) : bidText(bid);
}

export function trumpMark(contract: Contract): Mark {
  if (contract.kind === "pip") return { kind: "pip", pip: contract.pip };
  if (contract.kind === "nello" && contract.doublesOwnSuit) return { kind: "nelloDoubles" };
  return { kind: contract.kind };
}

/** A team as the score boxes and the hand's end name it. */
export function teamName(team: Team): string {
  return `Team ${team + 1}`;
}

/**
 * What a seat is called: you, a player's name, or a bot's seat in short form, "P3" (John, 2026-12-13: "it should have
 * in short form which player it is", the bid line's way, R-084).
 */
export function nameOf(seat: Seat, me: Seat, info: SeatInfo | undefined): string {
  if (seat === me) return "You";
  return info?.kind === "human" ? info.name : `P${seat + 1}`;
}

/** The longest name a tag shows whole; a longer one is cut, its first word first. */
const TAG_NAME_MAX = 8;

/** A name as a seat's tag shows it, short enough that every seat's fits (John, 2026-12-13): its first word, cut. */
export function shortName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? name;
  return first.length <= TAG_NAME_MAX ? first : `${first.slice(0, TAG_NAME_MAX - 1)}…`;
}

/** Whether a bot plays `seat`: a bot's own, or a player's it covers while they are gone. */
function botAt(table: Table, seat: Seat, info: SeatInfo | undefined): boolean {
  return seat !== table.seat && (info?.kind !== "human" || info.covered);
}

/** Whether `seat`'s tag carries the ⓘ: a bot on your side that reads the partner signal (R-087). */
function signalInfoAt(table: Table, seat: Seat, bot: boolean, signal: boolean): boolean {
  const ring = GAMES[table.game].seatRing;
  return signal && bot && table.game !== "moon" && ring.sideOf(seat) === ring.sideOf(table.seat);
}

function tagOf(table: Table, seat: Seat, info: SeatInfo | undefined, signal: boolean): Tag {
  const live = table.phase !== "handOver" && table.phase !== "gameOver";
  const bot = botAt(table, seat, info);
  return {
    name: shortName(nameOf(seat, table.seat, info)),
    side: GAMES[table.game].seatRing.sideOf(seat),
    turn: live && table.turn === seat,
    out: sittingOutOf(table).includes(seat),
    away: info?.kind === "human" && (!info.connected || info.covered),
    bot,
    signalInfo: signalInfoAt(table, seat, bot, signal),
  };
}

/**
 * Every bid lies in its seat's cutout until the contract is set; in Texas Moon only while bidding, as the widow's note
 * then takes the middle. From then on only the bid that won stays, in its bidder's cutout, to the hand's end (R-027).
 */
function bidsShown(table: Table): boolean {
  return table.phase === "bidding" || (table.phase === "contract" && table.game !== "moon");
}

function labelOf(table: Table, seat: Seat): BidLabel | null {
  const entry = table.bids.find((b) => b.seat === seat);
  if (entry === undefined || (!bidsShown(table) && table.high?.seat !== seat)) return null;
  if (entry.bid === null) return { text: "Pass", kind: "pass" };
  return { text: anyBidText(entry.bid), kind: table.high?.seat === seat ? "high" : "bid" };
}

function leadOf(table: Table): Mark | null {
  const first = table.trick[0];
  if (first === undefined || table.contract === null) return null;
  const suit = ledSuit(first.tile, table.contract);
  if (suit === "trump") return trumpMark(table.contract);
  if (suit === "doubles") return { kind: "doubles" };
  return { kind: "pip", pip: suit };
}

/** One value per place round the game's table, from each seat's. */
function perPlace<T>(table: Table, of: (seat: Seat) => T): PerPlace<T> {
  const round = GAMES[table.game].seatRing;
  return seatsOf(round).map((place) => of(seatAt(round, table.seat + place)));
}

function teamScores(table: PartnershipTable): Score[] {
  const score = (team: Team): Score => ({
    name: teamName(team),
    side: team,
    points: table.points[team],
    marks: table.marks[team],
    line: null,
  });
  return [score(0), score(1)];
}

/** A Texas Moon player's line: the bid that won, on the bidder's box, and the tricks taken; empty before a bid wins. */
function moonLine(table: MoonTable, seat: Seat, tricks: number): string {
  const high = table.high;
  if (high === null || high.bid === null || table.phase === "bidding") return "";
  const taken = `${tricks} ${tricks === 1 ? "trick" : "tricks"}`;
  if (high.seat !== seat) return taken;
  return `${high.bid.shoot ? "Shoot" : `Bid ${high.bid.tricks}`} · ${taken}`;
}

/**
 * Texas Moon's boxes, a player's each, in seat order: name, game points, and the bid and tricks line. Once the hand
 * is scored its tricks are the result's, which count those a lay-down claimed without playing them.
 */
function moonScores(table: MoonTable, room: RoomInfo | null): Score[] {
  const taken = takenBy(table);
  const tricks = (seat: Seat): number =>
    table.result === null ? (taken[seat] ?? 0) : atSeat(table.result.tricks, seat);
  return seatsOf(GAMES.moon.seatRing).map((seat) => ({
    name: nameOf(seat, table.seat, room?.seats[seat]),
    side: seat,
    points: atSeat(table.scores, seat),
    marks: null,
    line: moonLine(table, seat, tricks(seat)),
  }));
}

/** What a seat other than the bidder is told while the bid winner looks at the widow. */
function widowNote(table: MoonTable, room: RoomInfo | null): string | null {
  const high = table.high;
  if (table.phase !== "widow" || high === null || high.seat === table.seat) return null;
  return `${nameOf(high.seat, table.seat, room?.seats[high.seat])} is looking at the widow`;
}

function noteOf(table: Table, room: RoomInfo | null): string | null {
  if (table.doubleCalled && table.phase === "play") return "Called for the double";
  return table.game === "moon" ? widowNote(table, room) : null;
}

export function hud(table: Table, room: RoomInfo | null): Hud {
  return {
    scores: table.game === "moon" ? moonScores(table, room) : teamScores(table),
    tags: perPlace(table, (seat) => tagOf(table, seat, room?.seats[seat], room?.options.botSignal === true)),
    labels: perPlace(table, (seat) => labelOf(table, seat)),
    trump: table.contract === null ? null : trumpMark(table.contract),
    lead: leadOf(table),
    note: noteOf(table, room),
    widow: widowCaption(table),
    bid: bidLineOf(table, room),
  };
}

/**
 * The word over Texas Moon's widow spot: Widow until the bid winner acts, then Discard for everyone, a tile kept or
 * traded alike: in the real game the winner takes the widow up and discards a tile face down, so nobody else can
 * tell which (pagat.com, Moon). While the winner chooses, a tile swiped down reads Discard at once (John).
 */
function widowCaption(table: Table): string | null {
  if (table.game !== "moon") return null;
  return table.widowShown || table.traded === true ? "DISCARD" : "WIDOW";
}

/** The high bid as the line under the scores says it: "You bid 31", "P4 bid 84", a person's name for a person. */
function bidLineOf(table: Table, room: RoomInfo | null): string | null {
  if (table.game === "moon" || table.high === null || table.high.bid === null) return null;
  const { seat, bid } = table.high;
  const info = room?.seats[seat];
  const who = seat === table.seat ? "You" : info?.kind === "human" ? info.name : `P${seat + 1}`;
  return `${who} bid ${bidText(bid)}`;
}

/** The events whose bid, pass or trump the HUD shows moving as it lands (R-063, R-064). */
const LANDING: ReadonlySet<GameEvent["type"]> = new Set(["bid", "passed", "contractSet"]);

/**
 * The speed the bid, pass or trump that a frame brings moves at, and the next frame waits for it; null for any other
 * frame, and when catching up (quiet), so what is already on the table never moves again.
 */
export function motionOf(event: GameEvent | null, speed: number, quiet: boolean): number | null {
  return event !== null && LANDING.has(event.type) && !quiet ? speed : null;
}
