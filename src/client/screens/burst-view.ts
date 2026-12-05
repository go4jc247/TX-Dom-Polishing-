// Paints the home screen's living sunburst (ui/burst.ts works out its wedges) on one canvas behind the home screen,
// centred on the logo. It runs only while the home screen shows, at about 30 frames a second; with reduced motion it
// is one still picture, painted again only when the screen changes size.

import type { Point, Slice, Wedge } from "../ui/burst.ts";
import { profileAt, slicesFor, wedgesAt } from "../ui/burst.ts";
import { el, reducedMotion } from "./dom.ts";

/** John's seed for the home screen's burst. */
const SEED = 7;
/** At most this often, in milliseconds: about 30 frames a second is plenty for a slow burst. */
const FRAME_MS = 33;
/**
 * Painted at one canvas pixel per CSS pixel and scaled up: the glow is soft, so a denser canvas shows nothing more, and
 * at a phone's 2-3x it kept the main thread busy painting, so the burst stuttered and taps waited (R-044).
 */
const MAX_DPR = 1;
/**
 * At most about a phone screen's worth of canvas pixels: the paint's cost grows with them, and a desktop window has
 * several times a phone's, so there it painted for most of every frame and stuttered (R-044). Bigger screens get a
 * smaller canvas stretched to fill, which the soft glow hides.
 */
const MAX_PIXELS = 390 * 844;
/** Colour stops across a wedge's width: enough that its smooth shading shows no steps. */
const SHADES = 16;

export class BurstView {
  readonly canvas = el("canvas", "burst");
  readonly #context: CanvasRenderingContext2D | null;
  readonly #slices: readonly Slice[] = slicesFor(SEED);
  /** The centre, relative to the canvas: the logo's centre. */
  readonly #centre: () => Point;
  readonly #resized = (): void => this.#still();
  #started = 0;
  #last = 0;
  #frame: number | null = null;
  #running = false;
  /** When it began bursting out from the centre (burstIn), or null for a burst already grown. */
  #burstFrom: number | null = null;

  constructor(centre: (canvas: DOMRect) => Point) {
    this.#context = this.canvas.getContext("2d");
    this.#centre = () => centre(this.canvas.getBoundingClientRect());
  }

  start(): void {
    if (this.#running) return;
    this.#running = true;
    this.#started = performance.now();
    if (reducedMotion()) {
      addEventListener("resize", this.#resized);
      this.#still();
      return;
    }
    this.#frame = requestAnimationFrame((now) => this.#tick(now));
  }

  /** Grows the burst out from the centre from now (ui/burst.ts grownAt): as home takes over from the loading screen. */
  burstIn(): void {
    this.#burstFrom = reducedMotion() ? null : performance.now();
  }

  stop(): void {
    this.#running = false;
    removeEventListener("resize", this.#resized);
    if (this.#frame !== null) cancelAnimationFrame(this.#frame);
    this.#frame = null;
  }

  #tick(now: number): void {
    if (!this.#running) return;
    this.#frame = requestAnimationFrame((next) => this.#tick(next));
    if (now - this.#last < FRAME_MS) return;
    this.#last = now;
    this.#paint((now - this.#started) / 1000, this.#burstFrom === null ? Infinity : (now - this.#burstFrom) / 1000);
  }

  /** The burst as it stands at its start, for reduced motion. */
  #still(): void {
    if (this.#running) this.#paint(0, Infinity);
  }

  #paint(seconds: number, since: number): void {
    const context = this.#context;
    const canvas = this.canvas;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (context === null || w === 0 || h === 0) return;
    const dpr = Math.min(devicePixelRatio || 1, MAX_DPR, Math.sqrt(MAX_PIXELS / (w * h)));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, w, h);
    const centre = this.#centre();
    for (const wedge of wedgesAt(this.#slices, seconds, centre, { x: w, y: h }, since)) {
      paintWedge(context, centre, wedge);
    }
  }
}

/**
 * One wedge: shaded smoothly across its width (a conic gradient), then softened toward its tip by taking away more
 * of it the further out it is (a radial gradient, clipped to the wedge so nothing else is touched).
 */
function paintWedge(context: CanvasRenderingContext2D, centre: Point, wedge: Wedge): void {
  context.save();
  context.beginPath();
  context.moveTo(centre.x, centre.y);
  context.arc(centre.x, centre.y, wedge.reach, wedge.from, wedge.to);
  context.closePath();
  context.clip();
  context.fillStyle = across(context, centre, wedge);
  context.fillRect(centre.x - wedge.reach, centre.y - wedge.reach, wedge.reach * 2, wedge.reach * 2);
  const tip = context.createRadialGradient(centre.x, centre.y, 0, centre.x, centre.y, wedge.reach);
  tip.addColorStop(0, "rgba(0,0,0,0)");
  tip.addColorStop(0.65, "rgba(0,0,0,0.15)");
  tip.addColorStop(1, "rgba(0,0,0,1)");
  context.globalCompositeOperation = "destination-out";
  context.fillStyle = tip;
  context.fillRect(centre.x - wedge.reach, centre.y - wedge.reach, wedge.reach * 2, wedge.reach * 2);
  context.restore();
}

/** The wedge's shading across its width; where a browser has no conic gradients, its average brightness. */
function across(context: CanvasRenderingContext2D, centre: Point, wedge: Wedge): CanvasGradient | string {
  if (typeof context.createConicGradient !== "function") return `rgba(255,255,255,${(wedge.alpha / 2).toFixed(3)})`;
  const shading = context.createConicGradient(wedge.from, centre.x, centre.y);
  const turn = (wedge.to - wedge.from) / (Math.PI * 2);
  for (let k = 0; k <= SHADES; k += 1) {
    const alpha = wedge.alpha * profileAt(wedge.rise, k / SHADES);
    shading.addColorStop(turn * (k / SHADES), `rgba(255,255,255,${alpha.toFixed(4)})`);
  }
  return shading;
}
