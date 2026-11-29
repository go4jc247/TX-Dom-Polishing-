// The route builders on their own: where each leg goes, how `route` puts legs together (the time shared out, the end
// pose kept, the speeds matched through each waypoint as far as the path goes on the same way), and the curves.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Curve, Leg } from "../../../src/client/ui/routes.ts";
import { above, down, dropInto, EMPHASIZED, easedAt, route, toward } from "../../../src/client/ui/routes.ts";
import type { Move, Pose } from "../../../src/client/ui/stage.ts";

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
