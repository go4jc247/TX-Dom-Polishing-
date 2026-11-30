// Which panel the player gets, as plain data: what the frame lets them do (its legal moves) and what the table shows
// once a hand or the game is over. The screen draws it (panel-view.ts); only the moves listed here are ever offered,
// so a panel can't send a move the host would refuse.

import type { PerTeam, Seat, Team } from "../../engine/seats.ts";
import { teamOf } from "../../engine/seats.ts";
import type { Pip } from "../../engine/tiles.ts";
import type { Bid } from "../../engine/t42/bidding.ts";
import type { Ruleset } from "../../engine/t42/ruleset.ts";
import { rulesetOf } from "../../engine/t42/rulesets.ts";
import type { GameId } from "../../engine/games.ts";
import { GAMES } from "../../engine/games.ts";
import type { Contract } from "../../engine/core/contract.ts";
import type { Action } from "../../engine/t42/state.ts";
import type { RoomInfo } from "../../protocol/messages.ts";
import { bidText, nameOf, teamName } from "./hud.ts";
import type { Table } from "./table.ts";

/**
 * The bid card's steps, lowest first and without Nello: from the opening bid up, so the card opens there and nobody
 * bids high without noticing (John's safety filter, D2). Steps below `firstLegal` are under the high bid and can't be
 * bid. A step's Nello bid, where it may be declared with it.
 */
export interface BidMenu {
  readonly steps: readonly Bid[];
  readonly firstLegal: number;
  readonly nello: ReadonlyMap<number, Bid>;
  readonly pass: boolean;
}

/** An opponent a Nello bidder may sit out (Tennessee 51): named as the tags name them, and where they sit from you. */
export interface SitOutChoice {
  readonly seat: Seat;
  readonly name: string;
  readonly place: "Left" | "Across" | "Right";
}

/** The contracts on offer, grouped as the trump panel asks for them; each list holds the choices' variants. */
export interface ContractMenu {
  readonly pips: readonly Pip[];
  readonly doubles: readonly Contract[];
  readonly noTrump: Contract | null;
  readonly nello: readonly Contract[];
  /** Who a Nello may sit out, one of whom the bidder picks, from your left round to your right; none in Texas 42. */
  readonly sitOut: readonly SitOutChoice[];
}

/** One team on the hand's end: its name, its points this hand and its marks in the game. */
export interface TeamLine {
  readonly name: string;
  readonly points: number;
  readonly marks: number;
}

/**
 * The hand's end in John's round-end layout (R-011): the outcome, then each team's points this hand side by side, then
 * the marks, Team 1 against Team 2.
 */
export interface HandEnd {
  /** The headline: what became of the bid. */
  readonly title: string;
  /** Whether it went your team's way. */
  readonly good: boolean;
  readonly teams: readonly [TeamLine, TeamLine];
}

export type Panel =
  | { readonly kind: "bid"; readonly menu: BidMenu; readonly high: string }
  | { readonly kind: "contract"; readonly menu: ContractMenu }
  /** A Nello declared with the bid, where the bidder picks an opponent to sit out: the card asks only that. */
  | { readonly kind: "sitOut"; readonly menu: ContractMenu }
  | { readonly kind: "call" }
  | { readonly kind: "handEnd"; readonly end: HandEnd }
  | {
      readonly kind: "gameEnd";
      readonly won: boolean;
      readonly winner: Team;
      readonly marks: readonly [number, number];
    };

/** A step's index in a bid menu: 42-level bids by their marks, the rest by points. */
function stepKey(bid: Bid): number {
  return bid.marks > 1 ? 100 + bid.marks : bid.points;
}

/** The bids from the game's opening bid up to just under `lowest`: points, then marks. */
function under(rules: Ruleset, lowest: Bid): Bid[] {
  const bids: Bid[] = [];
  for (let points = rules.minBid; points <= rules.allPoints; points++) bids.push({ points, marks: 1, nello: false });
  for (let marks = 2; marks < lowest.marks; marks++) bids.push({ points: rules.allPoints, marks, nello: false });
  return bids.filter((b) => stepKey(b) < stepKey(lowest));
}

/** The bid card of `game` (its opening bid and all its points) from the seat's legal moves. */
export function bidMenu(game: GameId, legal: readonly Action[]): BidMenu {
  const bids = legal.flatMap((a) => (a.type === "bid" ? [a.bid] : []));
  const offered = bids.filter((b) => !b.nello).sort((a, b) => stepKey(a) - stepKey(b));
  const lowest = offered[0];
  const below = lowest === undefined ? [] : under(rulesetOf(game), lowest);
  return {
    steps: [...below, ...offered],
    firstLegal: below.length,
    nello: new Map(bids.filter((b) => b.nello).map((b) => [stepKey(b), b])),
    pass: legal.some((a) => a.type === "pass"),
  };
}

/** Whether the step at `index` may be bid: it beats the high bid. */
export function canBid(menu: BidMenu, index: number): boolean {
  return index >= menu.firstLegal && index < menu.steps.length;
}

/** Who holds the high bid, for the bid card (D3): "High bid: 34 by Bot", or "No bids yet". */
export function highLine(table: Pick<Table, "high" | "seat">, room: RoomInfo | null): string {
  const high = table.high;
  if (high === null || high.bid === null) return "No bids yet";
  return `High bid: ${bidText(high.bid)} by ${nameOf(high.seat, table.seat, room?.seats[high.seat])}`;
}

/** The step a bid sits on (a Nello bid on the step it goes with), or -1 if the menu has none. */
export function stepOf(menu: BidMenu, bid: Bid): number {
  const key = stepKey(bid);
  return menu.steps.findIndex((step) => stepKey(step) === key);
}

/** The Nello bid that goes with a step, if one may be declared there. */
export function nelloFor(menu: BidMenu, step: Bid): Bid | null {
  return menu.nello.get(stepKey(step)) ?? null;
}

/** Where a seat `round` places to your left sits at a table of `seats`: on your left, on your right, or across. */
function placeOf(round: number, seats: number): SitOutChoice["place"] {
  if (round === 1) return "Left";
  return round === seats - 1 ? "Right" : "Across";
}

/** The opponents the legal Nello moves may sit out, from your left round to your right. */
function sitOutChoices(table: Pick<Table, "legal" | "seat" | "game">, room: RoomInfo | null): SitOutChoice[] {
  const seats = GAMES[table.game].seatRing.seats;
  const round = (seat: Seat): number => (seat - table.seat + seats) % seats;
  const out = table.legal.flatMap((a) => (a.type === "contract" && a.opponentOut !== undefined ? [a.opponentOut] : []));
  return [...new Set(out)]
    .sort((a, b) => round(a) - round(b))
    .map((seat) => ({
      seat,
      name: nameOf(seat, table.seat, room?.seats[seat]),
      place: placeOf(round(seat), seats),
    }));
}

/** The trump card's choices, each once: a Nello offered once for each opponent it may sit out is one Nello here. */
export function contractMenu(table: Pick<Table, "legal" | "seat" | "game">, room: RoomInfo | null): ContractMenu {
  const choices = table.legal.flatMap((a) =>
    a.type === "contract" && a.opponentOut === undefined ? [a.contract] : [],
  );
  const nello = new Map(
    table.legal.flatMap((a) =>
      a.type === "contract" && a.contract.kind === "nello" ? [[JSON.stringify(a.contract), a.contract] as const] : [],
    ),
  );
  return {
    pips: choices.flatMap((c) => (c.kind === "pip" ? [c.pip] : [])),
    doubles: choices.filter((c) => c.kind === "doubles"),
    noTrump: choices.find((c) => c.kind === "noTrump") ?? null,
    nello: [...nello.values()],
    sitOut: sitOutChoices(table, room),
  };
}

/** The move that plays `contract`, sitting out `opponent` where the bidder picks one (its fields in the engine's order). */
export function contractMove(contract: Contract, opponent: Seat | null): Action {
  return opponent === null ? { type: "contract", contract } : { type: "contract", contract, opponentOut: opponent };
}

/** The panel for the contract phase: the trump card, or only the sit-out question when Nello is the one choice. */
function contractPanel(table: Table, room: RoomInfo | null): Panel {
  const menu = contractMenu(table, room);
  const onlyNello = menu.pips.length === 0 && menu.doubles.length === 0 && menu.noTrump === null;
  return { kind: onlyNello && menu.sitOut.length > 0 ? "sitOut" : "contract", menu };
}

function teamLines(points: PerTeam<number>, marks: PerTeam<number>): readonly [TeamLine, TeamLine] {
  const line = (team: Team): TeamLine => ({ name: teamName(team), points: points[team], marks: marks[team] });
  return [line(0), line(1)];
}

function handEnd(table: Table): HandEnd {
  const result = table.result;
  if (result === null) return { title: "Everyone passed", good: true, teams: teamLines([0, 0], table.marks) };
  const nello = result.contract.kind === "nello";
  const made = result.outcome === "made" || result.outcome === "nelloMade";
  return {
    title: nello ? (made ? "Nel-O made!" : "Nel-O caught!") : made ? "Bid made!" : "Set!",
    good: result.team === teamOf(table.seat),
    teams: teamLines(result.points, table.marks),
  };
}

/** The panel a frame offers: a move to make when it is the latest, or how the hand or game ended. */
export function panelOf(table: Table, room: RoomInfo | null, latest: boolean): Panel | null {
  if (table.phase === "gameOver" && table.winner !== null) {
    return { kind: "gameEnd", won: table.winner === teamOf(table.seat), winner: table.winner, marks: table.marks };
  }
  if (table.phase === "handOver") return { kind: "handEnd", end: handEnd(table) };
  if (!latest) return null;
  if (table.phase === "bidding" && table.legal.length > 0)
    return { kind: "bid", menu: bidMenu(table.game, table.legal), high: highLine(table, room) };
  if (table.phase === "contract" && table.legal.length > 0) return contractPanel(table, room);
  if (table.legal.some((a) => a.type === "callDouble")) return { kind: "call" };
  return null;
}

/** Whether you may lay your hand down now. */
export function canLayDown(table: Table): boolean {
  return table.legal.some((a) => a.type === "layDown");
}

/** The seat that may start the next game, by name, for those waiting on it. */
export function leaderName(room: RoomInfo | null, me: Seat): string | null {
  if (room === null || room.leader === null || room.leader === me) return null;
  return nameOf(room.leader, me, room.seats[room.leader]);
}

/** What the player has answered in a hand: Next Hand tapped (ready), or the lay-down offer refused (declined). */
export interface Marks {
  readonly ready: number | null;
  readonly declined: number | null;
}

export const NO_MARKS: Marks = { ready: null, declined: null };

/** The marks that still hold for a table: each only in the hand and phase it was made in, as hand numbers start
 * again with every game. */
export function currentMarks(marks: Marks, table: Pick<Table, "phase" | "handNo">): Marks {
  return {
    ready: table.phase === "handOver" && marks.ready === table.handNo ? marks.ready : null,
    declined: table.phase === "play" && marks.declined === table.handNo ? marks.declined : null,
  };
}

/**
 * Where a card's pinned part starts, given which of its parts are rows of buttons: the rows at its foot stay in view
 * while the parts above them scroll, when the card is taller than its room (D5). A card with no rows at its foot
 * pins nothing (the result is its length).
 */
export function pinnedFrom(isRow: readonly boolean[]): number {
  let start = isRow.length;
  while (start > 0 && isRow[start - 1] === true) start -= 1;
  return start;
}
