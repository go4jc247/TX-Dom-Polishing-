// When the table is laid out again (R-014): whenever the screen's size or its safe-area insets change, by whatever
// means. On iOS neither settles when the event that announces a change fires: after a rotation the size, and then
// env(safe-area-inset-*), can still change for some frames, and a turn from one side to the other changes the insets
// with no resize at all. So any sign of a change starts a watch that reads the screen once a frame until the reading
// has held still for STILL_FRAMES frames, and every reading that differs from the one the table was laid out for lays
// it out again. Pure: game-screen.ts reads the screen and wires the signals.

import type { Insets } from "./layout/frame.ts";

/** What the table is laid out for: the screen's size and its safe-area insets. */
export interface Reading {
  readonly w: number;
  readonly h: number;
  readonly insets: Insets;
}

/** How many frames in a row a reading must hold before the watch stops: half a second at 60 frames a second. */
export const STILL_FRAMES = 30;

export function sameReading(a: Reading | null, b: Reading): boolean {
  if (a === null) return false;
  const i = a.insets;
  const j = b.insets;
  return (
    a.w === b.w && a.h === b.h && i.top === j.top && i.right === j.right && i.bottom === j.bottom && i.left === j.left
  );
}

/** One frame's verdict: lay the table out for this reading; the readings have held still, so stop reading. */
export interface Verdict {
  readonly relayout: boolean;
  readonly done: boolean;
}

export class ScreenWatch {
  /** The reading the table is laid out for. */
  #laidOut: Reading | null = null;
  /** The last frame's reading, and how many frames in a row it has held. */
  #last: Reading | null = null;
  #still = 0;

  /** Something said the screen may have changed: the readings must hold still afresh before the watch stops. */
  poke(): void {
    this.#still = 0;
  }

  frame(reading: Reading): Verdict {
    this.#still = sameReading(this.#last, reading) ? this.#still + 1 : 0;
    this.#last = reading;
    const relayout = !sameReading(this.#laidOut, reading);
    if (relayout) this.#laidOut = reading;
    return { relayout, done: this.#still >= STILL_FRAMES };
  }
}
