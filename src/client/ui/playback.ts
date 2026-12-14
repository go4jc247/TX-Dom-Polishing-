// When each frame is shown. Frames wait in a queue and are shown one at a time: a frame stays for its own time, or as
// long as its moves take if that is longer. Only the last frame waiting carries moves the player may make, so the
// screen is told when a frame is the latest. When the queue falls behind (a burst of bot moves, a resume with a
// backlog), everything plays faster, up to MAX_SPEED; a page coming back from the background skips to the last frame.

import type { Later } from "../net/transport.ts";
import type { Frame } from "./plan.ts";
import { SET_MS } from "./set-alert.ts";

export interface Screen {
  /**
   * Draws a frame, moving things to it at `speed` times their usual pace, and returns how long the moves take.
   * `latest` says no frame waits behind it, so the player may act on it. `quiet`: it is catching up, so its moves
   * make no sound.
   */
  show(frame: Frame, speed: number, latest: boolean, quiet: boolean): number;
  /** The frame shown as the latest no longer is: newer frames wait behind it, so the player may not act on it. */
  outdated(): void;
}

/** More than this much waiting, in milliseconds, plays faster. */
export const CATCH_UP_MS = 2500;
export const MAX_SPEED = 4;
/** Catching up this many times faster than the game speed makes no sound: it would only clatter. */
export const QUIET_SPEED = 1.5;

export class Playback {
  readonly #screen: Screen;
  readonly #later: Later;
  readonly #queue: Frame[] = [];
  /** Cancels the wait before the next frame, while a frame is showing. */
  #cancel: (() => void) | null = null;
  /** The frame showing was shown as the latest and still is. */
  #latest = false;
  /** The slowest it plays, in times the usual pace: the player's game speed. */
  #pace = 1;

  constructor(screen: Screen, later: Later) {
    this.#screen = screen;
    this.#later = later;
  }

  /** The game speed, from the next frame on (ui/settings.ts paceOf); catching up never plays slower than it. */
  set pace(pace: number) {
    this.#pace = Math.min(MAX_SPEED, Math.max(1, pace));
  }

  /** Queues frames to show after those already waiting. */
  push(frames: readonly Frame[]): void {
    if (frames.length === 0) return;
    this.#queue.push(...frames);
    if (this.#cancel === null) this.#next();
    else if (this.#latest) {
      this.#latest = false;
      this.#screen.outdated();
    }
  }

  /** Shows the last frame waiting now, dropping the others. */
  skip(): void {
    const last = this.#queue.at(-1);
    if (last === undefined) return;
    this.#cancel?.();
    this.#queue.length = 0;
    this.#show(last, this.#pace);
  }

  /** Drops what waits and stops the frame showing: its way of playing has left the screen. */
  clear(): void {
    this.#cancel?.();
    this.#cancel = null;
    this.#queue.length = 0;
    this.#latest = false;
  }

  /** Nothing waits and nothing is moving. */
  get idle(): boolean {
    return this.#cancel === null;
  }

  #next(): void {
    const frame = this.#queue.shift();
    if (frame === undefined) {
      this.#cancel = null;
      return;
    }
    this.#show(frame, this.#speed(frame));
  }

  #show(frame: Frame, speed: number): void {
    this.#latest = this.#queue.length === 0;
    const moving = this.#screen.show(frame, speed, this.#latest, speed > this.#pace * QUIET_SPEED);
    this.#cancel = this.#later(Math.max(frame.ms / speed, moving), () => this.#next());
  }

  /**
   * How fast to play: faster the more is waiting, counting the frame about to show. The set alert's pause is not a
   * backlog: counted, it sped the play up and quietened the very alert it holds the table for (R-096).
   */
  #speed(frame: Frame): number {
    const held = (f: Frame): number => f.ms - (f.alert === undefined ? 0 : SET_MS);
    const waiting = this.#queue.reduce((sum, f) => sum + held(f), held(frame));
    return Math.min(MAX_SPEED, Math.max(this.#pace, waiting / CATCH_UP_MS));
  }
}
