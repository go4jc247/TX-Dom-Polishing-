// What the table shows around the tiles, as plain data: the score boxes, each seat's tag, the bids lying at the
// played spots while bidding, the trump marker, the LEAD box and a note. The screen draws it (game-view.ts); this
// module only decides what it says, from the table and the room's seats.

import type { PerTeam, Seat, Team } from "../../engine/seats.ts";
import { teamOf } from "../../engine/seats.ts";
import { SEATS } from "../../engine/t42/table.ts";
import type { Pip } from "../../engine/tiles.ts";
import type { Bid } from "../../engine/t42/bidding.ts";
import type { Contract } from "../../engine/core/contract.ts";
import { ledSuit } from "../../engine/core/contract.ts";
import type { RoomInfo, SeatInfo } from "../../protocol/messages.ts";
import type { PerPlace } from "./layout.ts";
import { placeOf } from "./sprites.ts";
import type { Table } from "./table.ts";

export interface Score {
  readonly points: number;
  readonly marks: number;
}

export interface Tag {
  readonly name: string;
  readonly team: Team;
  /** It is this seat's move. */
  readonly turn: boolean;
  /** The bidder's partner in a Nello hand. */
  readonly out: boolean;
  /** A player who dropped: a bot plays for them, or will once their grace runs out. */
  readonly away: boolean;
}

/** A bid lying at a seat's played spot: a bid, a pass, or the bid that won. */
export interface BidLabel {
  readonly text: string;
  readonly kind: "bid" | "pass" | "high";
}

/** A suit as a marker shows it: a pip, or a letter on a colour (doubles, no trump, Nello). */
export type Mark = { readonly kind: "pip"; readonly pip: Pip } | { readonly kind: "doubles" | "noTrump" | "nello" };

export interface Hud {
  readonly scores: PerTeam<Score>;
  readonly tags: PerPlace<Tag>;
  readonly labels: PerPlace<BidLabel | null>;
  readonly trump: Mark | null;
  /** The suit the trick's lead calls for, once a tile is led. */
  readonly lead: Mark | null;
  /** A call the whole table should see. */
  readonly note: string | null;
}

/** A bid as players say it: points, or marks ("2x"), with Nello after it. */
export function bidText(bid: Bid): string {
  const base = bid.marks > 1 ? `${bid.marks}x` : String(bid.points);
  return bid.nello ? `${base} Nel-O` : base;
}

export function trumpMark(contract: Contract): Mark {
  return contract.kind === "pip" ? { kind: "pip", pip: contract.pip } : { kind: contract.kind };
}

/** What a seat's tag says: you, a player's name, or the bot playing it. */
/** A team as the score boxes and the hand's end name it. */
export function teamName(team: Team): string {
  return `Team ${team + 1}`;
}

export function nameOf(seat: Seat, me: Seat, info: SeatInfo | undefined): string {
  if (seat === me) return "You";
  return info?.kind === "human" ? info.name : "Bot";
}

function tagOf(table: Table, seat: Seat, info: SeatInfo | undefined): Tag {
  const live = table.phase !== "handOver" && table.phase !== "gameOver";
  return {
    name: nameOf(seat, table.seat, info),
    team: teamOf(seat),
    turn: live && table.turn === seat,
    out: table.sittingOut.includes(seat),
    away: info?.kind === "human" && (!info.connected || info.covered),
  };
}

function labelOf(table: Table, seat: Seat): BidLabel | null {
  if (table.phase !== "bidding" && table.phase !== "contract") return null;
  const entry = table.bids.find((b) => b.seat === seat);
  if (entry === undefined) return null;
  if (entry.bid === null) return { text: "Pass", kind: "pass" };
  return { text: bidText(entry.bid), kind: table.high?.seat === seat ? "high" : "bid" };
}

function leadOf(table: Table): Mark | null {
  const first = table.trick[0];
  if (first === undefined || table.contract === null) return null;
  const suit = ledSuit(first.tile, table.contract);
  if (suit === "trump") return trumpMark(table.contract);
  if (suit === "doubles") return { kind: "doubles" };
  return { kind: "pip", pip: suit };
}

function perPlace<T>(table: Table, of: (seat: Seat) => T): PerPlace<T> {
  const out: T[] = [];
  for (const seat of SEATS) out[placeOf(seat, table.seat)] = of(seat);
  const [a, b, c, d] = out;
  if (a === undefined || b === undefined || c === undefined || d === undefined) throw new Error("a place has no seat");
  return [a, b, c, d];
}

export function hud(table: Table, room: RoomInfo | null): Hud {
  const score = (team: Team): Score => ({ points: table.points[team], marks: table.marks[team] });
  return {
    scores: [score(0), score(1)],
    tags: perPlace(table, (seat) => tagOf(table, seat, room?.seats[seat])),
    labels: perPlace(table, (seat) => labelOf(table, seat)),
    trump: table.contract === null ? null : trumpMark(table.contract),
    lead: leadOf(table),
    note: table.doubleCalled && table.phase === "play" ? "Called for the double" : null,
  };
}

/** Marks in a row of the tally; more start a second row, each row half as tall. */
const TALLY_ROW = 10;
/** John's spacing (game.js _drawTallyRow): strokes 5px apart, groups 23px apart. */
const STROKE_GAP = 5;
const GROUP_GAP = 23;

/**
 * A score box's tally marks as SVG markup: fives of four strokes and one across, as tall as the box they sit in (A4).
 * Across, the SVG works in pixels, so the strokes stay 2px wide; down, in shares of its height. The team's colour
 * comes from the CSS.
 */
export function tally(count: number): string {
  const rows = Math.max(1, Math.ceil(count / TALLY_ROW));
  const strokes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const top = (100 * Math.floor(i / TALLY_ROW)) / rows;
    const share = (p: number): number => Math.round((top + (p * 100) / rows) * 100) / 100;
    const inRow = i % TALLY_ROW;
    const x0 = 3 + Math.floor(inRow / 5) * GROUP_GAP;
    const n = inRow % 5;
    const x = x0 + n * STROKE_GAP;
    strokes.push(n < 4 ? line(x, share(0.07), x, share(0.93)) : line(x0 - 1, share(0.82), x0 + 16, share(0.18)));
  }
  const width = 6 + Math.ceil(Math.min(Math.max(count, 1), TALLY_ROW) / 5) * GROUP_GAP;
  return `<svg class="tally" width="${width}" aria-hidden="true">${strokes.join("")}</svg>`;
}

function line(x1: number, y1: number, x2: number, y2: number): string {
  return `<line x1="${x1}" y1="${y1}%" x2="${x2}" y2="${y2}%" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`;
}
