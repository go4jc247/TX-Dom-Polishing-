// A domino drawn as SVG markup, in the old game's "Original" style (docs/OLD-LOOK.md): a 56 x 112 tile standing
// upright, the high end on top, pips coloured by number. The stage turns and scales it; the shadow and the glows are
// CSS on the element that holds it. The gradients every tile shares are in DOMINO_DEFS, put on the page once.

import type { Pip, Tile } from "../../engine/tiles.ts";
import { high, low } from "../../engine/tiles.ts";
import { TILE_H, TILE_W } from "./layout.ts";

const W = TILE_W;
const H = TILE_H;
const RADIUS = 0.214 * W;
const PIP_R = 0.127 * W;
const OFFSET = 0.27 * W;
const LINE_W = Math.max(2, 0.6 * PIP_R);
const DIM = 0.35;

const PIP_COLOURS: Readonly<Record<Pip, string>> = {
  0: "rgba(20,20,22,.95)",
  1: "rgba(54,178,88,.98)",
  2: "rgba(240,199,61,.98)",
  3: "rgba(231,76,60,.98)",
  4: "rgba(0,178,255,.98)",
  5: "rgba(155,89,182,.98)",
  6: "rgba(167,110,52,.98)",
};

/** Where each pip sits in its half, in steps of OFFSET from the half's centre. */
const LAYOUTS: Readonly<Record<Pip, readonly (readonly [number, number])[]>> = {
  0: [],
  1: [[0, 0]],
  2: [
    [-1, -1],
    [1, 1],
  ],
  3: [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [1, -1],
    [1, 0],
    [1, 1],
  ],
};

/** The gradients the tiles use: one hidden SVG on the page holds them all. */
export const DOMINO_DEFS = [
  `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>`,
  `<linearGradient id="dmShade" x1="0" y1="0" x2="0" y2="1">`,
  `<stop offset="0" stop-color="#fff" stop-opacity=".02"/><stop offset="1" stop-color="#000" stop-opacity=".02"/>`,
  `</linearGradient>`,
  `<linearGradient id="dmBack" x1="0" y1="0" x2="0" y2="1">`,
  `<stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>`,
  `</linearGradient>`,
  `<radialGradient id="dmPip" cx=".35" cy=".3" r=".75">`,
  `<stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/>`,
  `<stop offset="1" stop-color="#000" stop-opacity=".3"/>`,
  `</radialGradient>`,
  `</defs></svg>`,
].join("");

function svg(body: string): string {
  return `<svg class="domino" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${body}</svg>`;
}

function pip(cx: number, cy: number, colour: string): string {
  return (
    `<circle class="pip" cx="${cx}" cy="${cy}" r="${PIP_R}" fill="${colour}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${PIP_R}" fill="url(#dmPip)"/>` +
    `<circle cx="${cx - PIP_R * 0.35}" cy="${cy - PIP_R * 0.4}" r="${PIP_R * 0.22}" fill="#fff" fill-opacity=".55"/>`
  );
}

/** The pips of one end: the top half (0) or the bottom half (1). */
function end(n: Pip, half: 0 | 1): string {
  const cy = H / 4 + (half * H) / 2;
  return LAYOUTS[n].map(([dx, dy]) => pip(W / 2 + dx * OFFSET, cy + dy * OFFSET, PIP_COLOURS[n])).join("");
}

function centreLine(): string {
  const x1 = W / 2 - OFFSET - PIP_R;
  const x2 = W / 2 + OFFSET + PIP_R;
  const at = (y: number, colour: string, width: number): string =>
    `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${colour}" stroke-width="${width}" stroke-linecap="round"/>`;
  return (
    at(H / 2 - LINE_W / 2 - 0.5, "rgba(255,255,255,.35)", 1) +
    at(H / 2 + LINE_W / 2 + 0.5, "rgba(0,0,0,.2)", 1) +
    at(H / 2, "rgba(0,0,0,.9)", LINE_W)
  );
}

/** A tile face up: white when it is trump, its pips and line faded when you can't play it. */
export function face(t: Tile, options: { readonly trump: boolean; readonly dim: boolean }): string {
  const fill = options.trump ? "#fff" : "rgba(245,236,221,.96)";
  const border = options.trump ? "#e8e8e8" : "#d7d7d7";
  const marks = end(high(t), 0) + end(low(t), 1) + centreLine();
  return svg(
    `<rect x=".7" y=".7" width="${W - 1.4}" height="${H - 1.4}" rx="${RADIUS}" fill="${fill}" stroke="${border}" ` +
      `stroke-width="1.4"/>` +
      `<rect x=".7" y=".7" width="${W - 1.4}" height="${H - 1.4}" rx="${RADIUS}" fill="url(#dmShade)"/>` +
      `<rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="${RADIUS - 1}" fill="none" ` +
      `stroke="rgba(255,255,255,.75)" stroke-opacity=".4" stroke-width="2"/>` +
      (options.dim ? `<g opacity="${DIM}">${marks}</g>` : marks),
  );
}

/** A tile face down. */
export function back(): string {
  return svg(
    `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${RADIUS}" fill="rgba(232,222,205,.92)" ` +
      `stroke="rgb(224,224,224)" stroke-width="2"/>` +
      `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${RADIUS}" fill="url(#dmBack)"/>`,
  );
}

/** One end's pips on a white square: the trump marker and the LEAD box show a suit this way. */
export function pipSquare(n: Pip): string {
  const pips = LAYOUTS[n].map(([dx, dy]) => pip(W / 2 + dx * OFFSET, W / 2 + dy * OFFSET, PIP_COLOURS[n])).join("");
  return (
    `<svg class="pips" viewBox="0 0 ${W} ${W}" aria-hidden="true">` +
    `<rect x="1" y="1" width="${W - 2}" height="${W - 2}" rx="${RADIUS}" fill="#fff" stroke="#d7d7d7" stroke-width="2"/>` +
    `${pips}</svg>`
  );
}
