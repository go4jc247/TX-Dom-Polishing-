// Tennessee 51's side block, held sideways (John, 2026-12-09, after his game): the ☰ menu alone in the screen's top
// left corner; on the right the side panel (a score line over the trick history, panel.ts) from the top margin to the
// bottom one; the BONES button a strip down the right edge, its word running down it, and the sound button at its
// foot, both in a notch's margin where there is one (else the strip takes its width from the panel); and the BONES
// drawer over the whole block. The frame (frame.ts) lays out the rest.

import type { Box, Insets } from "./frame.ts";

/** The BONES strip: its width and height. */
const STRIP_W = 28;
const STRIP_H = 84;
const BUTTON_H = 40;
const GAP = 6;
/** The drawer reaches this near the screen's top, right and bottom edges. */
const DRAWER_EDGE = 4;
/** The side panel takes at most this share of the safe width, less on a short screen, so the table keeps its room. */
const SIDE_MOST = 0.36;
const SHORT_SIDE_MOST = 0.26;
const SHORT = 375;

/** A game's own side panel: its width for its height (panel.ts). */
export interface Side {
  readonly width: (h: number) => number;
}

/** The screen the block is laid out on. */
export interface Display {
  readonly w: number;
  readonly h: number;
  readonly insets: Insets;
  readonly safe: Box;
  readonly margin: number;
}

/** The parts round the table that differ with a game's own side panel: the frame's otherwise (frame.ts). */
export interface Block {
  readonly panelTop: number;
  readonly panelH: number;
  /** The panel's share of the width, from the table's right edge, the BONES strip's included if it is beside it. */
  readonly panelW: number;
  /** What of panelW the BONES strip and its gap take. */
  readonly strip: number;
  readonly menu: Box;
  readonly bones: Box;
  readonly sound: Box | null;
  /** The drawer, once the panel is placed. */
  readonly drawer: (panel: Box) => Box;
}

export function ownBlock(screen: Display, side: Side): Block {
  const { w, h, insets, safe, margin } = screen;
  const panelTop = safe.y + margin;
  const panelH = safe.y + safe.h - margin - panelTop;
  const inMargin = insets.right >= STRIP_W + 4;
  const strip = inMargin ? 0 : STRIP_W + GAP;
  const stripX = inMargin ? w - insets.right + (insets.right - STRIP_W) / 2 : safe.x + safe.w - margin - STRIP_W;
  // In the margin the sound button sits at its foot, clear of the notch in its middle; else under the strip.
  const soundY = inMargin ? panelTop + panelH - STRIP_W : panelTop + STRIP_H + GAP;
  return {
    panelTop,
    panelH,
    panelW: Math.min(side.width(panelH), (h < SHORT ? SHORT_SIDE_MOST : SIDE_MOST) * safe.w) + margin + strip,
    strip,
    menu: { x: margin, y: safe.y, w: BUTTON_H, h: BUTTON_H },
    bones: { x: stripX, y: panelTop, w: STRIP_W, h: STRIP_H },
    sound: { x: stripX, y: soundY, w: STRIP_W, h: STRIP_W },
    drawer: (panel) => ({
      x: panel.x,
      y: safe.y + DRAWER_EDGE,
      w: w - DRAWER_EDGE - panel.x,
      h: h - safe.y - 2 * DRAWER_EDGE,
    }),
  };
}
