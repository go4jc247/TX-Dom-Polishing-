// Reading the table for the study's off check (John, 2026-12-10): John's line of pulling trumps, layouts of the hidden
// tiles that fit the voids shown, each weighed by how well it explains how everyone played, and from them each off's
// chance and who most likely holds the tile that beats it.

import { chooseAction } from "../engine/ai/bot.ts";
import type { Contract } from "../engine/core/contract.ts";
import { follows, isTrump, ledSuit, rankIn } from "../engine/core/contract.ts";
import type { RngState } from "../engine/rng.ts";
import { shuffle } from "../engine/rng.ts";
import type { Tile } from "../engine/tiles.ts";
import { apply } from "../engine/t42/game.ts";
import type { Action, GameState } from "../engine/t42/state.ts";
import { view } from "../engine/t42/view.ts";
import { DEEP_TN51 } from "./deep.ts";

/** How much a layout counts for each play in it that a bot holding those tiles wouldn't have made. */
const MISFIT = 0.2;

/** Whether the bidder holds trump control: the trump double and at least two more trumps. */
export function hasControl(hand: readonly Tile[], c: Contract): boolean {
  return c.kind === "pip" && hand.includes(`${c.pip}${c.pip}` as Tile) && hand.filter((t) => isTrump(t, c)).length >= 3;
}

export const step = (s: GameState, a: Action): GameState => {
  const r = apply(s, s.turn, a);
  if (!r.ok) throw new Error(`the off check's move was refused: ${r.message}`);
  return r.state;
};
export const botMove = (s: GameState): Action | undefined => chooseAction(view(s, s.turn)) ?? view(s, s.turn).legal[0];
const played = (s: GameState): Tile[] => [
  ...s.tricks.flatMap((t) => t.plays.map((p) => p.tile)),
  ...s.trick.map((p) => p.tile),
];

/** Trumps the bidder can't see: neither in its hand nor played. */
function trumpsUnseen(s: GameState, c: Contract): number {
  const seen = new Set([...(s.hands[0] ?? []), ...played(s)]);
  return DEEP_TN51.rules.tiles.filter((t) => isTrump(t, c) && !seen.has(t)).length;
}

const byRank = (tiles: readonly Tile[], c: Contract): Tile[] =>
  [...tiles].sort((a, b) => rankIn(b, ledSuit(b, c), c) - rankIn(a, ledSuit(a, c), c));

/** John's line until an off: lead the top trump while trumps are out, then cash extras, keeping the last. */
export function trumpLead(s: GameState, c: Contract): Tile | null {
  const mine = s.hands[0] ?? [];
  const trumps = byRank(
    mine.filter((t) => isTrump(t, c)),
    c,
  );
  const offs = mine.filter((t) => !isTrump(t, c));
  const pull = trumpsUnseen(s, c) > 0 || trumps.length > 1 || offs.length === 0;
  return trumps.length > 0 && pull ? (trumps[0] ?? null) : null;
}

/** A move made: whose, and what. */
export interface Made {
  readonly seat: number;
  readonly action: Action;
}

/**
 * Plays on with the bots, seat 0 leading John's line, until the bidder must lead an off: that moment, and every move
 * made since trump was named. Null when the hand ends first.
 */
export function toFirstOff(start: GameState, c: Contract): { at: GameState; moves: Made[] } | null {
  let s = start;
  const moves: Made[] = [];
  while (s.phase === "play") {
    const lead = s.turn === 0 && s.trick.length === 0 ? trumpLead(s, c) : undefined;
    if (lead === null) return { at: s, moves };
    const a: Action | undefined = lead === undefined ? botMove(s) : { type: "play", tile: lead };
    if (a === undefined) return null;
    moves.push({ seat: s.turn, action: a });
    s = step(s, a);
  }
  return null;
}

/**
 * How well a layout explains how everyone played: each seat's tiles in it at the start (what it holds now and what it
 * has played), the hand replayed from `start`, and each play by another seat that a bot holding those tiles wouldn't
 * have made counting `MISFIT` against it.
 */
export function fitOf(start: GameState, moves: readonly Made[], world: GameState): number {
  const dealt = world.hands.map((h, seat) => [
    ...h,
    ...moves.flatMap((m) => (m.seat === seat && m.action.type === "play" ? [m.action.tile] : [])),
  ]);
  let s: GameState = { ...start, hands: dealt as unknown as GameState["hands"] };
  let weight = 1;
  for (const m of moves) {
    if (m.seat !== 0 && m.action.type === "play") {
      const would = botMove(s);
      if (would?.type !== "play" || would.tile !== m.action.tile) weight *= MISFIT;
    }
    s = step(s, m.action);
  }
  return weight;
}

/** Who took the trick led with `off`: 0 the bidder's side (1 when a partner), else -1. */
export function trickWith(s: GameState, off: Tile): { ours: boolean; partner: boolean } {
  let t = step(s, { type: "play", tile: off });
  const tricks = t.tricks.length;
  while (t.phase === "play" && t.tricks.length === tricks) {
    const a = botMove(t);
    if (a === undefined) break;
    t = step(t, a);
  }
  const winner = t.tricks[tricks]?.winner ?? 1;
  return { ours: winner % 2 === 0, partner: winner % 2 === 0 && winner !== 0 };
}

/** The suits each seat has shown it can't follow, from the tricks played so far. */
export function voidsOf(s: GameState, c: Contract): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const plays of s.tricks.map((t) => t.plays)) {
    const lead = plays[0];
    if (lead === undefined) continue;
    const suit = ledSuit(lead.tile, c);
    for (const p of plays.slice(1))
      if (!follows(p.tile, suit, c)) out.set(p.seat, [...(out.get(p.seat) ?? []), JSON.stringify(suit)]);
  }
  return out;
}

/** A layout of the other seats' tiles that fits their counts and every void shown, or null if none was found. */
function layout(s: GameState, c: Contract, rng: RngState): [GameState, RngState] | null {
  const hidden = s.hands.slice(1).flat();
  const voids = voidsOf(s, c);
  let r = rng;
  for (let tries = 0; tries < 200; tries++) {
    const [deck, next] = shuffle(hidden, r);
    r = next;
    let at = 0;
    const hands = s.hands.map((h, seat) => (seat === 0 ? h : deck.slice(at, (at += h.length))));
    const fits = hands.every((h, seat) =>
      h.every((t) => !(voids.get(seat) ?? []).some((v) => follows(t, JSON.parse(v), c))),
    );
    if (fits) return [{ ...s, hands: hands as unknown as GameState["hands"] }, r];
  }
  return null;
}

/** How a reading weighs the layouts it samples: how many, and each one's weight (1 for every layout: voids only). */
export interface Weighing {
  readonly layouts: number;
  weigh(world: GameState): number;
}

export const one = (yes: boolean): number => (yes ? 1 : 0);

/** The layouts a reading samples, each with its weight. */
export type Worlds = readonly (readonly [GameState, number])[];

export function worldsOf(s: GameState, c: Contract, rng: RngState, how: Weighing): Worlds {
  const worlds: [GameState, number][] = [];
  let r = rng;
  for (let w = 0; w < how.layouts; w++) {
    const got = layout(s, c, r);
    if (got === null) break;
    worlds.push([got[0], how.weigh(got[0])]);
    r = got[1];
  }
  return worlds;
}

/** Reading the table: each off's chance, over sampled layouts, that the bidder's side takes it (a partner, tie-break). */
export function readOffs(s: GameState, c: Contract, offs: readonly Tile[], worlds: Worlds): Map<Tile, number> {
  const total = worlds.reduce((sum, [, weight]) => sum + weight, 0);
  const out = new Map<Tile, number>();
  for (const off of offs) {
    let score = 0;
    for (const [w, weight] of worlds) {
      const t = trickWith(w, off);
      score += weight * ((t.ours ? 1 : 0) + (t.partner ? 0.01 : 0));
    }
    out.set(off, total === 0 ? 0 : score / total);
  }
  return out;
}

/** The top tile out in the other hands that beats `off`, or undefined when nothing out beats it. */
export function topBeater(s: GameState, c: Contract, off: Tile): Tile | undefined {
  const suit = ledSuit(off, c);
  const beats = s.hands
    .slice(1)
    .flat()
    .filter((t) => follows(t, suit, c) && rankIn(t, suit, c) > rankIn(off, suit, c));
  return beats.reduce<Tile | undefined>(
    (a, b) => (a === undefined || rankIn(b, suit, c) > rankIn(a, suit, c) ? b : a),
    undefined,
  );
}

/** The seat a reading thinks holds `tile`: the one holding it in the most (weighted) layouts. */
export function holderOf(worlds: Worlds, tile: Tile): number {
  const weight = new Map<number, number>();
  for (const [w, x] of worlds) {
    const seat = w.hands.findIndex((h) => h.includes(tile));
    weight.set(seat, (weight.get(seat) ?? 0) + x);
  }
  return [...weight].reduce((a, b) => (b[1] > a[1] ? b : a), [-1, -1])[0];
}

/** The guesses at each off's top beater: made, right by voids, right by play, and blind (hundredths). */
export function guessed(s: GameState, c: Contract, offs: readonly Tile[], read: Worlds, told: Worlds): number[] {
  const voids = voidsOf(s, c);
  let [made, voidsRight, playRight, blind] = [0, 0, 0, 0];
  for (const off of offs) {
    const top = topBeater(s, c, off);
    if (top === undefined) continue;
    const truth = s.hands.findIndex((h) => h.includes(top));
    const key = JSON.stringify(ledSuit(off, c));
    const could = s.hands.filter((h, seat) => seat !== 0 && h.length > 0 && !voids.get(seat)?.includes(key));
    made += 1;
    voidsRight += one(holderOf(read, top) === truth);
    playRight += one(holderOf(told, top) === truth);
    blind += Math.round(100 / Math.max(1, could.length));
  }
  return [made, voidsRight, playRight, blind];
}

/** The off a reading picks: its likeliest. */
export const pickOf = (offs: readonly Tile[], read: ReadonlyMap<Tile, number>): Tile =>
  offs.reduce((a, b) => ((read.get(b) ?? 0) > (read.get(a) ?? 0) ? b : a));
