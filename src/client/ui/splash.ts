// The loading screen's timing (John's from his classic app, v12.10.8; on screen for 1.5 s, John 2026-12-04). The bar
// fills, then LOADING and the bar fade away. Opening on home, the logo then glides to its place on the home screen,
// and home takes over: the sunburst fades in and the buttons rise from below the screen into place, one after another
// (John, 2026-12-04). Opening anywhere else, the whole loading screen fades away instead. screens/splash-view.ts draws
// it; screens/home.ts plays home's part.

export interface SplashTiming {
  /** How long the bar takes to fill, in ms from the start. */
  readonly fillMs: number;
  /** When LOADING and the bar start to fade, and the logo starts to glide (or the screen to fade), in ms. */
  readonly leaveAtMs: number;
  /** How long LOADING and the bar take to fade, in ms. */
  readonly textOutMs: number;
  /** How long the logo's glide to its place on home takes, in ms. */
  readonly glideMs: number;
  /** How long the whole screen takes to fade when it opens somewhere other than home, in ms. */
  readonly fadeMs: number;
}

export const SPLASH: SplashTiming = { fillMs: 1450, leaveAtMs: 1500, textOutMs: 200, glideMs: 550, fadeMs: 250 };

/**
 * Home's part once the logo lands: the sunburst bursts out from behind the logo (ui/burst.ts grownAt) while it fades
 * in; the buttons rise, each starting a little after the last; once they are in place, the links under them fade in.
 */
export interface LandingTiming {
  readonly burstMs: number;
  readonly riseMs: number;
  readonly staggerMs: number;
  readonly linksMs: number;
}

export const LANDING: LandingTiming = { burstMs: 400, riseMs: 600, staggerMs: 80, linksMs: 400 };

/** When the links under the buttons start to fade in, in ms from the landing: once the last button is in place. */
export function linksAt(timing: LandingTiming, buttons: number): number {
  return timing.riseMs + timing.staggerMs * Math.max(0, buttons - 1);
}

/** When the loading screen is gone if it opens somewhere other than home, in ms from the start. */
export function splashEnd(timing: SplashTiming): number {
  return timing.leaveAtMs + timing.fadeMs;
}

/** When the logo lands on home and home takes over, in ms from the start. */
export function landAt(timing: SplashTiming): number {
  return timing.leaveAtMs + timing.glideMs;
}

/** How long home's part takes, in ms from the landing, with `buttons` rising one after another. */
export function landingMs(timing: LandingTiming, buttons: number): number {
  return Math.max(timing.burstMs, linksAt(timing, buttons) + timing.linksMs);
}

/** The CSS transform that takes a box at `from` onto `to` (both page boxes), scaling about its top-left corner. */
export function glideTransform(from: Box, to: Box): string {
  const scale = from.width > 0 ? to.width / from.width : 1;
  return `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${scale})`;
}

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
}
