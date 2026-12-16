// What the table shows, as plain data: the client's view of the game, plus the tiles shown face up when a hand ends.
// The host sends the view after a batch of events; to animate the batch, the table is stepped through each event in
// turn (step), and once the batch is played it is set to the view itself (fromView), which is always the truth.
//
// Events carry no hidden tiles, so stepping only moves what everyone saw: a played tile leaves its seat's hand, a won
// trick moves to its winner, a lay-down or a hand's end turns hands face up, Texas Moon's widow turns face up. A deal
// clears the table for the new hand, but its tiles are in no event: the stepped hand stays empty until the view the
// batch ends on brings it. Each game steps by its own table of events: the partnership games' and Texas Moon's.

import type { GameEvent, GameId, SeatView } from "../../engine/games.ts";
import { GAMES } from "../../engine/games.ts";
import type { PerSeat, PerTeam, Seat, Team } from "../../engine/seats.ts";
import { atSeat, nextSeat, teamOf } from "../../engine/seats.ts";
import type { Tile } from "../../engine/tiles.ts";
import type { LayDownClaim } from "../../engine/core/laydown.ts";
import { byHighFirst } from "../../engine/tiles.ts";
import { offersCall } from "../../engine/t42/play.ts";
import type { GameEvent as PartnershipEvent } from "../../engine/t42/state.ts";
import { NEW_HAND } from "../../engine/t42/state.ts";
import type { SeatView as PartnershipView } from "../../engine/t42/view.ts";
import type { MoonEvent } from "../../engine/moon/state.ts";
import { NEW_MOON_HAND } from "../../engine/moon/state.ts";
import type { MoonView } from "../../engine/moon/view.ts";
import type { Tried } from "./try-trump.ts";

/** What the table shows beyond the seat's view. */
interface Shown {
  /** Each seat's tiles shown face up: a lay-down's hand, then every hand once the hand is over; null for hidden. */
  readonly shown: PerSeat<readonly Tile[] | null>;
  /** The hand was thrown in: everyone passed. */
  readonly thrownIn: boolean;
  /** The tiles a hand laid down rests on, while it is shown (John): they flip, grow and shake; else none. */
  readonly claimed: readonly Tile[];
  /** The order you dragged your tiles into (hand-order.ts); absent, they lie sorted. Only the game screen sets it. */
  readonly arranged?: readonly Tile[];
  /** The tiles you turned end for end with a long press (R-055, hand-order.ts). Only the game screen sets it. */
  readonly turned?: readonly Tile[];
  /** The trump you are trying before trump is named (R-106, try-trump.ts). Only the game screen sets it. */
  readonly tried?: Tried;
  /** Texas Moon: the widow spot holds a tile you swiped down from your hand, not yet confirmed. Only the game screen. */
  readonly traded?: boolean;
}

/** How you arranged your tiles: the order you dragged them into (null: sorted) and the tiles you turned. */
export interface Arrangement {
  readonly order: readonly Tile[] | null;
  readonly turned: readonly Tile[];
  /** The trump being tried until trump is named (R-106); absent or null, none. */
  readonly tried?: Tried | null;
}

export type PartnershipTable = PartnershipView & Shown;
export type MoonTable = MoonView & Shown;

/**
 * The seat's view plus what the table shows face up. A stepped table has no legal moves: the seat acts only on the
 * view the batch ends on, once it has been shown.
 */
export type Table = PartnershipTable | MoonTable;

/** Nothing shown at any seat of the game's table. */
function noneShown(game: GameId): PerSeat<null> {
  return Array.from({ length: GAMES[game].seatRing.seats }, () => null);
}

/** The seats sitting out the hand: a Nello's, none in Texas Moon. */
export function sittingOutOf(table: Table): readonly Seat[] {
  return table.game === "moon" ? [] : table.sittingOut;
}

/** The next seat to the left round the game's table, passing over `sittingOut`. */
function after(table: Table, seat: Seat, sittingOut: readonly Seat[] = []): Seat {
  return nextSeat(GAMES[table.game].seatRing, seat, sittingOut);
}

export function fromView(view: PartnershipView): PartnershipTable;
export function fromView(view: MoonView): MoonTable;
export function fromView(view: SeatView): Table;
export function fromView(view: SeatView): Table {
  return {
    ...view,
    shown: view.result === null ? noneShown(view.game) : view.result.unplayed,
    thrownIn: view.phase === "handOver" && view.result === null,
    claimed:
      view.result !== null && "claim" in view.result && view.result.claim !== undefined
        ? claimedTiles(view.result.claim)
        : [],
  };
}

/** The tiles a lay-down's claim rests on. */
export function claimedTiles(claim: LayDownClaim): readonly Tile[] {
  return claim.keys;
}

function withSeat<T>(values: PerSeat<T>, seat: Seat, value: T): PerSeat<T> {
  return values.map((old, at) => (at === seat ? value : old));
}

function withTeam(values: PerTeam<number>, team: Team, add: number): PerTeam<number> {
  const copy: PerTeam<number> = [...values];
  copy[team] += add;
  return copy;
}

/** A lead that offers Call for the Double: the leader keeps the turn to decide. */
function leadOffersCall(table: Table, tile: Tile): boolean {
  return (
    table.trick.length === 0 &&
    table.contract !== null &&
    offersCall(table.options, table.contract, table.tricks.length, tile)
  );
}

function played<T extends Table>(table: T, seat: Seat, tile: Tile): T {
  const fromHand = seat === table.seat;
  const callPending = leadOffersCall(table, tile);
  const shown = atSeat(table.shown, seat);
  return {
    ...table,
    hand: fromHand ? table.hand.filter((t) => t !== tile) : table.hand,
    handCounts: withSeat(table.handCounts, seat, atSeat(table.handCounts, seat) - 1),
    shown:
      shown === null
        ? table.shown
        : withSeat(
            table.shown,
            seat,
            shown.filter((t) => t !== tile),
          ),
    trick: [...table.trick, { seat, tile }],
    callPending,
    turn: callPending ? seat : after(table, seat, sittingOutOf(table)),
  };
}

/** A new deal: every seat holds a full hand, face down but yours, which the view the batch ends on brings. */
function dealt<T extends Table>(table: T, handNo: number, dealer: Seat): T {
  const rules = GAMES[table.game];
  return {
    ...table,
    phase: "bidding",
    handNo,
    dealer,
    turn: after(table, dealer),
    hand: [],
    handCounts: Array.from({ length: rules.seatRing.seats }, () => rules.handSize),
    shown: noneShown(table.game),
    thrownIn: false,
    claimed: [],
  };
}

function doubleCall<T extends Table>(table: T, seat: Seat, call: boolean): T {
  return { ...table, callPending: false, doubleCalled: call, turn: after(table, seat, sittingOutOf(table)) };
}

/** A trick taken: it goes to the tricks taken, and its winner leads the next. */
function taken<T extends Table>(table: T, seat: Seat, points: number): T {
  return {
    ...table,
    tricks: [...table.tricks, { plays: table.trick, winner: seat, points }],
    trick: [],
    doubleCalled: false,
    turn: seat,
  };
}

/**
 * A bid or a pass, in the game's own bids. After every seat's, or a Texas Moon shoot (which ends the auction), the
 * bidder goes on to `then`: the contract, or in Texas Moon the widow (a contractSet event follows when there was only
 * one contract to choose); a thrownIn follows when nobody bid.
 */
function bidOrPass<T extends Table>(table: T, entry: T["bids"][number], then: "contract" | "widow"): T {
  const bids = [...table.bids, entry];
  const high = entry.bid === null ? table.high : entry;
  const shoot = entry.bid !== null && "shoot" in entry.bid && entry.bid.shoot;
  if (bids.length < GAMES[table.game].seatRing.seats && !shoot)
    return { ...table, bids, high, turn: after(table, entry.seat) };
  if (high === null) return { ...table, bids, high };
  return { ...table, bids, high, phase: then, turn: high.seat };
}

type EventOf<E extends { readonly type: string }, K extends E["type"]> = Extract<E, { readonly type: K }>;
type Steps<T extends Table, E extends GameEvent> = { readonly [K in E["type"]]: (table: T, event: EventOf<E, K>) => T };

/** How each kind of event moves a partnership game's table, one entry per kind (the type makes sure none is missing). */
const STEPS: Steps<PartnershipTable, PartnershipEvent> = {
  dealt: (table, { handNo, dealer }) => ({
    ...dealt(table, handNo, dealer),
    ...NEW_HAND,
    // The first hand of a game (the room's next game, in the same run of events) starts both teams from nothing.
    ...(handNo === 1 ? { marks: [0, 0] as const, winner: null } : {}),
  }),
  bid: (table, { seat, bid }) => bidOrPass(table, { seat, bid }, "contract"),
  passed: (table, { seat }) => bidOrPass(table, { seat, bid: null }, "contract"),
  thrownIn: (table) => ({ ...table, phase: "handOver", thrownIn: true }),
  contractSet: (table, { seat, contract, sittingOut }) => ({
    ...table,
    phase: "play",
    contract,
    sittingOut,
    turn: seat,
  }),
  doubleCall: (table, { seat, call }) => doubleCall(table, seat, call),
  played: (table, { seat, tile }) => played(table, seat, tile),
  trickWon: (table, { seat, points }) => ({
    ...taken(table, seat, points),
    points: withTeam(table.points, teamOf(seat), points),
  }),
  laidDown: (table, { seat, hand, claim }) => ({
    ...table,
    shown: withSeat(table.shown, seat, hand),
    claimed: claim === undefined ? [] : claimedTiles(claim),
  }),
  handEnded: (table, { result }) => {
    const marks = withTeam(table.marks, result.team, result.marks);
    return { ...table, phase: "handOver", result, points: result.points, marks, shown: result.unplayed };
  },
  gameEnded: (table, { winner, marks }) => ({ ...table, phase: "gameOver", winner, marks }),
};

/**
 * The widow spot turned face up, its tile out of play, and the bidder names trump. The bidder who traded a tile for
 * the widow holds the widow's tile now; nobody else ever saw it.
 */
function widowShown(table: MoonTable, event: EventOf<MoonEvent, "widowShown">): MoonTable {
  const { seat, swapped, shown } = event;
  const taken = table.widow;
  const traded = swapped && seat === table.seat && taken !== null;
  const hand = traded ? [...table.hand.filter((t) => t !== shown), taken].sort(byHighFirst) : table.hand;
  return { ...table, phase: "contract", widowShown: true, widow: shown, hand, turn: seat };
}

/** How each kind of event moves a Texas Moon table. */
const MOON_STEPS: Steps<MoonTable, MoonEvent> = {
  dealt: (table, { handNo, dealer }) => ({
    ...dealt(table, handNo, dealer),
    ...NEW_MOON_HAND,
    widow: null,
    // The first hand of a game (the room's next game, in the same run of events) starts everyone from nothing.
    ...(handNo === 1 ? { scores: table.scores.map(() => 0), winner: null } : {}),
  }),
  bid: (table, { seat, bid }) => bidOrPass(table, { seat, bid }, "widow"),
  passed: (table, { seat }) => bidOrPass(table, { seat, bid: null }, "widow"),

  thrownIn: (table) => ({ ...table, phase: "handOver", thrownIn: true }),
  widowShown,
  contractSet: (table, { seat, contract }) => ({ ...table, phase: "play", contract, turn: seat }),
  doubleCall: (table, { seat, call }) => doubleCall(table, seat, call),
  played: (table, { seat, tile }) => played(table, seat, tile),
  trickWon: (table, { seat, points }) => taken(table, seat, points),
  laidDown: (table, { seat, hand }) => ({ ...table, shown: withSeat(table.shown, seat, hand) }),
  handEnded: (table, { result }) => ({
    ...table,
    phase: "handOver",
    result,
    scores: table.scores.map((score, seat) => score + (result.scored[seat] ?? 0)),
    shown: result.unplayed,
  }),
  gameEnded: (table, { winner, scores }) => ({ ...table, phase: "gameOver", winner, scores }),
};

/**
 * Texas Moon's bid winner's table with `tile` traded for the widow, as it is shown while they choose, before the
 * trade is sent. The table itself when there is no such trade to show: no tile, or one the table offers no trade of.
 */
export function withTrade(table: Table, tile: Tile | null): Table {
  if (tile === null || table.game !== "moon" || table.widow === null) return table;
  if (!table.legal.some((a) => a.type === "swap" && a.tile === tile)) return table;
  const hand = [...table.hand.filter((t) => t !== tile), table.widow].sort(byHighFirst);
  return { ...table, hand, widow: tile, traded: true };
}

/** The table with your tiles arranged as you chose, or as it is with nothing chosen (null). */
export function withArranged(table: Table, chosen: Arrangement | null): Table {
  if (chosen === null) return table;
  const tried = table.contract === null ? (chosen.tried ?? null) : null;
  return {
    ...table,
    ...(chosen.order === null ? {} : { arranged: chosen.order }),
    ...(tried === null ? {} : { tried }),
    turned: chosen.turned,
  };
}

/**
 * What a swipe up on the tile keyed `key` makes of the trade the bid winner is choosing: that tile traded for the
 * widow, the trade taken back (null) when it is the widow's own tile, or undefined when the swipe trades nothing.
 */
export function swipeTrade(table: Table, key: string): Tile | null | undefined {
  if (table.game !== "moon" || table.widow === null) return undefined;
  if (key === table.widow) return table.legal.some((a) => a.type === "swap") ? null : undefined;
  const tile = table.hand.find((t) => t === key);
  return tile !== undefined && withTrade(table, tile) !== table ? tile : undefined;
}

/** The table after one event, with no legal moves (see Table). */
export function step(table: Table, event: GameEvent): Table {
  if (table.game === "moon") {
    const move = MOON_STEPS[event.type as MoonEvent["type"]] as (table: MoonTable, event: GameEvent) => MoonTable;
    return { ...move(table, event), legal: [] };
  }
  const move = STEPS[event.type as PartnershipEvent["type"]] as (
    table: PartnershipTable,
    event: GameEvent,
  ) => PartnershipTable;
  return { ...move(table, event), legal: [] };
}
