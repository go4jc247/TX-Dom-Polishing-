// How the tiles get from one frame to the next. The page keeps one element per tile of the game's set (28 for Texas
// 42, 36 for Tennessee 51, 22 for Texas Moon), all of them always on the table, and never makes or drops one during a
// game, so nothing can appear out of nowhere: every change is an element moving, turning or flipping.
//
// Each sprite is shown by an element. A sprite keeps the element it had under the same key. A tile that turns face up
// (played, or shown) takes an element its seat's hidden tiles no longer need, so it flips out of that seat's hand. Any
// other sprite takes one of the elements left over. A new deal gathers every tile into a pile at the LEAD box, face
// down, and deals them out from there; at the pile every tile looks the same, so which element goes where is free.

import { GAMES } from "../../engine/games.ts";
import type { Seat } from "../../engine/seats.ts";
import type { Tile } from "../../engine/tiles.ts";
import { isTrump } from "../../engine/core/contract.ts";
import type { Geometry, Point } from "./layout/frame.ts";
import type { Route } from "./routes.ts";
import { routed } from "./routes.ts";
import type { Area, Sprite } from "./sprites.ts";
import { sprites } from "./sprites.ts";
import type { Table } from "./table.ts";

/** How an element is drawn: where, turned how far, how big, and which side up. */
export interface Pose extends Point {
  /** Turn in degrees; a move may add whole circles to turn the short way. */
  readonly rot: number;
  readonly scale: number;
  readonly face: Tile | null;
  readonly trump: boolean;
  readonly dim: boolean;
  readonly glow: boolean;
  /** A tile a lay-down rests on (sprites.ts). */
  readonly claimed?: boolean;
  /** Stacking order: higher lies on top. */
  readonly z: number;
}

/**
 * One element's move: from its pose now to its new one, starting after `delay`; straight there, or along a route
 * (routes.ts), in `ms` all told either way.
 */
export interface Move {
  readonly id: number;
  readonly from: Pose;
  readonly to: Pose;
  readonly ms: number;
  readonly delay: number;
  readonly route?: Route;
}

/** Moves that run together. A transition is one step, or two for a new deal (gather, then deal). */
export type Step = readonly Move[];

/** What is drawn: the element showing each sprite's key, every element's pose and where its tile lies, and the hand. */
export interface Cast {
  readonly ids: ReadonlyMap<string, number>;
  readonly poses: readonly Pose[];
  readonly areas: readonly Area[];
  readonly handNo: number;
}

/** A move takes BASE_MS plus PER_PX_MS for each pixel it travels, up to MAX_MS; a flip takes at least FLIP_MS. */
export const BASE_MS = 180;
export const PER_PX_MS = 0.5;
export const MAX_MS = 450;
export const FLIP_MS = 320;
/** Dealt tiles leave the pile this far apart. */
export const DEAL_GAP_MS = 12;
/** Every one of `n` elements' tiles on the pile. */
function piledAreas(n: number): Area[] {
  return Array.from({ length: n }, () => "pile");
}

/** The table drawn as it is, with elements in sprite order. */
export function cast(table: Table, geo: Geometry): Cast {
  const list = sprites(table, geo);
  const ids = new Map(list.map((s, i) => [s.key, i]));
  return { ids, poses: posesOf(list, ids, table), areas: list.map((s) => s.area), handNo: table.handNo };
}

/**
 * Every tile face down on the pile, as drawn before the first deal a screen shows: the deal to `table` then plays out
 * from it. Its hand number is one no table has, so the transition to `table` deals.
 */
export function pile(table: Table, geo: Geometry): Cast {
  const { ids, poses } = cast(table, geo);
  return { ids, poses: piled(poses, geo), areas: piledAreas(poses.length), handNo: -1 };
}

/** The moves from what is drawn to `table`, and what is drawn after them (turned as the moves left them). */
export function transition(was: Cast, table: Table, geo: Geometry): { readonly cast: Cast; readonly steps: Step[] } {
  const list = sprites(table, geo);
  const ids = assign(was.ids, list);
  const poses = posesOf(list, ids, table);
  const shows = new Map(list.map((s) => [ids.get(s.key) ?? -1, s]));
  const areas = Array.from({ length: list.length }, (_, id) => shows.get(id)?.area ?? "pile");
  const scene = { table, geo, shows, duration };
  const steps: Step[] = [];
  if (table.handNo === was.handNo)
    steps.push(
      routed(
        moves(was.poses, poses, () => 0),
        was.areas,
        areas,
        scene,
      ),
    );
  else {
    const gather = moves(was.poses, piled(was.poses, geo), () => 0);
    const order = dealOrder(list, ids, GAMES[table.game].seatRing.seats);
    const deal = moves(
      gather.map((m) => m.to),
      poses,
      (id) => order.get(id) ?? 0,
    );
    const piledAll = piledAreas(list.length);
    steps.push(routed(gather, was.areas, piledAll, scene), routed(deal, piledAll, areas, scene));
  }
  const last = steps.at(-1) ?? [];
  return { cast: { ids, poses: last.map((m) => m.to), areas, handNo: table.handNo }, steps };
}

/** Whether a face-up tile is marked trump: under the trump named, or in your hand under the trump you are trying. */
function marked(s: Sprite, table: Table): boolean {
  if (s.face === null) return false;
  if (table.contract !== null) return isTrump(s.face, table.contract);
  const tried = s.area === "hand" && s.from === table.seat ? table.tried : undefined;
  return tried !== undefined && isTrump(s.face, tried);
}

/** Every element's pose, by element: one element per sprite, as every tile of the set is on the table. */
function posesOf(list: readonly Sprite[], ids: ReadonlyMap<string, number>, table: Table): Pose[] {
  const poses = new Map<number, Pose>();
  list.forEach((s, z) => {
    const id = ids.get(s.key);
    if (id === undefined) throw new Error(`no element for ${s.key}`);
    const trump = marked(s, table);
    poses.set(id, {
      x: s.x,
      y: s.y,
      rot: s.rot,
      scale: s.scale,
      face: s.face,
      trump,
      dim: s.dim,
      glow: s.glow,
      claimed: s.claimed === true,
      z,
    });
  });
  return Array.from({ length: list.length }, (_, id) => {
    const pose = poses.get(id);
    if (pose === undefined) throw new Error(`element ${id} shows no tile`);
    return pose;
  });
}

/** The hidden tile keys ("h2-4") of a seat, in row order. */
function hiddenOf(keys: Iterable<string>, seat: Seat): string[] {
  const prefix = `h${seat}-`;
  return [...keys].filter((k) => k.startsWith(prefix)).sort((a, b) => indexOf(a) - indexOf(b));
}

function indexOf(key: string): number {
  return Number(key.slice(key.indexOf("-") + 1));
}

/** The element for each sprite: its own, or one its seat's hidden tiles gave up, or one left over. */
export function assign(was: ReadonlyMap<string, number>, list: readonly Sprite[]): Map<string, number> {
  const ids = new Map<string, number>();
  const keys = new Set(list.map((s) => s.key));
  const free = new Set(was.values());
  const take = (key: string, id: number): void => {
    ids.set(key, id);
    free.delete(id);
  };
  for (const s of list) {
    const id = was.get(s.key);
    if (id !== undefined) take(s.key, id);
  }
  const givenBy = (seat: Seat): number[] =>
    hiddenOf(was.keys(), seat).flatMap((k) => (keys.has(k) ? [] : (was.get(k) ?? [])));
  for (const s of list) {
    if (ids.has(s.key) || s.from === null) continue;
    const id = givenBy(s.from).find((i) => free.has(i));
    if (id !== undefined) take(s.key, id);
  }
  for (const s of list) {
    if (ids.has(s.key)) continue;
    const id = Math.min(...free);
    if (!Number.isFinite(id)) throw new Error(`no element left for ${s.key}`);
    take(s.key, id);
  }
  return ids;
}

/** Every element face down on the pile at the LEAD box, the last drawn on top. */
function piled(poses: readonly Pose[], geo: Geometry): Pose[] {
  const at = { x: geo.lead.x + geo.lead.w / 2, y: geo.lead.y + geo.lead.h / 2 };
  return poses.map((p) => ({
    ...at,
    rot: 90,
    scale: geo.played,
    face: null,
    trump: false,
    dim: false,
    glow: false,
    z: p.z,
  }));
}

/**
 * How long each element waits before it leaves the pile: round the table, one tile to each seat in turn. A fresh deal
 * is all hands, each tile either face down under its seat's key or face up (your hand) from its seat, and Texas Moon's
 * widow, which goes in the first round, after the last seat's tile.
 */
function dealOrder(list: readonly Sprite[], ids: ReadonlyMap<string, number>, seats: number): Map<number, number> {
  const delays = new Map<number, number>();
  const dealt = Array.from({ length: seats }, () => 0);
  for (const s of list) {
    const seat = s.from ?? (s.key.startsWith("h") ? Number(s.key.slice(1, 2)) : seats);
    const n = dealt[seat] ?? 0;
    dealt[seat] = n + 1;
    const id = ids.get(s.key);
    if (id !== undefined) delays.set(id, (n * seats + seat) * DEAL_GAP_MS);
  }
  return delays;
}

/** Each element's move from where it is to its new pose, which is turned the short way round from where it is. */
function moves(from: readonly Pose[], to: readonly Pose[], delay: (id: number) => number): Move[] {
  return to.map((end, id) => {
    const start = from[id] ?? end;
    const turned = { ...end, rot: end.rot + 360 * Math.round((start.rot - end.rot) / 360) };
    return { id, from: start, to: turned, ms: duration(start, turned), delay: delay(id) };
  });
}

/** How long a step takes: until its last move ends. */
export function stepMs(step: Step): number {
  return Math.max(0, ...step.map((m) => m.delay + m.ms));
}

/** How long a move takes: longer the further it goes, and long enough to see a flip. Zero when nothing moves. */
export function duration(from: Pose, to: Pose): number {
  const travel = Math.hypot(to.x - from.x, to.y - from.y);
  const flips = (from.face === null) !== (to.face === null);
  const still = travel < 0.5 && Math.abs(to.rot - from.rot) < 0.5 && Math.abs(to.scale - from.scale) < 0.001;
  if (still && !flips) return 0;
  const ms = Math.min(MAX_MS, BASE_MS + PER_PX_MS * travel);
  return Math.round(flips ? Math.max(ms, FLIP_MS) : ms);
}
