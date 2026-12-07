// Which panel the player gets, as plain data: what the frame lets them do (its legal moves) and what the table shows
// once a hand or the game is over. The screen draws it (panel-view.ts); only the moves listed here are ever offered,
// so a panel can't send a move the host would refuse.

import type { Action } from "../../engine/games.ts";
import { GAMES } from "../../engine/games.ts";
import type { Seat, Team } from "../../engine/seats.ts";
import { atSeat, seatsOf, teamOf } from "../../engine/seats.ts";
import type { Pip, Tile } from "../../engine/tiles.ts";
import type { Bid } from "../../engine/t42/bidding.ts";
import type { HandOutcome } from "../../engine/t42/state.ts";
import type { PartnershipGameId, Ruleset } from "../../engine/t42/ruleset.ts";
import { rulesetOf } from "../../engine/t42/rulesets.ts";
import type { MoonBid } from "../../engine/moon/state.ts";
import { MIN_TRICKS, MOON_HAND_SIZE } from "../../engine/moon/state.ts";
import type { Contract } from "../../engine/core/contract.ts";
import type { LayDownClaim } from "../../engine/core/laydown.ts";
import type { RoomInfo } from "../../protocol/messages.ts";
import { moveKey } from "./hint.ts";
import { bidText, moonBidText, nameOf, teamName } from "./hud.ts";
import type { MoonTable, PartnershipTable, Table } from "./table.ts";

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

/** A team's marks in the game, under its name, on a partnership hand's end. */
export interface TeamMarks {
  readonly team: Team;
  readonly name: string;
  readonly marks: number;
}

/**
 * A partnership hand's end (R-051): whether your team won the hand, which team bid what and how it went, and each
 * team's marks in the game, Team 1's first. It sits clear of the hands, so the tiles left in them stay in view.
 */
export interface TeamEnd {
  /** The headline: you won or lost the hand, or everyone passed. */
  readonly title: string;
  /** Whether your team won the hand; null when everyone passed. */
  readonly won: boolean | null;
  /** The team that bid and what became of it ("bid 31 · set"); null when everyone passed. */
  readonly bid: { readonly team: Team; readonly name: string; readonly text: string } | null;
  /** Why a hand laid down ended it, in plain words (John); null when nobody laid down. */
  readonly why: string | null;
  readonly teams: readonly TeamMarks[];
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
  | { readonly kind: "gameEnd"; readonly won: boolean; readonly line: string };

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
 * beside them while a shoot may be bid (over a plain 7 or an earlier shoot, when no plain bid is left).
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

/** Who holds the high bid, for the bid card (D3): "High bid: 34 by Bot", or "No bids yet". */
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
  const teams = ([0, 1] as const).map((team: Team) => ({ team, name: teamName(team), marks: table.marks[team] ?? 0 }));
  const result = table.result;
  if (result === null) return { title: "Everyone passed", won: null, bid: null, why: null, teams };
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
    teams,
  };
}

/** A hand's points as the hand's end shows them: signed, since a failed shoot loses 21. */
function signed(points: number): string {
  return points > 0 ? `+${points}` : String(points);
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
  if (result === null) return { title: "Everyone passed", good: true, sides: sides(() => 0), totals: "Score" };
  const outcome = result.bid.shoot
    ? result.made
      ? "Shot the moon!"
      : "Moon shot failed!"
    : result.made
      ? "Bid made!"
      : "Set!";
  return {
    title: outcome,
    good: (result.bidder === table.seat) === result.made,
    sides: sides((seat) => atSeat(result.scored, seat)),
    totals: "Score",
  };
}

/** The game's end: whether you won, and the final marks (Texas Moon's scores). */
function gameEnd(table: Table, room: RoomInfo | null, winner: Seat): Panel {
  if (table.game !== "moon") {
    const marks = `Marks: Team 1 ${table.marks[0]} · Team 2 ${table.marks[1]}`;
    return { kind: "gameEnd", won: winner === teamOf(table.seat), line: marks };
  }
  const scores = seatsOf(GAMES.moon.seatRing).map(
    (seat) => `${nameOf(seat, table.seat, room?.seats[seat])} ${atSeat(table.scores, seat)}`,
  );
  return { kind: "gameEnd", won: winner === table.seat, line: `Score: ${scores.join(" · ")}` };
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

/** The lay-down card's words: why the hand is certain, and its button naming the tiles it rests on (John). */
export interface LayDownOffer {
  readonly head: string;
  readonly button: string;
}

export function layDownOffer(table: Table, room: RoomInfo | null): LayDownOffer {
  const move = table.legal.find((a) => a.type === "layDown");
  const claim = move !== undefined && "claim" in move ? move.claim : undefined;
  if (claim === undefined || table.game === "moon") return { head: "Lay down your hand?", button: "Lay Down" };
  const keys = claim.kind === "sweep" ? [claim.key] : claim.keys;
  return { head: claimWords(table, table.seat, claim, room), button: `Lay Down ${listed(keys)}` };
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
  if (claim.kind === "sweep") return `${who} ${tileWords(claim.key)} wins the trick, and ${sweepAfter(table, seat)}.`;
  const why = claim.kind === "sure" ? sureWords(who, claim) : outnumberWords(who, claim);
  const bid = bidWords(table);
  if (claim.outcome === "made") return `${why}: enough to make the${bid}.`;
  return `${why}: that sets ${teamOf(seat) === teamOf(table.seat) ? "your opponents'" : "your"}${bid}.`;
}

type SureClaim = Extract<LayDownClaim, { kind: "sure" }>;

/** "Your 6-4 trump is sure to take 11 points", or "Your double four wins this trick, and ... trump: 13 sure points". */
function sureWords(who: string, claim: SureClaim): string {
  const trumps = claim.keys.filter((t) => t !== claim.wins);
  const named = `${listed(trumps)} ${trumps.length > 1 ? "trumps" : "trump"}`;
  if (claim.wins === undefined)
    return `${who} ${named} ${trumps.length > 1 ? "are" : "is"} sure to take ${claim.points} points`;
  const their = who === "Your" ? "your" : "their";
  const more = trumps.length === 0 ? "" : ` and ${their} ${named} ${trumps.length > 1 ? "win more" : "wins another"}`;
  return `${who} ${tileWords(claim.wins)} wins this trick${more}: ${claim.points} sure points`;
}

/** "Your 4 trumps outnumber the 3 out of your sight, so a trick is sure". */
function outnumberWords(who: string, claim: Extract<LayDownClaim, { kind: "outnumber" }>): string {
  const tricks = claim.tricks === 1 ? "a trick is" : `${claim.tricks} tricks are`;
  return `${who} ${claim.keys.length} trumps outnumber the ${claim.against} anyone else can hold, so ${tricks} sure`;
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
