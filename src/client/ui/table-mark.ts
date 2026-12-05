// The game's logo as a faint watermark in the middle of the felt, saying which game is being played (John,
// 2026-12-05): where it lies, and the box a logo of a given shape fills inside it. screens/table-entrance.ts draws it
// and flies the chosen logo there from the home screen as a new game starts.

import type { Box } from "./layout/frame.ts";

/** The watermark is this share of the felt's shorter side, and this faint. */
const SHARE = 0.62;
export const MARK_OPACITY = 0.12;

/** The watermark's square, centred on the felt (the table box from the layout). */
export function markBox(felt: Box): Box {
  const size = Math.max(0, Math.min(felt.w, felt.h) * SHARE);
  return { x: felt.x + (felt.w - size) / 2, y: felt.y + (felt.h - size) / 2, w: size, h: size };
}

/** The box a picture `aspect` wide for each unit tall fills inside `box`, centred, keeping its shape. */
export function contained(box: Box, aspect: number): Box {
  if (!(aspect > 0)) return box;
  const w = Math.min(box.w, box.h * aspect);
  const h = w / aspect;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}
