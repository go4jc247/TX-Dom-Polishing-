// The way a tile takes from one pose to the next when a straight line won't do (R-025). A routed move passes through
// waypoints, each reached in its own share of the move's time on its own easing curve; the tile layer plays them as
// more keyframes on the element's one animation, so cut-ins, pausing and speed work as for any move, and the move's
// cue still sounds at its end.
//
// A route is built from legs (toward, above, down; dropInto is the last two), and `route` joins them so the element
// keeps its speed through a waypoint as far as its path goes on the same way: straight on at full speed, round a
// right angle or back the way it came from a standstill. Which moves take a route is one table, RULES, keyed by where
// the tile lies before and after the move.

import type { Seat } from "../../engine/seats.ts";
import type { Geometry, Point } from "./layout/frame.ts";
import { atPlace, TILE_W, tagBox } from "./layout/frame.ts";
import type { Area, Sprite } from "./sprites.ts";
import { placeOf } from "./sprites.ts";
import type { Move, Pose, Step } from "./stage.ts";
import type { Table } from "./table.ts";

/** An easing curve: the two handles of a CSS cubic-bezier, x1 y1 x2 y2. */
export type Curve = readonly [number, number, number, number];

/** M3 emphasized: a straight move's curve. */
export const EMPHASIZED: Curve = [0.2, 0, 0, 1];

/** A point a routed move passes: its pose there, the share of the move's time to get there, and the curve it takes. */
export interface Waypoint {
  readonly pose: Pose;
  readonly share: number;
  readonly curve: Curve;
}

/** The waypoints, in order, and the curve of the last leg, which takes the share of the time they leave. */
export interface Route {
  readonly via: readonly Waypoint[];
  readonly last: Curve;
}

/**
 * One leg of a route: the pose it goes to from where the element is (`end` is the move's end pose), how long it takes,
 * and its curve. `route` sets the curve's start slope when the leg follows another and its end slope when another
 * follows it, so only a route's first start and last end keep the leg's own.
 */
export interface Leg {
  readonly to: (at: Pose, end: Pose) => Pose;
  readonly ms: number;
  readonly curve: Curve;
}

/** Leaving from rest, and gathering speed. */
const LEAVE: Curve = [0.4, 0, 0.6, 1];
const TRAVEL: Curve = [0.3, 0, 0.6, 1];
/** Falling: faster and faster until it lands, then still. */
const FALL: Curve = [0.5, 0, 0.8, 0.5];

/** Heads `part` of the way from where the element is toward `point`, still turned and sized as it was. */
export function toward(point: Point, part: number, ms: number): Leg {
  return {
    to: (at) => ({ ...at, x: at.x + (point.x - at.x) * part, y: at.y + (point.y - at.y) * part }),
    ms,
    curve: LEAVE,
  };
}

/** Goes to `depth` pixels above the end pose, turned and sized as it will lie there. */
export function above(depth: number, ms: number): Leg {
  return { to: (_, end) => ({ ...end, y: end.y - depth }), ms, curve: TRAVEL };
}

/** Comes down into the end pose, falling. */
export function down(ms: number): Leg {
  return { to: (_, end) => end, ms, curve: FALL };
}

/** Arrives `depth` pixels above the end pose in `travelMs`, then falls straight down into it in `fallMs`. */
export function dropInto(depth: number, travelMs: number, fallMs: number): Leg[] {
  return [above(depth, travelMs), down(fallMs)];
}

/**
 * The move along the legs: as long as they are together, through where each leaves it, ending at its own end pose. A
 * leg that takes no time is left out: nothing can be seen of it.
 */
export function route(move: Move, timed: readonly Leg[]): Move {
  const legs = timed.filter((leg) => leg.ms > 0);
  const ms = legs.reduce((sum, leg) => sum + leg.ms, 0);
  if (legs.length < 2 || ms <= 0) return move;
  const poses: Pose[] = [move.from];
  legs.forEach((leg, i) => poses.push(i === legs.length - 1 ? move.to : leg.to(poses[i] ?? move.from, move.to)));
  const curves = joined(legs, poses);
  const via = legs.slice(0, -1).map((leg, i) => ({
    pose: poses[i + 1] ?? move.to,
    share: leg.ms / ms,
    curve: curves[i] ?? leg.curve,
  }));
  return { ...move, ms, route: { via, last: curves.at(-1) ?? EMPHASIZED } };
}

/**
 * Each leg's curve with its slopes set where it meets another: the speed through a waypoint is the slower leg's
 * average speed times how far the path goes on the same way (the cosine of its turn, none when it turns back).
 */
function joined(legs: readonly Leg[], poses: readonly Pose[]): Curve[] {
  const span = (i: number): Point => {
    const a = poses[i] ?? { x: 0, y: 0 };
    const b = poses[i + 1] ?? a;
    return { x: b.x - a.x, y: b.y - a.y };
  };
  const speeds = legs.map((leg, i) => Math.hypot(span(i).x, span(i).y) / leg.ms);
  const through = legs.slice(1).map((_, i) => {
    const a = span(i);
    const b = span(i + 1);
    const lengths = Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y);
    const straight = lengths === 0 ? 0 : Math.max(0, (a.x * b.x + a.y * b.y) / lengths);
    return Math.min(speeds[i] ?? 0, speeds[i + 1] ?? 0) * straight;
  });
  return legs.map((leg, i) => {
    const [x1, y1, x2, y2] = leg.curve;
    const speed = speeds[i] ?? 0;
    const start = i === 0 || speed === 0 ? null : (through[i - 1] ?? 0) / speed;
    const end = i === legs.length - 1 || speed === 0 ? null : (through[i] ?? 0) / speed;
    return [x1, start === null ? y1 : x1 * start, x2, end === null ? y2 : 1 - (1 - x2) * end];
  });
}

/** The share of a leg done at time share `x` along its curve. */
export function easedAt(curve: Curve, x: number): number {
  if (x <= 0 || x >= 1) return Math.min(1, Math.max(0, x));
  const [x1, y1, x2, y2] = curve;
  const at = (a: number, b: number, s: number): number => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i += 1) {
    const mid = (lo + hi) / 2;
    if (at(x1, x2, mid) < x) lo = mid;
    else hi = mid;
  }
  return at(y1, y2, (lo + hi) / 2);
}

/** What a rule may look at: the table the frame ends on, its layout, and the sprite each element shows on it. */
export interface Scene {
  readonly table: Table;
  readonly geo: Geometry;
  readonly shows: ReadonlyMap<number, Sprite>;
}

/** A kind of move, by where its tile lies before and after, and the moves of that kind routed, all together. */
interface Rule {
  readonly from: Area;
  readonly to: Area;
  readonly route: (moves: readonly Move[], scene: Scene) => Move[];
}

/** A trick taken heads this much of the way toward the winner's tag before it goes to the history. */
export const TOWARD_WINNER = 1 / 3;
/** It goes that way for this share of the longest straight move it replaces. */
export const LEAVE_SHARE = 0.3;
/** The last tile lands this much later than the straight moves would have ended (more if a trick has many tiles). */
export const EXTRA_MS = 150;
/** The tiles land this far apart, in seat order from yours. */
export const LAND_GAP_MS = 40;
/** Each falls the last part of its way, from this many tile widths (at the history's size) above its cell. */
export const DROP_TILES = 1;
/** How long the fall takes. */
export const FALL_MS = 130;
/** However many tiles a trick has, each takes at least this long between leaving and falling. */
export const MIN_TRAVEL_MS = 120;

/** Every kind of move that takes a route; any other goes straight. */
const RULES: readonly Rule[] = [{ from: "trick", to: "history", route: collect }];

/**
 * Tricks taken: each trick's tiles head together toward its winner's name tag, then each comes to just above its own
 * cell in the trick history and drops into it, landing one after another in seat order. (A frame skipped to can take
 * more than one trick at once.)
 */
function collect(moves: readonly Move[], scene: Scene): Move[] {
  return scene.table.tricks.flatMap((trick) => {
    const tiles = new Set<string>(trick.plays.map((p) => p.tile));
    const taken = moves.filter((m) => tiles.has(scene.shows.get(m.id)?.key ?? ""));
    return taken.length === 0 ? [] : toWinner(taken, trick.winner, scene);
  });
}

/** One trick's tiles, toward the tag of `winner`, then down into their cells. */
function toWinner(moves: readonly Move[], winner: Seat, scene: Scene): Move[] {
  const { table, geo } = scene;
  const spot = atPlace(geo.tags, placeOf(winner, table));
  const tag = tagBox(spot, spot.minW);
  const point = { x: tag.x + tag.w / 2, y: tag.y + tag.h / 2 };
  const longest = Math.max(...moves.map((m) => m.ms));
  const leave = Math.round(LEAVE_SHARE * longest);
  const depth = DROP_TILES * TILE_W * geo.history.scale;
  const order = [...moves].sort((a, b) => seatOrder(a, scene) - seatOrder(b, scene));
  const first = Math.max(leave + MIN_TRAVEL_MS + FALL_MS, longest + EXTRA_MS - LAND_GAP_MS * (order.length - 1));
  return order.map((m, k) => {
    const travel = first + LAND_GAP_MS * k - leave - FALL_MS;
    return route(m, [toward(point, TOWARD_WINNER, leave), ...dropInto(depth, travel, FALL_MS)]);
  });
}

/** Where the seat that played the element's tile sits, counting round from yours. */
function seatOrder(m: Move, scene: Scene): number {
  const from = scene.shows.get(m.id)?.from;
  return from == null ? 0 : placeOf(from, scene.table);
}

/**
 * The step with each move a rule covers routed: `was` and `now` say where each element's tile lies before and after
 * it, by element. Moves that go nowhere stay as they are.
 */
export function routed(step: Step, was: readonly Area[], now: readonly Area[], scene: Scene): Step {
  const out = [...step];
  for (const rule of RULES) {
    const moves = step.filter((m) => m.ms > 0 && was[m.id] === rule.from && now[m.id] === rule.to);
    if (moves.length > 0) for (const m of rule.route(moves, scene)) out[m.id] = m;
  }
  return out;
}
