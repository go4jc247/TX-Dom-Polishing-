// Texas Moon's screen (docs/PLAN-TN51-MOON.md, Layouts) on phone, tablet and desktop sizes, upright and sideways,
// through real games: the cross with the widow at the top, every tile, tag and box inside the safe area and apart
// (R-021); three score boxes under the history upright and down the side panel sideways; each winner's tricks grouped
// in seat order inside the history, centred on that player's score box where there is room, with a strip along the
// group; the widow's caption under it, clear of everything else.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Seat } from "../../../src/engine/seats.ts";
import { seatsOf } from "../../../src/engine/seats.ts";
import { MOON_SEAT_RING } from "../../../src/engine/moon/state.ts";
import { boardOf } from "../../../src/client/ui/boards.ts";
import { groupStarts, historySlots, historyStrips } from "../../../src/client/ui/history.ts";
import type { Box, Geometry, History, Point } from "../../../src/client/ui/layout/frame.ts";
import { cellAt, cellSize, tagBox, TILE_H, TILE_W } from "../../../src/client/ui/layout/frame.ts";
import { boxCorners } from "../../../src/client/ui/layout/polygons.ts";
import { inside, overlap } from "./boxes.ts";
import { moonTables as tables } from "./games.ts";
import { SCREENS } from "./phone.ts";
import {
  assertApart,
  assertFixedPartsFit,
  assertCutoutsClearOfTags,
  assertTableFits,
  screensFor,
} from "./table-checks.ts";

const MOON_BOARD = boardOf("moon");
const SEATS: readonly Seat[] = seatsOf(MOON_SEAT_RING);
/** The screens of R-021 (and the plan's Layouts), which a phone's Texas Moon must fit without anything touching. */
const PHONES = ["375x667", "390x844", "430x932", "820x1180", "667x375", "844x390", "932x430", "1180x820", "568x320"];
const GEOMETRIES = screensFor(MOON_BOARD, SCREENS);
const MUST_FIT = GEOMETRIES.filter(({ g }) => PHONES.includes(`${g.w}x${g.h}`));

/** The widow's tile, lying flat at the played tiles' size, and its caption. */
function widowBoxes(g: Geometry): Box[] {
  const widow = g.widow;
  if (widow === null) throw new Error("Texas Moon's table has a widow spot");
  const w = TILE_H * g.played;
  const h = TILE_W * g.played;
  return [{ x: widow.tile.x - w / 2, y: widow.tile.y - h / 2, w, h }, widow.caption];
}

test("a Texas Moon screen has three places, seven slots of three cells, and a widow spot", () => {
  for (const { g } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    assert.equal(g.tags.length, 3, label);
    assert.equal(g.rows.length, 3, label);
    assert.equal(g.spots.length, 3, label);
    assert.deepEqual([g.history.slots, g.history.cells], [7, 3], label);
    assert.equal(g.history.groups?.length, 3, label);
    assert.notEqual(g.widow, null, label);
  }
});

test("no bid room covers a score box, where each player's bid shows (D3, R-026)", () => {
  for (const { g } of GEOMETRIES) {
    for (const room of g.bidRooms) assert.ok(!overlap(room, g.scores), `${g.w}x${g.h}: a bid room covers the scores`);
  }
});

test("the fixed parts and the widow fit the safe area without covering each other, on every phone and tablet", () => {
  assert.deepEqual(new Set(MUST_FIT.map(({ g }) => `${g.w}x${g.h}`)), new Set(PHONES));
  for (const screen of MUST_FIT) {
    const { g, safe } = screen;
    const label = `${g.w}x${g.h}`;
    assertFixedPartsFit(screen);
    assertCutoutsClearOfTags(g, label);
    const widow = widowBoxes(g);
    for (const box of widow) assert.ok(inside(box, safe), `${label}: the widow is off the safe area`);
    const parts = [g.menu, g.bones, g.scores, g.history.box, g.lead, g.trump, ...g.tags.map((t) => tagBox(t))];
    assertApart([...parts, ...widow].map(boxCorners), `${label} with the widow`);
    for (const t of g.tags) assert.ok(t.maxW >= 44, `${label}: a tag only ${t.maxW}px wide`);
  }
});

test("the widow lies at the top centre of the table, its caption just under it, above LEAD", () => {
  for (const { g } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    const [tile, caption] = widowBoxes(g);
    if (tile === undefined || caption === undefined) throw new Error(label);
    assert.ok(Math.abs(tile.x + tile.w / 2 - (g.lead.x + g.lead.w / 2)) < 0.5, `${label}: the widow is off the middle`);
    assert.ok(Math.abs(caption.x + caption.w / 2 - (tile.x + tile.w / 2)) < 0.5, `${label}: the caption is off it`);
    assert.ok(
      caption.y >= tile.y + tile.h && caption.y - (tile.y + tile.h) <= 4,
      `${label}: the caption is not under it`,
    );
    assert.ok(caption.y + caption.h < g.lead.y, `${label}: the widow is not above LEAD`);
    assert.ok(Math.abs(tile.y - g.table.y) < 1 || g.sideways, `${label}: the widow is not at the table's top`);
  }
});

test("upright the three score boxes sit under the history across the screen; sideways they stack beside it", () => {
  for (const { g } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    const { box } = g.history;
    if (g.sideways) {
      assert.ok(g.scores.x + g.scores.w < box.x, `${label}: the boxes are not left of the history`);
      assert.ok(g.scores.h >= box.h - 0.5, `${label}: the boxes are shorter than the history`);
      assert.equal(g.scores.y, box.y, label);
    } else {
      assert.ok(g.scores.y > box.y + box.h, `${label}: the boxes are not under the history`);
      assert.equal(g.scores.w, box.w, label);
    }
  }
});

/** Every way seven tricks (or fewer, part way through a hand) can be split among three players. */
function* splits(): Generator<readonly number[]> {
  for (let a = 0; a <= 7; a += 1)
    for (let b = 0; a + b <= 7; b += 1) for (let c = 0; a + b + c <= 7; c += 1) yield [a, b, c];
}

test("every split of the tricks fits the history, the groups in seat order and apart", () => {
  for (const { g, safe } of MUST_FIT) {
    const h = g.history;
    const cell = cellSize(h);
    for (const counts of splits()) {
      const label = `${g.w}x${g.h}, split ${counts.join("/")}`;
      const starts = groupStarts(counts, h.groups ?? [], h.slots);
      const slots = SEATS.flatMap((side) =>
        Array.from({ length: counts[side] ?? 0 }, (_, k) => (starts[side] ?? 0) + k),
      );
      slots.forEach((slot, i) => {
        if (i > 0) assert.ok(slot >= (slots[i - 1] ?? 0) + 1 - 1e-9, `${label}: groups overlap or are out of order`);
        for (const place of [0, 1, 2]) {
          const p = cellAt(h, slot, place);
          const box = { x: p.x - cell.w / 2, y: p.y - cell.h / 2, w: cell.w, h: cell.h };
          assert.ok(inside(box, h.box), `${label}: a cell is out of the history`);
          assert.ok(inside(box, safe), `${label}: a cell is off the safe area`);
        }
      });
    }
  }
});

/** How far along the history a point is: across it upright, down it sideways. */
function along(h: History, p: Point): number {
  return h.across ? p.x : p.y;
}

/** The middle of a player's score box, along the history: three boxes 6px apart fill the scores' length. */
function boxMiddle(g: Geometry, side: number): number {
  const length = g.history.across ? g.scores.w : g.scores.h;
  const each = (length - 12) / 3;
  return along(g.history, g.scores) + side * (each + 6) + each / 2;
}

test("a group with room centres on its player's score box; one without slides only as far as the history's end", () => {
  for (const { g } of GEOMETRIES) {
    const h = g.history;
    const cell = cellSize(h);
    const first = along(h, cellAt(h, 0, 0));
    const last = along(h, cellAt(h, h.slots - 1, 0));
    for (const side of SEATS) {
      const counts = SEATS.map((s) => (s === side ? 1 : 0));
      const start = groupStarts(counts, h.groups ?? [], h.slots)[side] ?? 0;
      const reach = Math.min(Math.max(boxMiddle(g, side), Math.min(first, last)), Math.max(first, last));
      const off = Math.abs(along(h, cellAt(h, start, 0)) - reach);
      assert.ok(
        off <= (h.across ? cell.w : cell.h) / 2 + 1,
        `${g.w}x${g.h}: seat ${side}'s trick is ${off}px off its box`,
      );
    }
  }
});

test("every tile of every move is on screen and covers nothing, the widow included, on every phone and seat", () => {
  let widowsShown = 0;
  for (const table of tables(8)) {
    if (table.widowShown) widowsShown += 1;
    assertTableFits(table, MUST_FIT, `hand ${table.handNo}, seat ${table.seat}, ${table.phase}`);
  }
  assert.ok(widowsShown > 0, "no widow was ever shown");
});

test("each trick goes to its winner's group, and the strips run along the groups in the gap under or beside them", () => {
  let checked = 0;
  for (const table of tables(4)) {
    if (table.tricks.length === 0) continue;
    for (const { g, safe } of MUST_FIT) {
      const label = `${g.w}x${g.h}, ${table.tricks.length} tricks`;
      const slots = historySlots(table, g.history);
      const order = [...table.tricks.keys()].sort((a, b) => (slots[a] ?? 0) - (slots[b] ?? 0));
      const winners = order.map((i) => table.tricks[i]?.winner ?? 0);
      assert.deepEqual(winners, [...winners].sort(), `${label}: the groups are not in seat order`);
      const strips = historyStrips(table, g.history);
      assert.equal(strips.length, new Set(winners).size, label);
      for (const strip of strips) {
        assert.ok(inside(strip.box, safe), `${label}: a strip is off the safe area`);
        assert.ok(
          !overlap(strip.box, g.history.box) && !overlap(strip.box, g.scores),
          `${label}: a strip covers a box`,
        );
      }
      checked += 1;
    }
  }
  assert.ok(checked > 0);
});
