// The tournament's results (John, 2026-12-15): a podium of the very final, whoever is in it, "two teams or three
// individuals", shown when the tournament ends whether or not you got that far. Who stands where, the plaques' names
// broken onto lines, the words under the podium, and the trophies' SVG markup (gold, silver and bronze cups, drawn
// here, not from any picture). Pure: podium-view.ts draws it.

import type { Bracket } from "./bracket.ts";

export type Metal = "gold" | "silver" | "bronze";

export interface Place {
  /** 1, 2 or 3. */
  readonly place: number;
  readonly metal: Metal;
  readonly name: string;
  /** The name as the plaque shows it, a line each. */
  readonly lines: readonly string[];
  readonly you: boolean;
}

const METALS: readonly Metal[] = ["gold", "silver", "bronze"];

/**
 * The final's places, best first: the winner, then by the final's scores. Null until there is a champion. In a team
 * game the final is two teams; Texas Moon's final table is three players.
 */
export function podiumOf(b: Bracket): Place[] | null {
  if (b.champion === null) return null;
  const final = b.rounds.at(-1)?.tables[0];
  if (final === undefined || final.result === null) return null;
  const res = final.result;
  const order = final.who
    .map((e, k) => ({ e, score: res.scores[k] ?? 0 }))
    .sort((x, y) => Number(y.e === res.winner) - Number(x.e === res.winner) || y.score - x.score);
  return order.map(({ e }, k) => {
    const name = b.entrants[e]?.name ?? "?";
    return { place: k + 1, metal: METALS[k] ?? "bronze", name, lines: plaqueLines(name), you: e === 0 };
  });
}

/** A name on a plaque: a team broken before its "&", a long name before its last word, else one line. */
export function plaqueLines(name: string): string[] {
  const amp = name.lastIndexOf(" & ");
  if (amp > 0) return [name.slice(0, amp), name.slice(amp + 1)];
  const space = name.lastIndexOf(" ");
  return name.length > 10 && space > 0 ? [name.slice(0, space), name.slice(space + 1)] : [name];
}

/** The words under the podium. */
export function resultWords(places: readonly Place[]): string {
  const first = places[0];
  if (first === undefined) return "";
  return first.you ? "You won the tournament!" : `${first.name} won!`;
}

/** A plaque's font size: as big as `max`, smaller for a long line, so every name fits its plaque's width. */
export function plaqueFont(lines: readonly string[], width: number, max: number): number {
  const longest = Math.max(1, ...lines.map((l) => l.length));
  return Math.max(12, Math.min(max, Math.floor(width / (longest * 0.56))));
}

interface Shades {
  readonly hi: string;
  readonly mid: string;
  readonly lo: string;
  readonly dk: string;
  readonly inner: string;
  readonly ink: string;
  readonly base: string;
}

const SHADES: { readonly [M in Metal]: Shades } = {
  gold: {
    hi: "#fff6b8",
    mid: "#ffd21e",
    lo: "#e0a000",
    dk: "#9a6400",
    inner: "#c98a00",
    ink: "#5a0f06",
    base: "#6b2a0a",
  },
  silver: {
    hi: "#ffffff",
    mid: "#dfe3e8",
    lo: "#a7afba",
    dk: "#5e6670",
    inner: "#8d96a2",
    ink: "#141414",
    base: "#2a2d33",
  },
  bronze: {
    hi: "#ffd9b8",
    mid: "#f0a464",
    lo: "#c8692c",
    dk: "#7a3510",
    inner: "#a65424",
    ink: "#3a1204",
    base: "#5a1e08",
  },
};

const SUFFIX = ["", "st", "nd", "rd"] as const;
const CUP = "M22 14 C22 60 42 88 62 94 L78 94 C98 88 118 60 118 14 Z";
const HANDLE_L = "M30 28 C6 22 0 46 12 60 C20 70 38 76 50 84";
const HANDLE_R = "M110 28 C134 22 140 46 128 60 C120 70 102 76 90 84";

function gradients(id: string, c: Shades): string {
  const stop = (o: string, colour: string): string => `<stop offset="${o}" stop-color="${colour}"/>`;
  return (
    `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0">` +
    stop("0", c.lo) +
    stop(".22", c.mid) +
    stop(".38", c.hi) +
    stop(".6", c.mid) +
    stop(".9", c.lo) +
    stop("1", c.dk) +
    `</linearGradient><linearGradient id="${id}i" x1="0" y1="0" x2="0" y2="1">` +
    stop("0", c.inner) +
    stop("1", c.mid) +
    `</linearGradient><linearGradient id="${id}h" x1="0" y1="0" x2="1" y2="1">` +
    stop("0", c.hi) +
    stop(".5", c.mid) +
    stop("1", c.lo) +
    `</linearGradient></defs>`
  );
}

/** The gold cup's passing shine, kept inside the cup. */
function shine(id: string): string {
  return (
    `<clipPath id="${id}c"><path d="${CUP}"/></clipPath>` +
    `<linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/>` +
    `<stop offset=".5" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>` +
    `</linearGradient><g clip-path="url(#${id}c)"><rect class="pdShine" x="-60" y="0" width="36" height="100" ` +
    `fill="url(#${id}s)" transform="skewX(-20)"/></g>`
  );
}

/** A trophy for a place, as SVG markup: the cup, its handles, stem and foot, and "1st", "2nd" or "3rd" on it. */
export function trophySvg(metal: Metal, place: number): string {
  const c = SHADES[metal];
  const id = `pd${metal}`;
  const handle = (d: string): string =>
    `<path d="${d}" fill="none" stroke="${c.dk}" stroke-width="10" stroke-linecap="round"/>` +
    `<path d="${d}" fill="none" stroke="url(#${id}h)" stroke-width="7" stroke-linecap="round"/>`;
  return (
    `<svg aria-hidden="true" viewBox="0 0 140 144" width="100%" style="display:block;overflow:visible">` +
    gradients(id, c) +
    handle(HANDLE_L) +
    handle(HANDLE_R) +
    `<path d="${CUP}" fill="url(#${id})"/>` +
    `<ellipse cx="70" cy="14" rx="48" ry="10" fill="url(#${id}h)"/>` +
    `<ellipse cx="70" cy="15" rx="43" ry="7.5" fill="url(#${id}i)"/>` +
    `<path d="M33 26 C35 56 46 76 58 86" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="4" ` +
    `stroke-linecap="round"/>` +
    `<path d="M62 94 C65 104 64 112 60 118 L80 118 C76 112 75 104 78 94 Z" fill="url(#${id})"/>` +
    `<ellipse cx="70" cy="99" rx="11" ry="4" fill="url(#${id}h)"/>` +
    `<path d="M52 118 H88 C93 122 97 128 99 134 H41 C43 128 47 122 52 118 Z" fill="url(#${id})"/>` +
    `<ellipse cx="70" cy="119" rx="18" ry="3.5" fill="url(#${id}h)"/>` +
    `<rect x="36" y="133" width="68" height="9" rx="3" fill="${c.base}"/>` +
    (metal === "gold" ? shine(id) : "") +
    `<text x="70" y="62" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-weight="900" ` +
    `font-size="42" letter-spacing="-1.5" stroke="${c.ink}" stroke-width=".8" fill="${c.ink}">${place}` +
    `<tspan font-size="34">${SUFFIX[place] ?? ""}</tspan></text></svg>`
  );
}
