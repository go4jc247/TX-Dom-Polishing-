// The route builders on their own: where each leg goes, how `route` puts legs together (the time shared out, the end
// pose kept, the speeds matched through each waypoint as far as the path goes on the same way), and the curves.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Seat } from "../../../src/engine/seats.ts";
import type { Tile } from "../../../src/engine/tiles.ts";
import { view } from "../../../src/engine/t42/view.ts";
import { atPlace, tagBox } from "../../../src/client/ui/layout/frame.ts";
import type { Curve, Leg } from "../../../src/client/ui/routes.ts";
import {
  above,
  down,
  dropInto,
  EMPHASIZED,
  easedAt,
  GATHER_SPREAD,
  hold,
  LAND_GAP_MS,
  PAUSE_MS,
  route,
  routed,
  toward,
} from "../../../src/client/ui/routes.ts";
import type { Area, Sprite } from "../../../src/client/ui/sprites.ts";
import { placeOf } from "../../../src/client/ui/sprites.ts";
import type { Move, Pose } from "../../../src/client/ui/stage.ts";
import { duration } from "../../../src/client/ui/stage.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { opening } from "./games.ts";
import { PHONE as GEO } from "./phone.ts";

const PLAYED: Pose = { x: 200, y: 400, rot: 90, scale: 0.9, face: "63", trump: false, dim: false, glow: false, z: 30 };
const CELL: Pose = { ...PLAYED, x: 40, y: 60, rot: 0, scale: 0.3, z: 2 };
const MOVE: Move = { id: 7, from: PLAYED, to: CELL, ms: 400, delay: 0 };

function close(a: number, b: number, label: string): void {
  assert.ok(Math.abs(a - b) < 1e-9, `${label}: ${a} is not ${b}`);
}

/** The speed a leg starts or ends at, in pixels a millisecond, from its curve's slope there. */
function speedAt(curve: Curve, length: number, ms: number, end: boolean): number {
  const [x1, y1, x2, y2] = curve;
  return (length / ms) * (end ? (1 - y2) / (1 - x2) : y1 / x1);
}

function distance(a: Pose, b: Pose): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

test("toward heads part of the way to a point, still turned and sized as it was", () => {
  const pose = toward({ x: 200, y: 700 }, 1 / 3, 120).to(PLAYED, CELL);
  assert.deepEqual(pose, { ...PLAYED, y: 500 });
});

test("dropInto arrives above the end pose, turned and sized as it lies there, then comes straight down into it", () => {
  const [over, fall] = dropInto(12, 200, 100);
  if (over === undefined || fall === undefined) throw new Error("dropInto gives two legs");
  assert.deepEqual(over.to(PLAYED, CELL), { ...CELL, y: CELL.y - 12 });
  assert.deepEqual(fall.to(over.to(PLAYED, CELL), CELL), CELL);
  assert.deepEqual([over.ms, fall.ms], [200, 100]);
  assert.deepEqual(above(12, 200).to(PLAYED, CELL), over.to(PLAYED, CELL));
});

test("a route's legs share out its time, pass their waypoints, and end at the move's own end pose", () => {
  const legs = [toward({ x: 200, y: 700 }, 1 / 3, 150), ...dropInto(12, 300, 110)];
  const m = route(MOVE, legs);
  assert.equal(m.ms, 560);
  assert.deepEqual([m.id, m.from, m.to, m.delay], [MOVE.id, PLAYED, CELL, 0], "the end pose stays the move's");
  const via = m.route?.via ?? [];
  assert.deepEqual(
    via.map((w) => w.pose),
    [
      { ...PLAYED, y: 500 },
      { ...CELL, y: 48 },
    ],
  );
  const shares = via.map((w) => w.share);
  close(shares[0] ?? 0, 150 / 560, "first leg");
  close(shares[1] ?? 0, 300 / 560, "second leg");
  const left = 1 - shares.reduce((sum, s) => sum + s, 0);
  close(left, 110 / 560, "the last leg takes what the waypoints leave");
  assert.ok(left > 0);
});

test("fewer than two legs, or no time, leaves the move straight", () => {
  assert.equal(route(MOVE, [down(200)]), MOVE);
  assert.equal(route(MOVE, []), MOVE);
  assert.equal(route(MOVE, [toward({ x: 0, y: 0 }, 0.5, 0), down(0)]), MOVE);
});

test("a route keeps its speed through a waypoint where it goes straight on, and starts and ends on its own curves", () => {
  const ahead = { ...PLAYED, x: 400 };
  const legs: Leg[] = [toward({ x: 600, y: 400 }, 0.5, 100), down(300)];
  const m = route({ ...MOVE, to: ahead }, legs);
  const via = m.route?.via ?? [];
  const first = via[0];
  const last = m.route?.last;
  if (first === undefined || last === undefined) throw new Error("not routed");
  const a = distance(PLAYED, first.pose);
  const b = distance(first.pose, ahead);
  close(speedAt(first.curve, a, 100, true), speedAt(last, b, 300, false), "the same speed either side");
  close(speedAt(first.curve, a, 100, true), Math.min(a / 100, b / 300), "the slower leg's average speed");
  assert.equal(first.curve[1], legs[0]?.curve[1], "it leaves from rest as its first leg says");
  assert.equal(last[3], legs[1]?.curve[3], "it lands as its last leg says");
});

test("a route that turns back stops at the waypoint, and one round a right angle too", () => {
  for (const to of [
    { ...PLAYED, y: 100 },
    { ...PLAYED, x: 500, y: 500 },
  ]) {
    const m = route({ ...MOVE, to }, [toward({ x: 200, y: 700 }, 1 / 3, 150), down(300)]);
    const first = m.route?.via[0];
    const last = m.route?.last;
    if (first === undefined || last === undefined) throw new Error("not routed");
    close(speedAt(first.curve, 100, 150, true), 0, "it slows to a stop");
    close(speedAt(last, 1, 300, false), 0, "and sets off from one");
  }
});

test("a curve gives the share done: none at the start, all at the end, emphasized well ahead at half time", () => {
  assert.equal(easedAt(EMPHASIZED, 0), 0);
  assert.equal(easedAt(EMPHASIZED, 1), 1);
  assert.ok(easedAt(EMPHASIZED, 0.5) > 0.8);
  close(easedAt([0, 0, 1, 1], 0.25), 0.25, "the straight curve");
  let last = 0;
  for (let x = 0; x <= 1; x += 0.05) {
    const y = easedAt([0.5, 0, 0.8, 0.5], x);
    assert.ok(y >= last, `a fall never goes back (${x})`);
    last = y;
  }
});

test("a leg that takes no time is left out of the route", () => {
  const m = route(MOVE, [toward({ x: 200, y: 700 }, 1 / 3, 0), ...dropInto(12, 300, 110)]);
  assert.equal(m.ms, 410);
  assert.deepEqual(
    m.route?.via.map((w) => w.pose),
    [{ ...CELL, y: 48 }],
  );
  for (const n of [...(m.route?.via[0]?.curve ?? []), ...(m.route?.last ?? [])]) assert.ok(Number.isFinite(n));
});

const BASE = fromView(view(opening(1).state, 0));

/** The moves of tricks just taken, one element per tile, and the scene they go to: from the table to a cell. */
function taken(tricks: readonly { readonly tiles: readonly Tile[]; readonly winner: Seat }[], ms: number) {
  const plays = tricks.map((t) => t.tiles.map((tile, i) => ({ seat: (i % 6) as Seat, tile })));
  const table = { ...BASE, tricks: tricks.map((t, k) => ({ plays: plays[k] ?? [], winner: t.winner, points: 0 })) };
  const all = plays.flat();
  const step: Move[] = all.map((_, id) => ({ ...MOVE, id, from: { ...PLAYED, x: 100 + 20 * id }, ms }));
  const shows = new Map<number, Sprite>(
    all.map((p, id) => [id, { ...CELL, key: p.tile, from: p.seat, area: "history" }] as const),
  );
  const was: Area[] = all.map(() => "trick");
  const now: Area[] = all.map(() => "history");
  return { step, scene: { table, geo: GEO, shows, duration }, was, now };
}

test("a trick of many tiles pauses together at the tag, then lands them LAND_GAP_MS apart", () => {
  const { step, scene, was, now } = taken([{ tiles: ["66", "65", "64", "63", "62", "61"], winner: 1 }], 200);
  const out = routed(step, was, now, scene);
  const ends = out.map((m) => m.delay + m.ms).sort((a, b) => a - b);
  ends.slice(1).forEach((end, i) => close(end - (ends[i] ?? 0), LAND_GAP_MS, "landings apart"));
  const pauses = out.map((m) => {
    const [atTag, held] = m.route?.via ?? [];
    if (atTag === undefined || held === undefined) throw new Error(`element ${m.id} goes straight`);
    assert.deepEqual(held.pose, atTag.pose, "it stays put through the pause");
    return [atTag.share * m.ms, (atTag.share + held.share) * m.ms];
  });
  for (const [from, to] of pauses) {
    close(from ?? 0, pauses[0]?.[0] ?? 0, "the pause starts as the group arrives");
    close((to ?? 0) - (from ?? 0), PAUSE_MS, "the pause");
  }
});

test("two tricks taken in one frame each gather on their own winner's tag, as they lay, closer together", () => {
  const tricks = [
    { tiles: ["66", "65", "64", "63"] as Tile[], winner: 1 as Seat },
    { tiles: ["55", "54", "53", "52"] as Tile[], winner: 3 as Seat },
  ];
  const { step, scene, was, now } = taken(tricks, 400);
  const out = routed(step, was, now, scene);
  for (const [winner, ids] of [
    [1, [0, 1, 2, 3]],
    [3, [4, 5, 6, 7]],
  ] as const) {
    const spot = atPlace(GEO.tags, placeOf(winner, scene.table));
    const tag = tagBox(spot, spot.minW);
    const gathered = ids.map((id) => out[id]?.route?.via[0]?.pose ?? PLAYED);
    const mean = (values: readonly number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;
    close(mean(gathered.map((p) => p.x)), tag.x + tag.w / 2, `trick won by ${winner}: centred on the tag`);
    close(mean(gathered.map((p) => p.y)), tag.y + tag.h / 2, `trick won by ${winner}: centred on the tag`);
    const [a, b] = ids.map((id) => out[id]?.from ?? PLAYED);
    const [p, q] = gathered;
    close((q?.x ?? 0) - (p?.x ?? 0), ((b?.x ?? 0) - (a?.x ?? 0)) * GATHER_SPREAD, "laid out as on the table, closer");
  }
});

test("a hold stays where the element is, and the legs either side arrive at rest and leave from rest", () => {
  assert.deepEqual(hold(300).to(PLAYED, CELL), PLAYED);
  const ahead = { ...PLAYED, x: 600 };
  const m = route({ ...MOVE, to: ahead }, [toward({ x: 400, y: 400 }, 1, 100), hold(300), down(100)]);
  const [there, held] = m.route?.via ?? [];
  const last = m.route?.last;
  if (there === undefined || held === undefined || last === undefined) throw new Error("not routed");
  assert.equal(m.ms, 500);
  assert.deepEqual(held.pose, there.pose);
  close(held.share, 300 / 500, "the hold's time");
  close(speedAt(there.curve, 200, 100, true), 0, "it arrives at rest, though the path goes straight on");
  close(speedAt(last, 200, 100, false), 0, "and leaves from rest");
});

test("a move of any other kind goes straight, and so does a tile that stays put", () => {
  const { step, scene, now } = taken([{ tiles: ["66", "65", "64", "63"], winner: 1 }], 400);
  const kinds: Area[] = ["hand", "trick", "history", "trick"];
  const still = step.map((m, id) => (id === 3 ? { ...m, ms: 0 } : m));
  const out = routed(still, kinds, now, scene);
  assert.equal(out[0]?.route, undefined, "hand to history");
  assert.ok(out[1]?.route !== undefined, "trick to history");
  assert.equal(out[2]?.route, undefined, "history to history");
  assert.equal(out[3], still[3], "a trick tile that does not move");
});
