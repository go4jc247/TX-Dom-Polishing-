// A domino drawn as SVG markup, in the old game's "Original" style (docs/OLD-LOOK.md): a 56 x 112 tile standing
// upright, the high end on top, pips coloured by number. The stage turns and scales it; the shadow and the glows are
// CSS on the element that holds it. The gradients, patterns and clip every tile shares are in dominoDefs(), put on the
// page once.
//
// The look the player picks (R-017, dominoes.ts) never changes this markup: every colour a look sets is a CSS custom
// property (LOOK_VARS) read where it is drawn, falling back to its Original value. So a new look shows on every tile at
// once, wherever it is, by setting those properties on an element above the tiles; with none set, a tile is Original.
// A look with a texture fills the face with one of the shared patterns, each tile showing its own part of it.

import type { Pip, Tile } from "../../engine/tiles.ts";
import { high, low } from "../../engine/tiles.ts";
import { TILE_H, TILE_W } from "./layout/frame.ts";

const W = TILE_W;
const H = TILE_H;
/** A tile's corner radius at scale 1; a cutout's corners follow it, so a tile lying in one covers its outline. */
export const RADIUS = 0.214 * W;
const PIP_R = 0.127 * W;
const OFFSET = 0.27 * W;
const LINE_W = Math.max(2, 0.6 * PIP_R);
const DIM = 0.35;
/** A trump tile's gold edge (R-024): its colour and width. */
const TRUMP_GOLD = "#e2ad2b";
const TRUMP_RING = 3;
/** A texture's side on the tile: three quarters of the image is the tile's height (John's drawFace). */
const TEX_SIDE = H / 0.75;
/** The square of texture each tile shows: wide enough to cover the tile turned to any angle. */
const TEX_CROP = Math.hypot(W, H);
/** How far the glow (Neon's) spreads round a pip. */
const GLOW = 0.8 * PIP_R;

const PIP_COLOURS: Readonly<Record<Pip, string>> = {
  0: "rgba(20,20,22,.95)",
  1: "rgba(54,178,88,.98)",
  2: "rgba(240,199,61,.98)",
  3: "rgba(231,76,60,.98)",
  4: "rgba(0,178,255,.98)",
  5: "rgba(155,89,182,.98)",
  6: "rgba(167,110,52,.98)",
  /** Tennessee 51's sevens: John's bright blue (game.js PIP_COLORS). */
  7: "rgba(59,130,246,.98)",
};

/** The numbers that have pips: a blank has none. */
export const DOT_PIPS = [1, 2, 3, 4, 5, 6, 7] as const;
export type DotPip = (typeof DOT_PIPS)[number];

/** The CSS custom property holding pip `n`'s colour. */
export function pipVar(n: DotPip): string {
  return `--dm-p${n}`;
}

/**
 * Every property a look sets, at its Original value (the tiles as measured, docs/OLD-LOOK.md): the face, its edge, the
 * trump face, the back and its edge, the centre line, the bevel's strength, the texture and whether it shows,
 * which way each tile turns it (flip: some turned over; spin: any angle), the pips' glow, and the pip colours.
 */
export const LOOK_VARS: Readonly<Record<string, string>> = {
  "--dm-face": "rgba(245,236,221,.96)",
  "--dm-edge": "#d7d7d7",
  "--dm-hi": "#fff",
  "--dm-back": "rgb(232,222,205)",
  "--dm-back-edge": "rgb(224,224,224)",
  "--dm-line": "rgba(0,0,0,.9)",
  "--dm-bevel": ".4",
  "--dm-tex": "none",
  "--dm-tex-on": "0",
  "--dm-flip": "0",
  "--dm-spin": "0",
  "--dm-glow": "none",
  ...Object.fromEntries(DOT_PIPS.map((n) => [pipVar(n), PIP_COLOURS[n]])),
};

/** A look property where it is drawn, falling back to its Original value. */
function v(name: string): string {
  return `var(${name},${LOOK_VARS[name] ?? ""})`;
}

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
  /** John's seven (game.js drawFace): the six with one more in the middle. */
  7: [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [0, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
};

/** The id of a texture's shared pattern; a look's --dm-tex points at it. */
export function textureId(name: string): string {
  return `dmTex-${name}`;
}

/** A face's outline, `h` high: a tile's, or the square the trump marker and the LEAD box draw a suit on. */
function faceBox(h: number): string {
  return `x=".7" y=".7" width="${W - 1.4}" height="${h - 1.4}" rx="${RADIUS}"`;
}

const FACE_BOX = faceBox(H);

/** What a face is drawn in: a tile, or the square of one end that shows a suit (R-048). */
interface Shape {
  readonly h: number;
  readonly clip: string;
  readonly box: string;
}

const TILE: Shape = { h: H, clip: "dmClip", box: FACE_BOX };
const SQUARE: Shape = { h: W, clip: "dmSquareClip", box: faceBox(W) };

/**
 * What the tiles share, in one hidden SVG on the page: the gradients, the face's clip, the glow, and a pattern for each
 * texture, by name, from its file's address.
 */
export function dominoDefs(textures: Readonly<Record<string, string>>): string {
  const patterns = Object.entries(textures).map(
    ([name, url]) =>
      `<pattern id="${textureId(name)}" patternUnits="userSpaceOnUse" width="${TEX_SIDE}" height="${TEX_SIDE}">` +
      `<image href="${url}" width="${TEX_SIDE}" height="${TEX_SIDE}" preserveAspectRatio="none"/></pattern>`,
  );
  return [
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
    `<linearGradient id="dmTexShade" x1="0" y1="0" x2="0" y2="1">`,
    `<stop offset="0" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".08"/>`,
    `</linearGradient>`,
    `<clipPath id="dmClip"><rect ${FACE_BOX}/></clipPath>`,
    `<clipPath id="dmSquareClip"><rect ${SQUARE.box}/></clipPath>`,
    `<filter id="dmGlow" x="-.5" y="-.5" width="2" height="2"><feGaussianBlur stdDeviation="${GLOW}"/>`,
    `<feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>`,
    ...patterns,
    `</defs></svg>`,
  ].join("");
}

function svg(body: string): string {
  return `<svg class="domino" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${body}</svg>`;
}

/** A pip's shine over its colour. */
function pipShine(cx: number, cy: number): string {
  return (
    `<circle cx="${cx}" cy="${cy}" r="${PIP_R}" fill="url(#dmPip)"/>` +
    `<circle cx="${cx - PIP_R * 0.35}" cy="${cy - PIP_R * 0.4}" r="${PIP_R * 0.22}" fill="#fff" fill-opacity=".55"/>`
  );
}

/** Where a pip sits, and its number. */
interface Spot {
  readonly n: Pip;
  readonly x: number;
  readonly y: number;
}

/** Where `n`'s pips sit round an end's centre at height `cy`. */
function endSpots(n: Pip, cy: number): Spot[] {
  return LAYOUTS[n].map(([dx, dy]) => ({ n, x: W / 2 + dx * OFFSET, y: cy + dy * OFFSET }));
}

/** Where the pips of both ends sit: the top half holds the high end. */
function spots(t: Tile): Spot[] {
  return [high(t), low(t)].flatMap((n, half) => endSpots(n, H / 4 + (half * H) / 2));
}

/** The pips: their colours in one group, so a look's glow lights them all, then their shine. */
function pips(at: readonly Spot[]): string {
  const colours = at
    .map(({ n, x, y }) => {
      const fill = n === 0 ? "none" : v(pipVar(n));
      return `<circle class="pip" cx="${x}" cy="${y}" r="${PIP_R}" style="fill:${fill}"/>`;
    })
    .join("");
  return `<g style="filter:${v("--dm-glow")}">${colours}</g>` + at.map(({ x, y }) => pipShine(x, y)).join("");
}

function centreLine(): string {
  const x1 = W / 2 - OFFSET - PIP_R;
  const x2 = W / 2 + OFFSET + PIP_R;
  const at = (y: number, colour: string, width: number): string =>
    `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke-width="${width}" stroke-linecap="round" ` +
    `style="stroke:${colour}"/>`;
  return (
    at(H / 2 - LINE_W / 2 - 0.5, "rgba(255,255,255,.35)", 1) +
    at(H / 2 + LINE_W / 2 + 0.5, "rgba(0,0,0,.2)", 1) +
    at(H / 2, v("--dm-line"), LINE_W)
  );
}

/**
 * Which part of a texture tile `t` shows, and how far it turns it for each pattern direction, from John's per-tile seed
 * (drawFace), so a hand looks natural rather than stamped.
 */
export function textureCut(t: Tile): {
  readonly x: number;
  readonly y: number;
  readonly flip: number;
  readonly spin: number;
} {
  const seed = ((high(t) * 8 + low(t) + 1) * 2654435761) >>> 0;
  const room = TEX_SIDE - TEX_CROP;
  return {
    x: ((seed % 1000) / 1000) * room,
    y: (((seed >>> 10) % 1000) / 1000) * room,
    flip: (seed >>> 20) & 1 ? 180 : 0,
    spin: (seed >>> 12) % 360,
  };
}

/** The face's texture, its soft top-to-bottom shading and the edge over it; hidden unless the look has a texture. */
function texture(t: Tile, trump: boolean, edge: string, shape: Shape): string {
  const { x, y, flip, spin } = textureCut(t);
  const turn = `rotate(calc(${flip}deg * ${v("--dm-flip")} + ${spin}deg * ${v("--dm-spin")}))`;
  const centre = `translate(${-x - TEX_CROP / 2}px,${-y - TEX_CROP / 2}px)`;
  const on = v("--dm-tex-on");
  return (
    `<g clip-path="url(#${shape.clip})" style="opacity:${on}">` +
    `<rect x="${x}" y="${y}" width="${TEX_CROP}" height="${TEX_CROP}" ` +
    `style="fill:${v("--dm-tex")};transform:translate(${W / 2}px,${shape.h / 2}px) ${turn} ${centre}"/>` +
    `<rect ${shape.box} fill="url(#dmTexShade)"/>` +
    (trump ? `<rect class="dmTrump" ${shape.box} fill="#fff" fill-opacity=".16"/>` : "") +
    `</g><rect ${shape.box} fill="none" stroke-width="1.4" style="stroke:${edge};stroke-opacity:${on}"/>`
  );
}

/** Everything under a face's marks: its fill and edge, the trump face, its shading, its texture and its bevel. */
function ground(t: Tile, trump: boolean, shape: Shape): string {
  const edge = v("--dm-edge");
  return (
    `<rect ${shape.box} stroke-width="1.4" style="fill:${v("--dm-face")};stroke:${edge}"/>` +
    (trump ? `<rect class="dmTrump" ${shape.box} style="fill:${v("--dm-hi")}"/>` : "") +
    `<rect ${shape.box} fill="url(#dmShade)"/>` +
    texture(t, trump, edge, shape) +
    `<rect x="2" y="2" width="${W - 4}" height="${shape.h - 4}" rx="${RADIUS - 1}" fill="none" ` +
    `stroke="rgba(255,255,255,.75)" stroke-width="2" style="stroke-opacity:${v("--dm-bevel")}"/>`
  );
}

/**
 * A tile face up: marked when it is trump (the trump face and a gold edge, in parts of class `dmTrump` that the
 * Highlight trumps setting hides, R-024), its pips and line faded when you can't play it.
 */
export function face(t: Tile, options: { readonly trump: boolean; readonly dim: boolean }): string {
  const marks = pips(spots(t)) + centreLine();
  return svg(
    ground(t, options.trump, TILE) +
      (options.trump ? trumpRing() : "") +
      (options.dim ? `<g opacity="${DIM}">${marks}</g>` : marks),
  );
}

/** The gold edge a trump tile has inside its border (R-024). */
function trumpRing(): string {
  const inset = 0.7 + TRUMP_RING / 2;
  return (
    `<rect class="dmTrump" x="${inset}" y="${inset}" width="${W - 2 * inset}" height="${H - 2 * inset}" ` +
    `rx="${RADIUS - TRUMP_RING / 2}" fill="none" stroke="${TRUMP_GOLD}" stroke-width="${TRUMP_RING}"/>`
  );
}

/** A tile face down. */
export function back(): string {
  return svg(
    `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${RADIUS}" stroke-width="2" ` +
      `style="fill:${v("--dm-back")};stroke:${v("--dm-back-edge")}"/>` +
      `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="${RADIUS}" fill="url(#dmBack)"/>`,
  );
}

/**
 * One end of a tile, `n`'s pips on a square of its face, in the look the player picked, as every tile is (R-048): the
 * trump choice card's buttons, the trump marker and the LEAD box show a suit this way. A texture shows the double's
 * part of it.
 */
export function suitSquare(n: Pip): string {
  const double: Tile = `${n}${n}`;
  return (
    `<svg class="pips" viewBox="0 0 ${W} ${W}" aria-hidden="true">` +
    `${ground(double, false, SQUARE)}${pips(endSpots(n, W / 2))}</svg>`
  );
}
