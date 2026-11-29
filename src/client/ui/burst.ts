// The home screen's living sunburst (G1), John's design from his v14.13.3 (assets/js/living-burst.js on his main): a
// full circle of soft white slices of different widths, each slowly reaching out past the screen's edge and back to
// under half way, gently brightening and fading, the whole burst turning once every two minutes. Slices pointing down
// (about 4 to 8 o'clock) fade out, so the buttons under the logo stay clean. Each slice lights up quickly on one side
// and fades across its width, and softens toward its tip, like the older conic burst. This works out the wedges for a
// moment; screens/burst-view.ts paints them.

export interface Slice {
  /** Where it starts and how wide it is, in degrees clockwise from 12 o'clock. */
  readonly start: number;
  readonly width: number;
  /** Its brightest, as an opacity. */
  readonly alpha: number;
  /** Where across its width it is brightest, as a share of the width. */
  readonly rise: number;
  /** How fast it grows and shrinks, and how fast it brightens and fades, in radians a second; and where each starts. */
  readonly growSpeed: number;
  readonly growPhase: number;
  readonly glowSpeed: number;
  readonly glowPhase: number;
}

/** One painted wedge: from the centre out to `reach` pixels, between two angles in radians (canvas angles). */
export interface Wedge {
  readonly from: number;
  readonly to: number;
  readonly reach: number;
  readonly alpha: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

const TURN = Math.PI * 2;
/** One full turn of the burst, in seconds. */
const SPIN_SECONDS = 120;
/** Each slice is painted as this many wedges across its width, so its brightness can change across it. */
const STRIPS = 7;
/** Fainter wedges than this aren't painted. */
const FAINTEST = 0.004;
const RADIANS = Math.PI / 180;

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
function sliceWedges(slice: Slice, seconds: number, centre: Point, size: Point): Wedge[] {
  const spin = ((seconds * 360) / SPIN_SECONDS) % 360;
  const middle = slice.start + slice.width / 2 + spin;
  const fade = downFade(middle);
  if (fade < 0.02) return [];
  const grow = 0.5 + 0.5 * Math.sin(seconds * slice.growSpeed + slice.growPhase);
  const reach = toEdge(centre, size, middle) * (0.4 + grow * 0.95);
  const alpha = slice.alpha * (0.7 + 0.3 * Math.sin(seconds * slice.glowSpeed + slice.glowPhase)) * fade;
  const wedges: Wedge[] = [];
  for (let k = 0; k < STRIPS; k += 1) {
    const mid = (k + 0.5) / STRIPS;
    const profile = mid < slice.rise ? mid / slice.rise : 1 - (mid - slice.rise) / (1 - slice.rise);
    const strip = alpha * Math.max(0, profile);
    if (strip < FAINTEST) continue;
    const at = (share: number): number => (slice.start + spin + slice.width * share - 90) * RADIANS;
    // The tiny overlap closes the hairline gap antialiasing leaves between neighbouring wedges.
    wedges.push({ from: at(k / STRIPS), to: at((k + 1) / STRIPS) + 0.002, reach, alpha: strip });
  }
  return wedges;
}

/** Every wedge to paint at `seconds` after the burst started. */
export function wedgesAt(slices: readonly Slice[], seconds: number, centre: Point, size: Point): Wedge[] {
  return slices.flatMap((slice) => sliceWedges(slice, seconds, centre, size));
}
