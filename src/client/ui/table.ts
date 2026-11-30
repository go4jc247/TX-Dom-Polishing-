// What the table shows, as plain data: the client's view of the game, plus the tiles shown face up when a hand ends.
// The host sends the view after a batch of events; to animate the batch, the table is stepped through each event in
// turn (step), and once the batch is played it is set to the view itself (fromView), which is always the truth.
//
// Events carry no hidden tiles, so stepping only moves what everyone saw: a played tile leaves its seat's hand, a won
// trick moves to its winner, a lay-down or a hand's end turns hands face up. A deal clears the table for the new hand,
// but its tiles are in no event: the stepped hand stays empty until the view the batch ends on brings it.

import type { GameId } from "../../engine/games.ts";
import { GAMES } from "../../engine/games.ts";
import type { PerSeat, PerTeam, Seat, Team } from "../../engine/seats.ts";
import { atSeat, nextSeat, teamOf } from "../../engine/seats.ts";
import type { Tile } from "../../engine/tiles.ts";
import { offersCall } from "../../engine/t42/play.ts";
import type { Action, BidEntry, GameEvent } from "../../engine/t42/state.ts";
import { NEW_HAND } from "../../engine/t42/state.ts";
import type { SeatView } from "../../engine/t42/view.ts";

/**
 * The seat's view plus what the table shows face up. A stepped table has no legal moves: the seat acts only on the
 * view the batch ends on, once it has been shown.
 */
export type Table = SeatView & {
  /** Each seat's tiles shown face up: a lay-down's hand, then every hand once the hand is over; null for hidden. */
  readonly shown: PerSeat<readonly Tile[] | null>;
  /** The hand was thrown in: everyone passed. */
  readonly thrownIn: boolean;
};

const NO_MOVES: readonly Action[] = [];

/** Nothing shown at any seat of the game's table. */
function noneShown(game: GameId): PerSeat<null> {
  return Array.from({ length: GAMES[game].seatRing.seats }, () => null);
}

/** The next seat to the left round the game's table, passing over `sittingOut`. */
function after(table: Table, seat: Seat, sittingOut: readonly Seat[] = []): Seat {
  return nextSeat(GAMES[table.game].seatRing, seat, sittingOut);
}

export function fromView(view: SeatView): Table {
  return {
    ...view,
    shown: view.result === null ? noneShown(view.game) : view.result.unplayed,
    thrownIn: view.phase === "handOver" && view.result === null,
  };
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

function played(table: Table, seat: Seat, tile: Tile): Table {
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
    turn: callPending ? seat : after(table, seat, table.sittingOut),
  };
}

/**
 * A bid or a pass. After every seat's the bidder chooses the contract; a contractSet event follows when there was only
 * one to choose, and a thrownIn when nobody bid.
 */
function bidOrPass(table: Table, entry: BidEntry): Table {
  const bids = [...table.bids, entry];
  const high = entry.bid === null ? table.high : entry;
  if (bids.length < GAMES[table.game].seatRing.seats) return { ...table, bids, high, turn: after(table, entry.seat) };
  if (high === null) return { ...table, bids, high };
  return { ...table, bids, high, phase: "contract", turn: high.seat };
}

function trickWon(table: Table, seat: Seat, points: number): Table {
  return {
    ...table,
    tricks: [...table.tricks, { plays: table.trick, winner: seat, points }],
    trick: [],
    points: withTeam(table.points, teamOf(seat), points),
    doubleCalled: false,
    turn: seat,
  };
}

type EventOf<K extends GameEvent["type"]> = Extract<GameEvent, { readonly type: K }>;

/** How each kind of event moves the table, one entry per kind (the type makes sure none is missing). */
const STEPS: { readonly [K in GameEvent["type"]]: (table: Table, event: EventOf<K>) => Table } = {
  dealt: (table, { handNo, dealer }) => ({
    ...table,
    phase: "bidding",
    handNo,
    dealer,
    turn: after(table, dealer),
    hand: [],
    handCounts: Array.from({ length: GAMES[table.game].seatRing.seats }, () => GAMES[table.game].handSize),
    shown: noneShown(table.game),
    thrownIn: false,
    ...NEW_HAND,
  }),
  bid: (table, { seat, bid }) => bidOrPass(table, { seat, bid }),
  passed: (table, { seat }) => bidOrPass(table, { seat, bid: null }),
  thrownIn: (table) => ({ ...table, phase: "handOver", thrownIn: true }),
  contractSet: (table, { seat, contract, sittingOut }) => ({
    ...table,
    phase: "play",
    contract,
    sittingOut,
    turn: seat,
  }),
  doubleCall: (table, { seat, call }) => ({
    ...table,
    callPending: false,
    doubleCalled: call,
    turn: after(table, seat, table.sittingOut),
  }),
  played: (table, { seat, tile }) => played(table, seat, tile),
  trickWon: (table, { seat, points }) => trickWon(table, seat, points),
  laidDown: (table, { seat, hand }) => ({ ...table, shown: withSeat(table.shown, seat, hand) }),
  handEnded: (table, { result }) => {
    const marks = withTeam(table.marks, result.team, result.marks);
    return { ...table, phase: "handOver", result, points: result.points, marks, shown: result.unplayed };
  },
  gameEnded: (table, { winner, marks }) => ({ ...table, phase: "gameOver", winner, marks }),
};

/** The table after one event, with no legal moves (see Table). */
export function step(table: Table, event: GameEvent): Table {
  const move = STEPS[event.type] as (table: Table, event: GameEvent) => Table;
  return { ...move(table, event), legal: NO_MOVES };
}
