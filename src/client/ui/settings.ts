// The player's own settings that may change during a game (R-019), as plain values: the game speed and how fast it
// plays the table's moves, and whether trump tiles are marked (R-024). The sheet that changes them is screens/settings-view.ts; sound on or off is kept by sound.ts.

export type Speed = "normal" | "fast";

export const SPEEDS: readonly (readonly [Speed, string])[] = [
  ["normal", "Normal"],
  ["fast", "Fast"],
];

/** Fast shows every frame and move in this share of its usual time. */
export const FAST_PACE = 2;

/** The speed kept as text, or Normal for anything else (nothing kept yet, or an older value). */
export function speedFrom(text: string | null): Speed {
  return text === "fast" ? "fast" : "normal";
}

/** Whether trump tiles are marked (R-024), kept as text: on unless turned off. */
export function trumpsFrom(text: string | null): boolean {
  return text !== "off";
}

/** How many times its usual pace the table plays at a speed. */
export function paceOf(speed: Speed): number {
  return speed === "fast" ? FAST_PACE : 1;
}
