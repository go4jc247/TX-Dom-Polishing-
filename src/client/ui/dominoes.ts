// The dominoes' look (R-017): John's styles (his domino-picker.js, values taken as he has them), Custom, and the CSS
// custom properties a look sets on the tiles (domino.ts draws them). Original is the true built-in look: it sets every
// property to the value the tiles had before any picker, so nothing saved can leak into it (JOHN-FEEDBACK F5). The
// look is kept on this device only, as text under LOOK_KEY; anything kept that doesn't read back whole is Original.

import { DOT_PIPS, LOOK_VARS, pipVar, textureId } from "./domino.ts";

export const LOOK_KEY = "tx42.dominoes";

/**
 * The numbers Custom gives a colour in the picker: those of the double-six set. A seven (Tennessee 51) takes its colour
 * from the style, or Custom's kept one, as every look holds a colour for each number 0 to 7.
 */
export const PICKED_PIPS = [1, 2, 3, 4, 5, 6] as const;
export type PickedPip = (typeof PICKED_PIPS)[number];

export const FACE_IDS = ["ivory", "white", "cream", "wood", "navy", "black", "marble", "flowers"] as const;
export type FaceId = (typeof FACE_IDS)[number];

/** A tile face: its colours, whether its marks are light (a dark face), and whether its grain runs along the tile. */
export interface Face {
  readonly name: string;
  readonly face: string;
  readonly hi: string;
  readonly back: string;
  readonly edge: string;
  readonly light: boolean;
  readonly lengthwise: boolean;
}

function face(name: string, colours: [string, string, string, string], light = false, lengthwise = false): Face {
  const [faceColour, hi, back, edge] = colours;
  return { name, face: faceColour, hi, back, edge, light, lengthwise };
}

/** Each face's texture is the file of the same name. */
export const FACES: Readonly<Record<FaceId, Face>> = {
  ivory: face("Ivory", ["#f7dca1", "#fbe9c2", "#e8decd", "#d7c9a8"]),
  white: face("White", ["#f9f8f9", "#ffffff", "#ecebe6", "#d0d0d0"]),
  cream: face("Cream", ["#fde6a7", "#fff0c8", "#e2d3b0", "#d8c48f"]),
  wood: face("Wood", ["#da9a5c", "#e6ad74", "#a8743f", "#8a5a2e"], false, true),
  navy: face("Navy", ["#031a46", "#0c2a63", "#16223b", "#0f1729"], true),
  black: face("Black", ["#0b0b0c", "#232327", "#141518", "#0c0c0e"], true),
  marble: face("Marble", ["#0c0c0c", "#26262a", "#141518", "#0c0c0e"], true),
  flowers: face("Flowers", ["#ebd1a7", "#f5e2c2", "#e2d3b0", "#d3bb92"]),
};

/** Dot colours by number, 0 to 7 as in John's file (the double-six set uses 1 to 6). */
type Dots = readonly string[];

const CLASSIC_DOTS: Dots = ["#141416", "#36b258", "#f0c73d", "#e74c3c", "#00b2ff", "#9b59b6", "#a76e34", "#3b82f6"];

function fill(colour: string): Dots {
  return Array.from({ length: 8 }, () => colour);
}

export const STYLE_IDS = [
  "original",
  "classic",
  "tournament",
  "midnight",
  "vintage",
  "casino",
  "neon",
  "custom",
] as const;
export type StyleId = (typeof STYLE_IDS)[number];
type PresetId = Exclude<StyleId, "original" | "custom">;

interface Preset {
  readonly face: FaceId;
  readonly dots: Dots;
  readonly glow: boolean;
}

const PRESETS: Readonly<Record<PresetId, Preset>> = {
  classic: { face: "ivory", dots: CLASSIC_DOTS, glow: false },
  tournament: { face: "white", dots: fill("#141416"), glow: false },
  midnight: { face: "black", dots: fill("#f4f1ea"), glow: false },
  vintage: { face: "cream", dots: fill("#5b3a1e"), glow: false },
  casino: {
    face: "white",
    dots: ["#141416", "#d62828", "#1d4ed8", "#15803d", "#d62828", "#1d4ed8", "#15803d", "#141416"],
    glow: false,
  },
  neon: {
    face: "black",
    dots: ["#ffffff", "#39ff88", "#fff23a", "#ff4fd8", "#25e8ff", "#b66bff", "#ff9a2e", "#4d7cff"],
    glow: true,
  },
};

export const STYLE_NAMES: Readonly<Record<StyleId, string>> = {
  original: "Original",
  classic: "Classic",
  tournament: "Tournament",
  midnight: "Midnight",
  vintage: "Vintage",
  casino: "Casino",
  neon: "Neon",
  custom: "Custom",
};

/** Custom's colours to pick from. */
export const SWATCHES: readonly string[] = [
  "#141416",
  "#f4f1ea",
  "#5b3a1e",
  "#d62828",
  "#ff7a1a",
  "#e8b923",
  "#2f9e44",
  "#0ea5a4",
  "#1d4ed8",
  "#6d28d9",
  "#c026d3",
  "#9ca3af",
  "#39ff88",
  "#25e8ff",
  "#ff4fd8",
  "#c9a227",
];

/** Custom's dots: one colour for every number, a colour each that may repeat, or a different colour each. */
export const DOT_MODES = ["one", "each", "unique"] as const;
export type DotMode = (typeof DOT_MODES)[number];

/** Which way a texture sits on each tile: the same way, some turned over, or each its own way. */
export const PATTERNS = ["same", "flip", "random"] as const;
export type Pattern = (typeof PATTERNS)[number];

export interface Custom {
  readonly face: FaceId;
  readonly mode: DotMode;
  readonly one: string;
  readonly each: Dots;
}

export interface Look {
  readonly preset: StyleId;
  readonly pattern: Pattern;
  readonly custom: Custom;
}

export const DEFAULT_LOOK: Look = {
  preset: "original",
  pattern: "random",
  custom: { face: "ivory", mode: "each", one: "#141416", each: CLASSIC_DOTS },
};

/** What a look draws: its face, dot colours and glow; null for Original, which is the tiles' own look. */
function resolve(look: Look): Preset | null {
  if (look.preset === "original") return null;
  if (look.preset !== "custom") return PRESETS[look.preset];
  const c = look.custom;
  return { face: c.face, dots: c.mode === "one" ? fill(c.one) : c.each, glow: false };
}

/** The face a look shows, or null for Original. */
export function faceOf(look: Look): FaceId | null {
  return resolve(look)?.face ?? null;
}

/** Wood never turns sideways, so its grain stays along the tile: for wood, Random only turns some tiles over. */
function directionOf(f: Face, pattern: Pattern): Pattern {
  return f.lengthwise && pattern === "random" ? "flip" : pattern;
}

/** Every CSS custom property the tiles read (domino.ts LOOK_VARS), set for this look. */
export function lookVars(look: Look): Readonly<Record<string, string>> {
  const r = resolve(look);
  if (r === null) return LOOK_VARS;
  const f = FACES[r.face];
  const dir = directionOf(f, look.pattern);
  return {
    "--dm-face": f.face,
    "--dm-edge": f.edge,
    "--dm-hi": f.hi,
    "--dm-back": f.back,
    "--dm-back-edge": f.edge,
    "--dm-line": f.light ? "rgba(235,235,235,0.75)" : "rgba(0,0,0,0.90)",
    "--dm-bevel": f.light ? "0.12" : "0.4",
    "--dm-tex": `url(#${textureId(r.face)})`,
    "--dm-tex-on": "1",
    "--dm-flip": dir === "flip" ? "1" : "0",
    "--dm-spin": dir === "random" ? "1" : "0",
    "--dm-glow": r.glow ? "url(#dmGlow)" : "none",
    ...Object.fromEntries(DOT_PIPS.map((n) => [pipVar(n), r.dots[n] ?? ""])),
  };
}

const COLOUR = /^#[0-9a-f]{6}$/i;

function isColour(value: unknown): value is string {
  return typeof value === "string" && COLOUR.test(value);
}

function oneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

function customFrom(value: unknown): Custom | null {
  if (typeof value !== "object" || value === null) return null;
  const { face, mode, one, each } = value as Record<string, unknown>;
  if (!oneOf(FACE_IDS, face) || !oneOf(DOT_MODES, mode) || !isColour(one)) return null;
  if (!Array.isArray(each) || each.length !== 8 || !each.every(isColour)) return null;
  return { face, mode, one, each: [...each] };
}

/** The look kept as text; nothing kept, or anything that doesn't read back whole, is Original. */
export function lookFrom(text: string | null): Look {
  if (text === null) return DEFAULT_LOOK;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return DEFAULT_LOOK;
  }
  if (typeof value !== "object" || value === null) return DEFAULT_LOOK;
  const { preset, pattern, custom } = value as Record<string, unknown>;
  const kept = customFrom(custom);
  if (!oneOf(STYLE_IDS, preset) || !oneOf(PATTERNS, pattern) || kept === null) return DEFAULT_LOOK;
  return { preset, pattern, custom: kept };
}

export function lookText(look: Look): string {
  return JSON.stringify(look);
}

function same(a: string | undefined, b: string | undefined): boolean {
  return a !== undefined && b !== undefined && a.toLowerCase() === b.toLowerCase();
}

/** Gives every number its own colour: a repeat takes the first swatch no number uses or will use (John's makeUnique). */
export function makeUnique(each: Dots): Dots {
  const out = [...each];
  const used: string[] = [];
  for (const n of PICKED_PIPS) {
    if (used.some((u) => same(u, out[n]))) {
      const later = out.slice(n + 1, 7);
      const free = SWATCHES.find((c) => !used.some((u) => same(u, c)) && !later.some((u) => same(u, c)));
      if (free !== undefined) out[n] = free;
    }
    used.push(out[n] ?? "");
  }
  return out;
}

export function withPreset(look: Look, preset: StyleId): Look {
  return { ...look, preset };
}

export function withPattern(look: Look, pattern: Pattern): Look {
  return { ...look, pattern };
}

/** Custom with another face. */
export function withFace(look: Look, faceId: FaceId): Look {
  return { ...look, preset: "custom", custom: { ...look.custom, face: faceId } };
}

/** Custom with another dot mode; going to one colour keeps the selected number's, and All different evens out repeats. */
export function withMode(look: Look, mode: DotMode, selected: PickedPip): Look {
  const c = look.custom;
  const one = mode === "one" && c.mode !== "one" ? (c.each[selected] ?? c.one) : c.one;
  const each = mode === "unique" ? makeUnique(c.each) : c.each;
  return { ...look, preset: "custom", custom: { ...c, mode, one, each } };
}

/**
 * Custom with a swatch picked for the selected number (or for every number, with one colour), and the number selected
 * next. With All different a colour belongs to one number: the number that had it takes the selected one's old colour.
 */
export function withSwatch(look: Look, selected: PickedPip, colour: string): { look: Look; selected: PickedPip } {
  const c = look.custom;
  if (c.mode === "one") return { look: { ...look, preset: "custom", custom: { ...c, one: colour } }, selected };
  const each = [...c.each];
  if (c.mode === "unique") {
    for (const n of PICKED_PIPS) if (n !== selected && same(each[n], colour)) each[n] = each[selected] ?? colour;
  }
  each[selected] = colour;
  const next = PICKED_PIPS[PICKED_PIPS.indexOf(selected) + 1] ?? selected;
  return { look: { ...look, preset: "custom", custom: { ...c, each } }, selected: next };
}

/** The number that already has this colour with All different (shown on its swatch), or null. */
export function ownerOf(c: Custom, selected: PickedPip, colour: string): PickedPip | null {
  if (c.mode !== "unique") return null;
  return PICKED_PIPS.find((n) => n !== selected && same(c.each[n], colour)) ?? null;
}

/** Black or white, whichever stands out more on a swatch's colour (a number written on it). */
export function inkOn(colour: string): "#000" | "#fff" {
  const channel = (i: number): number => {
    const c = parseInt(colour.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
  return (lum + 0.05) / 0.05 >= 1.05 / (lum + 0.05) ? "#000" : "#fff";
}

/** Surprise me: a random face and dot colours that show on it, all different unless the mode lets them repeat. */
export function surprise(look: Look, random: () => number): Look {
  const pick = <T>(list: readonly T[]): T => list[Math.min(list.length - 1, Math.floor(random() * list.length))] as T;
  const faceId = pick(FACE_IDS);
  const dark = FACES[faceId].light;
  const pool = SWATCHES.filter((c) => (dark ? c !== "#141416" && c !== "#5b3a1e" : c !== "#f4f1ea"));
  const mode = look.custom.mode === "one" ? "unique" : look.custom.mode;
  const bag = [...pool];
  for (let i = bag.length - 1; i > 0; i -= 1) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [bag[i], bag[j]] = [bag[j] ?? "", bag[i] ?? ""];
  }
  const each = [...look.custom.each];
  for (const n of PICKED_PIPS) each[n] = mode === "unique" ? (bag[n - 1] ?? "") : pick(pool);
  return { ...look, preset: "custom", custom: { ...look.custom, face: faceId, mode, each } };
}
