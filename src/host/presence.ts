// Who is at a room's table right now: the connection at each seat, the players who dropped and still have time to come
// back, and how long the room has had nobody connected. The room decides what a lapsed grace period or a long-empty
// room means; this only keeps the connections and runs the timers.

import type { Seat } from "../engine/seats.ts";
import type { Pacing } from "./pacing.ts";
import type { Connection } from "./room.ts";
import type { Cancel, Timers } from "./sources.ts";

export interface PresenceEvents {
  /** The player in `seat` dropped (or was away when the room was loaded) and did not come back in time. */
  graceOver(seat: Seat): void;
  /** Nobody has been connected for the pacing's idle time. */
  idle(): void;
}

export class Presence {
  readonly #timers: Timers;
  readonly #pacing: Pacing;
  readonly #events: PresenceEvents;
  readonly #connections = new Map<Seat, Connection>();
  readonly #grace = new Map<Seat, Cancel>();
  #idle: Cancel | null = null;

  /**
   * Starts with nobody connected, as nobody has been since `emptySince` (a room loaded after a restart may have been
   * empty for a while), so the idle timer has what is left of the idle time from then. Never more than the idle time:
   * a clock set back can make `emptySince` look later than now.
   */
  constructor(timers: Timers, pacing: Pacing, events: PresenceEvents, emptySince: number) {
    this.#timers = timers;
    this.#pacing = pacing;
    this.#events = events;
    const left = emptySince + pacing.idleMs - timers.now();
    this.#watchIdle(Math.min(pacing.idleMs, Math.max(0, left)));
  }

  get count(): number {
    return this.#connections.size;
  }

  seatOf(conn: Connection): Seat | null {
    for (const [seat, c] of this.#connections) if (c === conn) return seat;
    return null;
  }

  connectionAt(seat: Seat): Connection | undefined {
    return this.#connections.get(seat);
  }

  connectedSeats(): ReadonlySet<Seat> {
    return new Set(this.#connections.keys());
  }

  entries(): IterableIterator<[Seat, Connection]> {
    return this.#connections.entries();
  }

  /** `conn` is now the seat's connection, and the seat's grace period ends. */
  attach(seat: Seat, conn: Connection): void {
    this.#connections.set(seat, conn);
    this.#endGrace(seat);
    this.#watchIdle();
  }

  /** The seat's player moved to the empty seat `to`, connection and all. */
  move(from: Seat, to: Seat, conn: Connection): void {
    this.#connections.delete(from);
    this.#connections.set(to, conn);
  }

  /** The seat's player is gone for good: no grace period. */
  forget(seat: Seat): void {
    this.#connections.delete(seat);
    this.#endGrace(seat);
    this.#watchIdle();
  }

  /** The seat's player is not connected (dropped, or away when the room was loaded) and has the grace period. */
  away(seat: Seat): void {
    this.#connections.delete(seat);
    this.#endGrace(seat);
    this.#grace.set(
      seat,
      this.#timers.after(this.#pacing.graceMs, () => {
        this.#grace.delete(seat);
        this.#events.graceOver(seat);
      }),
    );
    this.#watchIdle();
  }

  /** Cancels every timer and forgets every connection: the room has closed, or the server is stopping. */
  stop(): void {
    this.#connections.clear();
    for (const cancel of this.#grace.values()) cancel();
    this.#grace.clear();
    this.#idle?.();
    this.#idle = null;
  }

  #endGrace(seat: Seat): void {
    this.#grace.get(seat)?.();
    this.#grace.delete(seat);
  }

  /** Runs the idle timer while nobody is connected (for `ms` when it starts), and stops it when someone is. */
  #watchIdle(ms = this.#pacing.idleMs): void {
    if (this.#connections.size > 0) {
      this.#idle?.();
      this.#idle = null;
    } else if (this.#idle === null) {
      this.#idle = this.#timers.after(ms, () => {
        this.#idle = null;
        this.#events.idle();
      });
    }
  }
}
