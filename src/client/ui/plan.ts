// How an update is shown: one frame per event, each held long enough to follow, the last one being the view the host
// sent. The table steps through the events (table.ts), so every frame is something the seat really saw happen, and the
// last frame is the view itself, which carries the seat's legal moves: the player can act only once it is reached.
//
// A deal's tiles are in no event, but the seat's own new hand is known: the hand in the view, plus the tiles it played
// after the deal in the same update. A resume can bring more than one deal; it is caught up to the last one at once,
// since the hands dealt before it are no longer known.

import type { GameEvent } from "../../engine/t42/state.ts";
import type { SeatView } from "../../engine/t42/view.ts";
import type { PerTeam } from "../../engine/seats.ts";
import type { Tile } from "../../engine/tiles.ts";
import { byHighFirst } from "../../engine/tiles.ts";
import type { Change } from "../state/state.ts";
import type { Table } from "./table.ts";
import { fromView, step } from "./table.ts";

export interface Frame {
  readonly table: Table;
  /** The event this frame shows, or null for a view drawn as it is. */
  readonly event: GameEvent | null;
  /** How long the frame stays before the next one, in milliseconds. */
  readonly ms: number;
}

/** How long each kind of event stays on screen before the next frame. */
export const SHOW_MS: { readonly [K in GameEvent["type"]]: number } = {
  dealt: 900,
  bid: 500,
  passed: 500,
  thrownIn: 1200,
  contractSet: 600,
  doubleCall: 700,
  played: 350,
  trickWon: 500,
  laidDown: 1500,
  handEnded: 700,
  gameEnded: 0,
};

/** A full trick stays on the table this long before it is collected. */
export const FULL_TRICK_MS = 900;

/** The frames for an update: the events played out when it carries the game on, else the new view at once. */
export function plan(before: SeatView | null, change: Change, view: SeatView): readonly Frame[] {
  if (change.kind === "reset" || change.events.length === 0) return [{ table: fromView(view), event: null, ms: 0 }];
  return framesFor(before, change.events, view);
}

function framesFor(before: SeatView | null, events: readonly GameEvent[], view: SeatView): Frame[] {
  const lastDeal = events.findLastIndex((e) => e.type === "dealt");
  const shownFrom = events.findIndex((e) => e.type === "dealt") < lastDeal ? lastDeal : 0;
  let table = start(before, events, view);
  const frames = events.map((event, i) => {
    table = step(table, event);
    if (i === lastDeal) table = { ...table, hand: dealtHand(events.slice(i + 1), view) };
    if (i === events.length - 1) table = fromView(view);
    return { table, event, ms: showFor(event, events[i + 1]) };
  });
  return frames.slice(shownFrom);
}

function showFor(event: GameEvent, after: GameEvent | undefined): number {
  return event.type === "played" && after?.type === "trickWon" ? FULL_TRICK_MS : SHOW_MS[event.type];
}

/**
 * The table the events start from: the last view, or with none (the first deal of a game in this room), the new view
 * as it was before the events, which a deal clears but for the marks.
 */
function start(before: SeatView | null, events: readonly GameEvent[], view: SeatView): Table {
  if (before !== null) return fromView(before);
  if (events[0]?.type !== "dealt") throw new Error("an update with no view before it must start with a deal");
  const marks: PerTeam<number> = [...view.marks];
  for (const event of events) if (event.type === "handEnded") marks[event.result.team] -= event.result.marks;
  return { ...fromView(view), marks, winner: null };
}

/** The seat's hand as dealt: its hand now, plus what it has played since the deal. */
function dealtHand(since: readonly GameEvent[], view: SeatView): readonly Tile[] {
  const mine = since.flatMap((e) => (e.type === "played" && e.seat === view.seat ? [e.tile] : []));
  return [...view.hand, ...mine].sort(byHighFirst);
}
