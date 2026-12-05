// The home screen's living sunburst (G1), John's design from his v14.13.3 (assets/js/living-burst.js on his main): a
// full circle of soft white slices of different widths, the whole burst turning once every two minutes. John's calmer
// version: every slice mostly reaches out past the screen's edge at full strength; now and then one, at its own random
// pace, eases back to about three quarters of the way and fades a little, then returns, so at any moment only a few
// are pulled back and none ever shrinks away. About a third at a time also breathe very slowly, dimming slightly and
// brightening again, so the whole burst feels alive without visibly moving. Slices pointing down (about 4 to 8
// o'clock) fade out, so the buttons under the logo stay clean. Each slice brightens smoothly from one edge to its
// brightest and fades smoothly to the other, with no steps (John: like a true sunburst, blending, not stairs), and
// softens toward its tip. This works out the wedges for a moment; screens/burst-view.ts paints them.

export interface Slice {
  /** Where it starts and how wide it is, in degrees clockwise from 12 o'clock. */
  readonly start: number;
  readonly width: number;
  /** Its brightest, as an opacity. */
  readonly alpha: number;
  /** Where across its width it is brightest, as a share of the width. */
  readonly rise: number;
  /** How often its dips come round, and how long its slow breaths take, in radians a second; and their phases. */
  readonly growSpeed: number;
  readonly growPhase: number;
  readonly glowSpeed: number;
  readonly glowPhase: number;
}

/**
 * One painted wedge, a whole slice: from the centre out to `reach` pixels, between two angles in radians (canvas
 * angles), at its brightest `alpha` where `rise` (a share of the way across) says, shading smoothly to nothing at both
 * edges (profileAt).
 */
export interface Wedge {
  readonly from: number;
  readonly to: number;
  readonly reach: number;
  readonly alpha: number;
  readonly rise: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

const TURN = Math.PI * 2;
/** One full turn of the burst, in seconds. */
const SPIN_SECONDS = 120;
/** Fainter wedges than this aren't painted. */
const FAINTEST = 0.004;
const RADIANS = Math.PI / 180;
/** A slice at full stretch reaches this far past the screen's edge in its direction, as a share of the way there. */
const FULL_REACH = 1.15;
/** At the bottom of a dip a slice reaches this share of its full stretch, and keeps this share of its brightness. */
const DIP_REACH = 0.75;
const DIP_ALPHA = 0.65;
/** A dip, from leaving full stretch to being back, takes between these many seconds (John: slow, 5 to 8 s). */
const DIP_SHORTEST = 5;
const DIP_LONGEST = 8;
/** Each slice dips once every this many of its old grow-and-shrink waves, so only a few dip at a time. */
const DIP_SPACING = 4;

/** A slice's slow breathing: a fade down and back up takes from 10 to 16 s, about 30% of the time. */
const BREATH_SHORTEST = 10;
const BREATH_LONGEST = 16;
const BREATH_SHARE = 0.3;
/** At the bottom of a breath a slice keeps from 90% down to 80% of its brightness, by the slice. */
const BREATH_LEAST = 0.8;
const BREATH_MOST = 0.9;

/** Bursting out as home takes over from the loading screen: each slice grows from the centre over this long... */
const BURST_IN_SECONDS = 1.1;
/** ...starting up to this much later than the first, by the slice, so they burst out unevenly. */
const BURST_IN_SPREAD = 0.35;

/** The slices for a seed: the same seed always gives the same burst (John's home screen uses 7). */
export function slicesFor(seed: number): Slice[] {
  let state = seed;
  const random = (): number => {
    state = (state * 9301 + 49297) % 233280;
    return state / 233280;
  };
  const slices: Slice[] = [];
  let angle = 0;
  while (angle < 354) {
    const width = 6 + random() * 9;
    const gap = 4 + random() * 10;
    if (angle + width > 360) break;
    slices.push({
      start: angle,
      width,
      alpha: 0.09 + random() * 0.24,
      rise: 0.08 + random() * 0.22,
      growSpeed: TURN / (7 + random() * 11),
      growPhase: random() * TURN,
      glowSpeed: TURN / (5 + random() * 9),
      glowPhase: random() * TURN,
    });
    angle += width + gap;
  }
  return slices;
}

/** How much of a slice shows at a screen angle (degrees clockwise from 12 o'clock): least at 6 o'clock. */
export function downFade(degrees: number): number {
  const angle = ((degrees % 360) + 360) % 360;
  const from = 115;
  const to = 245;
  if (angle <= from || angle >= to) return 1;
  const half = (to - from) / 2;
  const off = Math.abs(angle - (from + half)) / half;
  return 0.08 + 0.92 * (0.5 - 0.5 * Math.cos(Math.PI * off));
}

/** How long a slice's dips take, in seconds: from 5 to 8, set by the slice's own phase so each has its own pace. */
export function dipSeconds(slice: Slice): number {
  return DIP_SHORTEST + (DIP_LONGEST - DIP_SHORTEST) * (slice.glowPhase / TURN);
}

/**
 * How far into a dip a slice is at `seconds`: 0 at full stretch (most of the time), 1 at the bottom of a dip. Once a
 * cycle of its own length, each slice eases smoothly back and returns over dipSeconds; the cycles have different
 * lengths and starts, so the dips come at different moments and only a few overlap.
 */
export function dipAt(slice: Slice, seconds: number): number {
  const cycle = (DIP_SPACING * TURN) / slice.growSpeed;
  const into = (((seconds + (slice.growPhase / TURN) * cycle) % cycle) + cycle) % cycle;
  const length = dipSeconds(slice);
  return into >= length ? 0 : 0.5 - 0.5 * Math.cos((TURN * into) / length);
}

/**
 * How bright a slice is from its slow breathing at `seconds`, as a share of its full brightness: 1 most of the time,
 * and about 30% of the time easing down to between 90% and 80% (by the slice) and back up, over 10 to 16 s. Slow
 * and slight, so the burst feels alive and large rather than busy.
 */
export function breathAt(slice: Slice, seconds: number): number {
  const glowPeriod = TURN / slice.glowSpeed; // 5 to 14 s, from the slice's seed
  const length = BREATH_SHORTEST + ((BREATH_LONGEST - BREATH_SHORTEST) * (glowPeriod - 5)) / 9;
  const cycle = length / BREATH_SHARE;
  const into = (((seconds + (slice.start / 360) * cycle) % cycle) + cycle) % cycle;
  if (into >= length) return 1;
  const least = BREATH_MOST - ((BREATH_MOST - BREATH_LEAST) * (slice.rise - 0.08)) / 0.22;
  return 1 - (1 - least) * (0.5 - 0.5 * Math.cos((TURN * into) / length));
}

/**
 * How far out a slice has grown `since` seconds after the burst starts coming in: from nothing at the centre to its
 * full reach, fast at first and settling, each slice starting a little apart (John, 2026-12-04). Infinity: grown.
 */
export function grownAt(slice: Slice, since: number): number {
  const start = BURST_IN_SPREAD * (slice.growPhase / TURN);
  const t = Math.min(1, Math.max(0, (since - start) / BURST_IN_SECONDS));
  return 1 - (1 - t) ** 3;
}

/**
 * How bright a slice is across its width, as a share of its brightest: 0 at both edges, 1 at `rise` (a share of the
 * way across), easing in and out smoothly on both sides so neighbouring shades blend with no visible step.
 */
export function profileAt(rise: number, share: number): number {
  if (share <= 0 || share >= 1) return 0;
  const t = share < rise ? share / rise : (1 - share) / (1 - rise);
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

/** How far it is from the centre to the box's edge, going in a direction (degrees clockwise from 12 o'clock). */
function toEdge(centre: Point, size: Point, degrees: number): number {
  const dir = (degrees - 90) * RADIANS;
  const ux = Math.cos(dir);
  const uy = Math.sin(dir);
  const across = ux > 0 ? (size.x - centre.x) / ux : ux < 0 ? -centre.x / ux : Infinity;
  const down = uy > 0 ? (size.y - centre.y) / uy : uy < 0 ? -centre.y / uy : Infinity;
  const far = Math.max(
    Math.hypot(centre.x, centre.y),
    Math.hypot(size.x - centre.x, centre.y),
    Math.hypot(centre.x, size.y - centre.y),
    Math.hypot(size.x - centre.x, size.y - centre.y),
  );
  return Math.max(40, Math.min(across, down, far));
}

/** A slice's wedges at `seconds`, for a burst centred at `centre` in a box of `size`. */
function sliceWedges(slice: Slice, seconds: number, centre: Point, size: Point, since: number): Wedge[] {
  const spin = ((seconds * 360) / SPIN_SECONDS) % 360;
  const middle = slice.start + slice.width / 2 + spin;
  const fade = downFade(middle);
  if (fade < 0.02) return [];
  const dip = dipAt(slice, seconds);
  const reach = toEdge(centre, size, middle) * FULL_REACH * (1 - (1 - DIP_REACH) * dip) * grownAt(slice, since);
  if (reach < 1) return [];
  const alpha = slice.alpha * breathAt(slice, seconds) * (1 - (1 - DIP_ALPHA) * dip) * fade;
  if (alpha < FAINTEST) return [];
  const from = (slice.start + spin - 90) * RADIANS;
  return [{ from, to: from + slice.width * RADIANS, reach, alpha, rise: slice.rise }];
}

/** Every wedge to paint at `seconds` after the burst started, `since` seconds after it began bursting out (grownAt). */
export function wedgesAt(
  slices: readonly Slice[],
  seconds: number,
  centre: Point,
  size: Point,
  since = Infinity,
): Wedge[] {
  return slices.flatMap((slice) => sliceWedges(slice, seconds, centre, size, since));
}
