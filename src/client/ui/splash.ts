// The loading screen's timing (John's from his classic app, v12.10.8): the bar fills, holds full a moment, then the
// whole screen fades away to show home. It is for show; John asked for about a second (his took 3.8 s).
// screens/splash-view.ts draws it.

export interface SplashTiming {
  /** How long the bar takes to fill, in ms from the start. */
  readonly fillMs: number;
  /** When the screen starts to fade away, in ms from the start. */
  readonly fadeAtMs: number;
  /** How long the fade takes, in ms. */
  readonly fadeMs: number;
}

export const SPLASH: SplashTiming = { fillMs: 700, fadeAtMs: 750, fadeMs: 250 };

/** When the loading screen is gone, in ms from the start. */
export function splashEnd(timing: SplashTiming): number {
  return timing.fadeAtMs + timing.fadeMs;
}
