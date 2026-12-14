// Which panel the player gets, as plain data: what the frame lets them do (its legal moves) and what the table shows
// once a hand or the game is over. The screen draws it (panel-view.ts); only the moves listed here are ever offered,
// so a panel can't send a move the host would refuse.

import type { Action } from "../../engine/games.ts";
import { GAMES } from "../../engine/games.ts";
import type { Seat, Team } from "../../engine/seats.ts";
import { atSeat, seatsOf, teamOf } from "../../engine/seats.ts";
import type { Pip } from "../../engine/tiles.ts";
import type { Bid } from "../../engine/t42/bidding.ts";
import type { HandOutcome } from "../../engine/t42/state.ts";
import type { PartnershipGameId, Ruleset } from "../../engine/t42/ruleset.ts";
import { rulesetOf } from "../../engine/t42/rulesets.ts";
import type { MoonBid } from "../../engine/moon/state.ts";
import { MIN_TRICKS, MOON_HAND_SIZE } from "../../engine/moon/state.ts";
import type { Contract } from "../../engine/core/contract.ts";
import type { RoomInfo } from "../../protocol/messages.ts";
import { moveKey } from "./hint.ts";
import { bidText, moonBidText, nameOf, teamName } from "./hud.ts";
import type { MoonTable, PartnershipTable, Table } from "./table.ts";
import type { ClaimWords } from "./claim-words.ts";
import { claimWords } from "./claim-words.ts";

/** A step of the bid card's slider: the bid as players say it, and the move that bids it. */
export interface BidStep {
  readonly text: string;
  readonly bid: Action;
}

/** The button offered beside the Bid button: Low (a Nello), or Texas Moon's Shoot the Moon. */
export interface ExtraBid {
  readonly label: string;
  readonly kind: string;
}

/**
 * The bid card's steps, lowest first: from the opening bid up, so the card opens there and nobody bids high without
 * noticing (John's safety filter, D2). Steps below `firstLegal` are under the high bid and can't be bid. The other
 * bid that goes with a step, by step: its Nello bid where it may be declared with it, or Texas Moon's shoot, which
 * goes with every step while it may be bid.
 */
export interface BidMenu {
  readonly steps: readonly BidStep[];
  readonly firstLegal: number;
  readonly extras: ReadonlyMap<number, Action>;
  readonly extra: ExtraBid | null;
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

/** One score box on the hand's end: a team's or a player's name, its points this hand and its total in the game. */
export interface SideLine {
  readonly name: string;
  readonly points: string;
  readonly total: number;
}

/**
 * A partnership hand's end (R-051): whether your team won the hand, which team bid what and how it went, and the
 * marks it gained (John, 2026-12-08: the scoreboard shows the game's marks, drawing the new ones, so the card stays
 * small). It sits clear of the hands, so the tiles left in them stay in view.
 */
export interface TeamEnd {
  /** The headline: you won or lost the hand, or everyone passed. */
  readonly title: string;
  /** Whether your team won the hand; null when everyone passed. */
  readonly won: boolean | null;
  /** The team that bid and what became of it ("bid 31 · set"); null when everyone passed. */
  readonly bid: { readonly team: Team; readonly name: string; readonly text: string } | null;
  /** Why a hand laid down ended it: a one-line verdict and the reason behind "Why?" (John); null when nobody did. */
  readonly why: ClaimWords | null;
  /** The marks the hand gave ("Team 2 gains 1 mark"); null when everyone passed. */
  readonly gained: string | null;
}

/**
 * Texas Moon's hand end in John's round-end layout (R-011): the outcome, then each player's points this hand side by
 * side, then their scores in the game, in the same order.
 */
export interface HandEnd {
  /** The headline: what became of the bid. */
  readonly title: string;
  /** Whether it went your way. */
  readonly good: boolean;
  readonly sides: readonly SideLine[];
  /** What the totals are: Marks, or Score. */
  readonly totals: string;
  /** Why a hand laid down ended it, as in the partnership games (John, 2026-12-11); null when nobody did. */
  readonly why: ClaimWords | null;
}

export type Panel =
  | { readonly kind: "bid"; readonly menu: BidMenu; readonly high: string }
  | { readonly kind: "contract"; readonly menu: ContractMenu }
  /**
   * A Nello declared with the bid: the card asks only what is left, how the doubles play where the bidder picks it (R-033)
   * and which opponent sits out where the bidder picks one.
   */
  | { readonly kind: "nelloOnly"; readonly menu: ContractMenu }
  /** Texas Moon's bid winner, looking at the widow: trade a tile for it, or keep the hand. */
  | { readonly kind: "widow" }
  | { readonly kind: "call" }
  | { readonly kind: "teamEnd"; readonly end: TeamEnd }
  | { readonly kind: "handEnd"; readonly end: HandEnd }
  /**
   * The game's end. `why`: the last hand was laid down, and why that was certain, so it can still be asked after the
   * game ends (John, 2026-12-11); `intro` heads the reason ("You lost the hand because:").
   */
  | {
      readonly kind: "gameEnd";
      readonly won: boolean;
      readonly line: string;
      readonly why: ClaimWords | null;
      readonly intro: string;
    };

/** A step's index in a partnership bid menu: 42-level bids by their marks, the rest by points. */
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

function bidMove(bid: Bid | MoonBid): Action {
  return { type: "bid", bid } as Action;
}

const isMoonBid = (bid: Bid | MoonBid): bid is MoonBid => "shoot" in bid;

/** The bid card of a partnership game (its opening bid and all its points) from the seat's legal moves. */
export function bidMenu(game: PartnershipGameId, legal: readonly Action[]): BidMenu {
  const bids = legal.flatMap((a) => (a.type === "bid" && !isMoonBid(a.bid) ? [a.bid] : []));
  const offered = bids.filter((b) => !b.nello).sort((a, b) => stepKey(a) - stepKey(b));
  const lowest = offered[0];
  const steps = [...(lowest === undefined ? [] : under(rulesetOf(game), lowest)), ...offered];
  // The one Nello that may be bid (R-046) goes with the step of its marks: 42 for the first, then 2x, 3x ...
  const declared = bids.find((b) => b.nello);
  const at = declared === undefined ? -1 : steps.findIndex((step) => stepKey(step) === stepKey(declared));
  const extras = new Map(declared === undefined || at === -1 ? [] : [[at, bidMove(declared)] as const]);
  return {
    steps: steps.map((bid) => ({ text: bidText(bid), bid: bidMove(bid) })),
    firstLegal: steps.length - offered.length,
    extras,
    // The button is named for that Nello: "Low" (R-065), with its marks when 2 or more.
    extra: declared === undefined ? null : { label: bidText(declared), kind: "nello" },
    pass: legal.some((a) => a.type === "pass"),
  };
}

/**
 * Texas Moon's bid card: every bid from 4 to 7 tricks on the slider, those over the high bid legal, and Shoot the Moon
 * beside them while a shoot may be bid (over a plain 7, when no plain bid is left; never over a shoot).
 */
export function moonBidMenu(legal: readonly Action[]): BidMenu {
  const bids = legal.flatMap((a) => (a.type === "bid" && isMoonBid(a.bid) ? [a.bid] : []));

  const plain = new Set(bids.filter((b) => !b.shoot).map((b) => b.tricks));
  const shoot = bids.find((b) => b.shoot);
  const steps: MoonBid[] = [];
  for (let tricks = MIN_TRICKS; tricks <= MOON_HAND_SIZE; tricks++) steps.push({ tricks, shoot: false });
  const first = steps.findIndex((b) => plain.has(b.tricks));
  return {
    steps: steps.map((bid) => ({ text: moonBidText(bid), bid: bidMove(bid) })),
    firstLegal: first === -1 ? steps.length : first,
    extras: new Map(shoot === undefined ? [] : steps.map((_, i) => [i, bidMove(shoot)] as const)),
    extra: shoot === undefined ? null : { label: "Shoot the Moon", kind: "nello" },
    pass: legal.some((a) => a.type === "pass"),
  };
}

/** Whether the step at `index` may be bid: it beats the high bid. */
export function canBid(menu: BidMenu, index: number): boolean {
  return index >= menu.firstLegal && index < menu.steps.length;
}

/** The other bid that goes with the step at `index` (a Nello bid, or Texas Moon's shoot), if one may be made there. */
export function extraAt(menu: BidMenu, index: number): Action | null {
  return menu.extras.get(index) ?? null;
}

/**
 * What the Low (or Shoot the Moon) button bids with the slider at `index`. Never blocked while any may be bid
 * (Josh, R-045): the one at that step, else the nearest legal one above it (a step under the high bid bids the lowest
 * legal Nello), else the highest below.
 */
export function extraFor(menu: BidMenu, index: number): Action | null {
  const at = [...menu.extras.keys()].sort((a, b) => a - b);
  const pick = at.find((i) => i >= index) ?? at.at(-1);
  return pick === undefined ? null : (menu.extras.get(pick) ?? null);
}

/** The legal step a bid move is made at (its own, or one its extra goes with), or -1 if the card has none for it. */
export function stepOf(menu: BidMenu, bid: Action): number {
  const key = moveKey(bid);
  return menu.steps.findIndex(
    (step, i) => (canBid(menu, i) && moveKey(step.bid) === key) || moveKey(extraAt(menu, i) ?? step.bid) === key,
  );
}

/** Who holds the high bid, for the bid card (D3): "High bid: 34 by P3", or "No bids yet". */
export function highLine(table: Pick<Table, "high" | "seat">, room: RoomInfo | null): string {
  const high = table.high;
  if (high === null || high.bid === null) return "No bids yet";
  const said = isMoonBid(high.bid) ? moonBidText(high.bid) : bidText(high.bid);
  return `High bid: ${said} by ${nameOf(high.seat, table.seat, room?.seats[high.seat])}`;
}

/** Where a seat `round` places to your left sits at a table of `seats`: on your left, on your right, or across. */
function placeOf(round: number, seats: number): SitOutChoice["place"] {
  if (round === 1) return "Left";
  return round === seats - 1 ? "Right" : "Across";
}

/** The opponent a contract move sits out, where the bidder picks one (Tennessee 51's Nello). */
function opponentOut(action: Action): Seat | undefined {
  return action.type === "contract" && "opponentOut" in action ? action.opponentOut : undefined;
}

/** The opponents the legal Nello moves may sit out, from your left round to your right. */
function sitOutChoices(table: Pick<Table, "legal" | "seat" | "game">, room: RoomInfo | null): SitOutChoice[] {
  const seats = GAMES[table.game].seatRing.seats;
  const round = (seat: Seat): number => (seat - table.seat + seats) % seats;
  const out = table.legal.flatMap((a) => {
    const seat = opponentOut(a);
    return seat === undefined ? [] : [seat];
  });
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
    a.type === "contract" && opponentOut(a) === undefined ? [a.contract] : [],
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

/** The panel for the contract phase: the trump card, or only the Nello's questions when Nello is the one choice. */
function contractPanel(table: Table, room: RoomInfo | null): Panel {
  const menu = contractMenu(table, room);
  const onlyNello = menu.pips.length === 0 && menu.doubles.length === 0 && menu.noTrump === null;
  return { kind: onlyNello ? "nelloOnly" : "contract", menu };
}

/** What became of a bid, as the hand's end says it: a Nello that takes a trick is caught. */
const OUTCOME_WORD: Readonly<Record<HandOutcome, string>> = {
  made: "made",
  set: "set",
  nelloMade: "made",
  nelloCaught: "caught",
};

function teamEnd(table: PartnershipTable, room: RoomInfo | null): TeamEnd {
  const result = table.result;
  if (result === null) return { title: "Everyone passed", won: null, bid: null, why: null, gained: null };
  const won = result.team === teamOf(table.seat);
  const team = teamOf(result.bidder);
  // A Nello played on a 42 bid is said as the Nello it was.
  const bid = bidText({ ...result.bid, nello: result.contract.kind === "nello" });
  return {
    title: won ? "You won the hand" : "You lost the hand",
    won,
    bid: { team, name: teamName(team), text: `bid ${bid} · ${OUTCOME_WORD[result.outcome]}` },
    why:
      result.laidDown === null || result.claim === undefined
        ? null
        : claimWords(table, result.laidDown, result.claim, room),
    gained: `${teamName(result.team)} gains ${result.marks} ${result.marks === 1 ? "mark" : "marks"}`,
  };
}

/** A hand's points as the hand's end shows them: signed, since a failed shoot loses 21. */
function signed(points: number): string {
  return points > 0 ? `+${points}` : String(points);
}

/**
 * What became of a Texas Moon bid, said for whoever reads it (John, 2026-12-13: "Bid made!" reads as good news, so an
 * opponent's is said as theirs): `bidder` null for your own bid, else the bidder's name.
 */
export function moonOutcome(shoot: boolean, made: boolean, bidder: string | null): string {
  if (bidder === null) return shoot ? (made ? "Shot the moon!" : "Moon shot failed!") : made ? "Bid made!" : "Set!";
  if (shoot) return made ? `${bidder} shot the moon` : `${bidder}'s moon shot failed!`;
  return made ? `${bidder} made their bid` : `${bidder} was set!`;
}

/** Texas Moon's hand end: what each player scored this hand and their score in the game, in seat order. */
function moonHandEnd(table: MoonTable, room: RoomInfo | null): HandEnd {
  const result = table.result;
  const sides = (scored: (seat: Seat) => number): SideLine[] =>
    seatsOf(GAMES.moon.seatRing).map((seat) => ({
      name: nameOf(seat, table.seat, room?.seats[seat]),
      points: signed(scored(seat)),
      total: atSeat(table.scores, seat),
    }));
  if (result === null)
    return { title: "Everyone passed", good: true, sides: sides(() => 0), totals: "Score", why: null };
  return {
    title: moonOutcome(
      result.bid.shoot,
      result.made,
      result.bidder === table.seat ? null : nameOf(result.bidder, table.seat, room?.seats[result.bidder]),
    ),
    good: (result.bidder === table.seat) === result.made,
    sides: sides((seat) => atSeat(result.scored, seat)),
    totals: "Score",
    why:
      result.laidDown === null || result.claim === undefined
        ? null
        : claimWords(table, result.laidDown, result.claim, room),
  };
}

/** The game's end: whether you won, and the final marks (Texas Moon's scores). */
function gameEnd(table: Table, room: RoomInfo | null, winner: Seat): Panel {
  if (table.game !== "moon") {
    const marks = `Marks: Team 1 ${table.marks[0]} · Team 2 ${table.marks[1]}`;
    const last = teamEnd(table, room);
    const why = { why: last.why, intro: `${last.title} because:` };
    return { kind: "gameEnd", won: winner === teamOf(table.seat), line: marks, ...why };
  }
  const scores = seatsOf(GAMES.moon.seatRing).map(
    (seat) => `${nameOf(seat, table.seat, room?.seats[seat])} ${atSeat(table.scores, seat)}`,
  );
  const why = { why: moonHandEnd(table, room).why, intro: "" };
  return { kind: "gameEnd", won: winner === table.seat, line: `Score: ${scores.join(" · ")}`, ...why };
}

/** How the hand, or the game, ended: shown on every frame of it, the latest or not. */
function endPanel(table: Table, room: RoomInfo | null): Panel | null {
  if (table.phase === "handOver") {
    return table.game === "moon"
      ? { kind: "handEnd", end: moonHandEnd(table, room) }
      : { kind: "teamEnd", end: teamEnd(table, room) };
  }
  return table.winner === null ? null : gameEnd(table, room, table.winner);
}

/** The bid card for the frame's game. */
function bidPanel(table: Table, room: RoomInfo | null): Panel {
  const menu = table.game === "moon" ? moonBidMenu(table.legal) : bidMenu(table.game, table.legal);
  return { kind: "bid", menu, high: highLine(table, room) };
}

/** The panel a frame offers: a move to make when it is the latest, or how the hand or game ended. */
export function panelOf(table: Table, room: RoomInfo | null, latest: boolean): Panel | null {
  if (table.phase === "gameOver" || table.phase === "handOver") return endPanel(table, room);
  if (!latest || table.legal.length === 0) return null;
  if (table.phase === "bidding") return bidPanel(table, room);
  if (table.phase === "widow") return { kind: "widow" };
  if (table.phase === "contract") return contractPanel(table, room);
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
