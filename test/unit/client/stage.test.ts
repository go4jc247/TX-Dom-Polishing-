// The stage through real games, frame by frame as the page draws them: every element moves from where the last frame
// left it, exactly, to where the sprites put it, a tile played or shown flips out of its own seat's hidden tiles, a new
// deal gathers everything face down on one pile and deals it out one at a time, turns go the short way, and a move's
// time follows its distance.

import assert from "node:assert/strict";
import { test } from "node:test";
import { SEATS } from "../../../src/engine/t42/table.ts";
import { TN51 } from "../../../src/engine/tn51/ruleset.ts";
import { view } from "../../../src/engine/t42/view.ts";
import type { Geometry } from "../../../src/client/ui/layout/frame.ts";
import { atPlace, TILE_W, tagBox } from "../../../src/client/ui/layout/frame.ts";
import {
  DROP_TILES,
  EXTRA_MS,
  FALL_MS,
  LAND_GAP_MS,
  LEAVE_SHARE,
  MIN_TRAVEL_MS,
  TOWARD_WINNER,
} from "../../../src/client/ui/routes.ts";
import { plan } from "../../../src/client/ui/plan.ts";
import { placeOf, sprites } from "../../../src/client/ui/sprites.ts";
import type { Cast, Pose, Step } from "../../../src/client/ui/stage.ts";
import {
  BASE_MS,
  cast,
  DEAL_GAP_MS,
  duration,
  FLIP_MS,
  MAX_MS,
  PER_PX_MS,
  transition,
} from "../../../src/client/ui/stage.ts";
import type { Table } from "../../../src/client/ui/table.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { randomGame } from "./games.ts";
import { PHONE as G, SIX_SEAT_PHONE, TILES, PHONE_SIDEWAYS as WIDE } from "./phone.ts";

/** Fewer games than the other client tests: every frame of every seat is drawn. */
const STAGE_GAMES = 12;

interface Change {
  readonly was: Cast;
  readonly table: Table;
  readonly cast: Cast;
  readonly steps: readonly Step[];
  readonly label: string;
}

/** Every transition the page draws: each seat's frames through each game, starting from the opening view. */
function each(geo: Geometry, check: (change: Change) => void): void {
  for (let n = 1; n <= STAGE_GAMES; n += 1) {
    for (const seat of SEATS) {
      let drawn: Cast | null = null;
      for (const move of randomGame(n)) {
        drawn ??= cast(fromView(view(move.before, seat)), geo);
        const frames = plan(
          view(move.before, seat),
          { kind: "events", first: 0, events: move.events },
          view(move.after, seat),
        );
        frames.forEach((frame, i) => {
          if (drawn === null) return;
          const next = transition(drawn, frame.table, geo);
          const label = `game ${n}, seat ${seat}, ${move.after.phase}, frame ${i} (${frame.event?.type ?? "view"})`;
          check({ was: drawn, table: frame.table, cast: next.cast, steps: next.steps, label });
          drawn = next.cast;
        });
      }
    }
  }
}

/** Two turns look the same: equal to whole circles. */
function sameTurn(a: number, b: number): boolean {
  const off = (((a - b) % 360) + 360) % 360;
  return off < 0.01 || 360 - off < 0.01;
}

function samePose(a: Pose, b: Pose): boolean {
  return a.x === b.x && a.y === b.y && a.rot === b.rot && a.scale === b.scale && a.face === b.face;
}

test("every element moves from where it was drawn, through each step, to where the sprites put it", () => {
  each(G, ({ was, table, cast: now, steps, label }) => {
    assert.ok(steps.length === 1 || steps.length === 2, label);
    let at = was.poses;
    for (const step of steps) {
      assert.deepEqual(
        step.map((m) => m.id),
        Array.from({ length: TILES }, (_, i) => i),
        label,
      );
      step.forEach((m) => {
        const before = at[m.id];
        if (before === undefined) throw new Error(`${label}: element ${m.id} was not drawn`);
        assert.ok(samePose(m.from, before), `${label}: element ${m.id} jumped`);
      });
      at = step.map((m) => m.to);
    }
    assert.deepEqual(now.poses, at, label);
    const list = sprites(table, G);
    assert.equal(now.ids.size, TILES, label);
    list.forEach((s, z) => {
      const pose = now.poses[now.ids.get(s.key) ?? -1];
      if (pose === undefined) throw new Error(`${label}: ${s.key} has no element`);
      assert.deepEqual(
        [pose.x, pose.y, pose.scale, pose.face, pose.dim, pose.glow, pose.z],
        [s.x, s.y, s.scale, s.face, s.dim, s.glow, z],
        `${label}: ${s.key}`,
      );
      assert.ok(sameTurn(pose.rot, s.rot), `${label}: ${s.key} turned ${pose.rot}, not ${s.rot}`);
    });
  });
});

test("a tile played or shown from a hidden hand flips out of that seat's hidden tiles", () => {
  let seen = 0;
  each(G, ({ was, table, cast: now, label }) => {
    if (table.handNo !== was.handNo) return;
    const keyOf = new Map([...was.ids].map(([k, id]) => [id, k]));
    const freed = (seat: number): number =>
      [...was.ids.keys()].filter((k) => k.startsWith(`h${seat}-`) && !now.ids.has(k)).length;
    for (const s of sprites(table, G)) {
      if (s.from === null || was.ids.has(s.key) || freed(s.from) === 0) continue;
      const before = keyOf.get(now.ids.get(s.key) ?? -1);
      assert.ok(before?.startsWith(`h${s.from}-`), `${label}: ${s.key} came from ${before}, not seat ${s.from}`);
      seen += 1;
    }
  });
  assert.ok(seen > 0, "no hidden tile was ever played");
});

test("a new deal gathers every tile face down on one pile, then deals them out one at a time", () => {
  let deals = 0;
  each(G, ({ was, table, steps, label }) => {
    if (table.handNo === was.handNo) return;
    deals += 1;
    assert.equal(steps.length, 2, label);
    const [gather, deal] = steps;
    if (gather === undefined || deal === undefined) return;
    const pile = gather[0]?.to;
    for (const m of gather) {
      assert.equal(m.delay, 0, label);
      assert.deepEqual([m.to.x, m.to.y, m.to.face, m.to.scale], [pile?.x, pile?.y, null, pile?.scale], label);
    }
    const delays = deal.map((m) => m.delay).sort((a, b) => a - b);
    assert.deepEqual(
      delays,
      Array.from({ length: TILES }, (_, i) => i * DEAL_GAP_MS),
      label,
    );
  });
  assert.ok(deals > 0, "no deal was drawn");
});

test("a Tennessee 51 deal deals its 36 tiles out one at a time, round the six seats", () => {
  const move = [...randomGame(1, TN51)].find((m) => m.host);
  if (move === undefined) throw new Error("no second deal");
  for (const seat of [0, 4] as const) {
    const was = cast(fromView(view(move.before, seat)), SIX_SEAT_PHONE);
    const table = fromView(view(move.after, seat));
    const { steps } = transition(was, table, SIX_SEAT_PHONE);
    const deal = steps[1];
    if (deal === undefined) throw new Error("no deal step");
    assert.deepEqual(
      deal.map((m) => m.delay).sort((a, b) => a - b),
      Array.from({ length: 36 }, (_, i) => i * DEAL_GAP_MS),
      `seat ${seat}`,
    );
  }
});

test("turns go the short way round, sideways too", () => {
  for (const geo of [G, WIDE]) {
    each(geo, ({ steps, label }) => {
      for (const m of steps.flat()) {
        assert.ok(
          Math.abs(m.to.rot - m.from.rot) <= 180,
          `${label}: element ${m.id} turns ${m.from.rot} to ${m.to.rot}`,
        );
      }
    });
  }
});

const AT: Pose = { x: 100, y: 100, rot: 0, scale: 1, face: "63", trump: false, dim: false, glow: false, z: 0 };

test("a move takes longer the further it goes, up to a limit, and long enough to see a flip", () => {
  assert.equal(duration(AT, AT), 0);
  assert.equal(duration(AT, { ...AT, glow: true, dim: true, z: 4 }), 0);
  assert.equal(duration(AT, { ...AT, x: 400 }), Math.round(BASE_MS + 300 * PER_PX_MS));
  assert.equal(duration(AT, { ...AT, x: 100 + 3000 }), MAX_MS);
  assert.equal(duration(AT, { ...AT, rot: 90 }), BASE_MS);
  assert.equal(duration(AT, { ...AT, face: null }), FLIP_MS);
  assert.equal(duration(AT, { ...AT, x: 3000, face: null }), MAX_MS);
});

function near(a: number, b: number, label: string): void {
  assert.ok(Math.abs(a - b) < 1e-6, `${label}: ${a} is not ${b}`);
}

/** A trick taken's moves: each heads a third of the way toward the winner's tag, then drops into its cell. */
function checkCollect({ table, cast: drawn, steps, label }: Change, geo: Geometry): void {
  const trick = table.tricks.at(-1);
  if (trick === undefined) throw new Error(`${label}: no trick`);
  const spot = atPlace(geo.tags, placeOf(trick.winner, table));
  const tag = tagBox(spot, spot.minW);
  const point = { x: tag.x + tag.w / 2, y: tag.y + tag.h / 2 };
  const depth = DROP_TILES * TILE_W * geo.history.scale;
  const moves = trick.plays.map((p) => ({
    place: placeOf(p.seat, table),
    m: steps[0]?.[drawn.ids.get(p.tile) ?? -1],
  }));
  const leaves = new Set<number>();
  for (const { m } of moves) {
    const [out, over] = m?.route?.via ?? [];
    if (m === undefined || out === undefined || over === undefined)
      throw new Error(`${label}: a trick tile goes straight`);
    near(out.pose.x, m.from.x + (point.x - m.from.x) * TOWARD_WINNER, `${label}: toward the tag`);
    near(out.pose.y, m.from.y + (point.y - m.from.y) * TOWARD_WINNER, `${label}: toward the tag`);
    assert.deepEqual(over.pose, { ...m.to, y: m.to.y - depth }, `${label}: just above its cell, as it lies there`);
    leaves.add(Math.round(out.share * m.ms * 1000));
  }
  assert.equal(leaves.size, 1, `${label}: the tiles head off together`);
  const straight = Math.max(...moves.map(({ m }) => (m === undefined ? 0 : duration(m.from, m.to))));
  const ends = moves.sort((a, b) => a.place - b.place).map(({ m }) => (m?.delay ?? 0) + (m?.ms ?? 0));
  const leave = Math.round(LEAVE_SHARE * straight);
  const first = Math.max(leave + MIN_TRAVEL_MS + FALL_MS, straight + EXTRA_MS - LAND_GAP_MS * (ends.length - 1));
  near(ends[0] ?? 0, first, `${label}: the first lands so the last is a little after a straight move`);
  ends.slice(1).forEach((end, i) => near(end - (ends[i] ?? 0), LAND_GAP_MS, `${label}: landing in seat order`));
}

test("a trick taken heads toward the winner's tag, then each tile drops into its cell; every other move is straight", () => {
  for (const geo of [G, WIDE]) {
    let tricks = 0;
    each(geo, (change) => {
      const collected = change.label.endsWith("(trickWon)");
      if (collected) checkCollect(change, geo);
      tricks += collected ? 1 : 0;
      const trickTiles = new Set<string>(collected ? (change.table.tricks.at(-1)?.plays.map((p) => p.tile) ?? []) : []);
      for (const [key, id] of change.cast.ids) {
        if (trickTiles.has(key)) continue;
        for (const step of change.steps)
          assert.equal(step[id]?.route, undefined, `${change.label}: ${key} goes straight`);
      }
    });
    assert.ok(tricks > 100, `only ${tricks} tricks`);
  }
});
