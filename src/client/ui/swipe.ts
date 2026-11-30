// Swipe down to close a sheet (R-030, MW-017), as plain rules: when a press becomes the swipe, where the sheet sits
// under the finger, how fast the finger is moving, and what letting go does. Scrolling a list never closes its sheet
// (UI-036): a press in a list is the swipe only when the list is at its top and the finger goes down. The release
// carries on at the finger's speed (UI-025). screens/sheet-swipe.ts puts these rules on the page.

/** Movement under this (px) is still a tap; past it the press is either the swipe or something else's. */
export const SWIPE_SLOP_PX = 8;
/** Letting go while moving down at least this fast (px/ms) closes the sheet, however short the drag. */
export const FLICK_PX_PER_MS = 0.5;
/** A slow release closes the sheet once it is dragged this far down, or this share of its height when that is less. */
export const CLOSE_DISTANCE_PX = 100;
export const CLOSE_SHARE = 0.4;
/** The most an upward drag lifts the sheet: the further the finger goes, the more it resists. */
export const LIFT_LIMIT_PX = 24;
/** Only the finger's movement this recent (ms) counts toward its speed at release. */
export const SPEED_WINDOW_MS = 100;
/** A release glides for 120 to 300 ms (UI-025), 1 ms per px of the way left when the finger was still. */
export const MIN_GLIDE_MS = 120;
export const MAX_GLIDE_MS = 300;
/** M3 standard easing, the curve of a glide from rest; a moving finger raises its start to the finger's speed. */
const GLIDE_X1 = 0.4;
export const STANDARD_EASING = "cubic-bezier(0.4, 0, 0.2, 1)";

/**
 * Where a press began: on a control that drags itself (a slider, a text field), in a list scrolled down from its top,
 * in a list at its top, or on a part of the sheet that doesn't scroll.
 */
export type PressPlace = "control" | "scrolled" | "listTop" | "still";

/** Who a press belongs to so far: not decided yet, the swipe, or whatever it began on (a list, a control). */
export type PressOwner = "undecided" | "swipe" | "other";

/** Who owns a press that began at `place` and has moved by (dx, dy), down positive. */
export function claimPress(place: PressPlace, dx: number, dy: number): PressOwner {
  if (place === "control" || place === "scrolled") return "other";
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_SLOP_PX) return "undecided";
  if (Math.abs(dx) > Math.abs(dy)) return "other";
  return place === "still" || dy > 0 ? "swipe" : "other";
}

/**
 * The page must not scroll under a press that may still become the swipe: a part that doesn't scroll has nothing to
 * scroll anyway, and a list at its top can't scroll further up. A list at its top is held only while the finger goes
 * down: a move across or still might yet scroll it, and some browsers drop a press's scrolling once a move is cancelled.
 */
export function holdsScroll(place: PressPlace, dy: number): boolean {
  return place === "still" || (place === "listTop" && dy > 0);
}

/** Where the sheet sits for a finger moved `dy` down since the press: with the finger going down, resisting up. */
export function followOffset(dy: number): number {
  if (dy >= 0) return dy;
  const lift = -dy;
  return -(LIFT_LIMIT_PX * lift) / (lift + LIFT_LIMIT_PX);
}

/** The scrim's opacity with the sheet `offset` px down: it fades as the sheet travels out. */
export function scrimOpacity(offset: number, height: number): number {
  if (height <= 0) return 0;
  return Math.min(1, Math.max(0, 1 - Math.max(0, offset) / height));
}

/** The finger's recent positions, for its speed when it lets go. */
export class FingerTrack {
  #samples: { readonly y: number; readonly time: number }[] = [];

  add(y: number, time: number): void {
    this.#samples.push({ y, time });
    const since = time - SPEED_WINDOW_MS;
    this.#samples = this.#samples.filter((sample) => sample.time >= since);
  }

  /**
   * Its speed in px/ms over the moments before `now`, down positive; 0 with too little to tell, as when it has held
   * still that long (a held finger sends no moves).
   */
  speed(now: number): number {
    const recent = this.#samples.filter((sample) => sample.time >= now - SPEED_WINDOW_MS);
    const first = recent[0];
    const last = recent.at(-1);
    if (first === undefined || last === undefined || last.time <= first.time) return 0;
    return (last.y - first.y) / (last.time - first.time);
  }
}

/** A sheet let go `offset` px down with the finger moving at `speed` (px/ms, down positive): does it close? */
export function closesOnRelease(offset: number, speed: number, height: number): boolean {
  if (offset <= 0) return false;
  if (speed >= FLICK_PX_PER_MS) return true;
  if (speed <= -FLICK_PX_PER_MS) return false;
  return offset >= Math.min(CLOSE_DISTANCE_PX, CLOSE_SHARE * height);
}

/** A glide's length and curve. */
export interface Glide {
  readonly durationMs: number;
  readonly easing: string;
}

/**
 * The glide over `distance` px that starts at `speed` px/ms toward its end: the finger's speed carried on, never a
 * restart from rest (UI-025). From rest it is M3 standard; a slow finger speeds up from its own speed.
 */
export function glide(distance: number, speed: number): Glide {
  const restMs = Math.min(MAX_GLIDE_MS, Math.max(MIN_GLIDE_MS, distance));
  if (distance <= 0 || speed <= 0) return { durationMs: restMs, easing: STANDARD_EASING };
  // A cubic-bezier starts at slope y1 / x1; y1 can reach 1, so the start is at most 1 / x1 times the mean speed.
  const durationMs = Math.min(restMs, Math.max(MIN_GLIDE_MS, distance / (speed * GLIDE_X1)));
  const y1 = Math.min(1, (GLIDE_X1 * speed * durationMs) / distance);
  return { durationMs, easing: `cubic-bezier(${GLIDE_X1}, ${y1.toFixed(3)}, 0.2, 1)` };
}

/** What letting go does: close the sheet or put it back, from where it is to `to`, gliding so. */
export interface Release extends Glide {
  readonly close: boolean;
  readonly to: number;
}

export function release(offset: number, speed: number, height: number): Release {
  const close = closesOnRelease(offset, speed, height);
  const to = close ? height : 0;
  return { close, to, ...glide(Math.abs(to - offset), speedToward(offset, speed, close)) };
}

/** The finger's speed toward where the sheet glides to. */
function speedToward(offset: number, speed: number, close: boolean): number {
  // A sheet lifted by the resisting upward drag returns from rest: the finger moved further than it did.
  if (offset <= 0) return 0;
  return close ? speed : -speed;
}
