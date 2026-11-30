// Tennessee 51's hexagon on phone, tablet and desktop sizes, upright and sideways, through real games: every tile,
// tag and box is on screen, inside the safe area, and nothing covers anything else, the slanted rows' tiles taken as
// the turned shapes they are. The five rows lie on the hexagon's upper edges facing the middle (a regular hexagon
// upright; sideways its top seat's row beside the menu, never under it), the played tiles lie round LEAD in their
// seats' directions, and the trick history holds six tricks of six tiles, capped at a fifth of the height upright.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Team } from "../../../src/engine/seats.ts";
import { seatsOf } from "../../../src/engine/seats.ts";
import { view } from "../../../src/engine/t42/view.ts";
import { TN51 } from "../../../src/engine/tn51/ruleset.ts";
import type { Box, Geometry, Point, Row } from "../../../src/client/ui/layout/frame.ts";
import { atPlace, historyCell, layout, rowLength, TAG_H, TILE_H } from "../../../src/client/ui/layout/frame.ts";
import { bounds, boxCorners, turnedBox } from "../../../src/client/ui/layout/polygons.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { inside, overlap } from "./boxes.ts";
import { randomGame } from "./games.ts";
import { BAR, safeArea, SCREENS, TN51_BOARD } from "./phone.ts";
import {
  assertApart,
  assertFixedPartsFit,
  assertCutoutsClearOfTags,
  assertTableFits,
  fixedParts,
  screensFor,
  tileShape,
} from "./table-checks.ts";

const PLACES = [0, 1, 2, 3, 4, 5] as const;
const OTHERS = PLACES.slice(1);

/** Every screen from a 375-wide phone up: a 320-wide one is too small for six seats (tested apart, below). */
const GEOMETRIES = screensFor(
  TN51_BOARD,
  SCREENS.filter(([w]) => w !== 320),
);

function centreOf(g: Geometry): Point {
  return { x: g.lead.x + g.lead.w / 2, y: g.lead.y + g.lead.h / 2 };
}

/** The shape a seat's full row covers. */
function rowShape(row: Row): Box {
  return bounds(turnedBox(row, rowLength(row.scale, 6), TILE_H * row.scale, row.rot));
}

test("the fixed parts fit the safe area without covering each other, on every screen", () => {
  for (const screen of GEOMETRIES) {
    assertFixedPartsFit(screen);
    const { g } = screen;
    for (const t of g.tags) assert.ok(t.minW >= 44 && t.maxW >= t.minW, `${g.w}x${g.h}: a tag ${t.minW}..${t.maxW}px`);
  }
});

test("every tile of every move is on screen and covers nothing, on every screen and seat", () => {
  for (let n = 1; n <= 3; n += 1) {
    for (const { after } of randomGame(n, TN51)) {
      for (const seat of seatsOf(TN51.seatRing))
        assertTableFits(fromView(view(after, seat)), GEOMETRIES, `game ${n}, seat ${seat}, ${after.phase}`);
    }
  }
});

/** A row's way out from the middle (the way its tiles' backs face) and its length along that way and across it. */
function outOf(row: Row, centre: Point): { readonly out: number; readonly across: number } {
  const angle = (row.rot * Math.PI) / 180;
  const way = { x: -Math.sin(angle), y: Math.cos(angle) };
  const toward = { x: row.x - centre.x, y: row.y - centre.y };
  return {
    out: (way.x * toward.x + way.y * toward.y) / Math.hypot(toward.x, toward.y),
    across: Math.abs(row.dx * way.x + row.dy * way.y),
  };
}

test("each row faces the middle, turned 60 degrees a place, and the rows lie round the middle in place order", () => {
  for (const { g } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    const centre = centreOf(g);
    const rows = OTHERS.map((place) => atPlace(g.rows, place));
    rows.forEach((row, i) => {
      assert.equal(row.rot, 60 * (i + 1), label);
      const { out, across } = outOf(row, centre);
      assert.ok(out > 0.85, `${label}: row ${i + 1} is not out its way`);
      assert.ok(across < 1e-9, `${label}: row ${i + 1} does not run along its edge`);
    });
    assert.equal(new Set(rows.map((row) => row.scale)).size, 1, `${label}: the seats' rows differ in size`);
    const [lowerLeft, upperLeft, top, upperRight, lowerRight] = rows.map((row) => ({ x: row.x - centre.x, y: row.y }));
    const order = [lowerLeft, upperLeft, top, upperRight, lowerRight].filter((p) => p !== undefined);
    assert.deepEqual(
      order.map((p) => (Math.abs(p.x) < 1 ? "middle" : p.x < 0 ? "left" : "right")),
      ["left", "left", "middle", "right", "right"],
      `${label}: left, left, middle, right, right`,
    );
    assert.ok(order[0] && order[1] && order[0].y > order[1].y, `${label}: the lower left row is lower`);
    assert.ok(order[4] && order[3] && order[4].y > order[3].y, `${label}: the lower right row is lower`);
    assert.ok(
      order.every((p) => (order[2]?.y ?? 0) <= p.y),
      `${label}: the top row is highest`,
    );
  }
});

test("upright the hexagon is regular: the five rows sit as far from the middle as each other", () => {
  for (const { g } of GEOMETRIES.filter(({ g }) => !g.sideways)) {
    const centre = centreOf(g);
    const distances = g.rows.slice(1).map((row) => Math.hypot(row.x - centre.x, row.y - centre.y));
    for (const d of distances) assert.ok(Math.abs(d - (distances[0] ?? 0)) < 1e-6, `${g.w}x${g.h}: ${distances}`);
  }
});

test("sideways the top seat's row is at the top of the table beside the menu, never under it", () => {
  for (const { g } of GEOMETRIES.filter(({ g }) => g.sideways)) {
    const label = `${g.w}x${g.h}`;
    const top = atPlace(g.rows, 3);
    const shape = rowShape(top);
    assert.ok(shape.x >= g.menu.x + g.menu.w, `${label}: the top row reaches under the menu`);
    assert.ok(Math.abs(shape.y - g.table.y) < 1e-6, `${label}: the top row is not at the top`);
    // The top and bottom edges only ever grow: the slanted rows sit at least as far out as a regular hexagon's.
    const centre = centreOf(g);
    assert.ok(centre.x - atPlace(g.rows, 2).x >= (centre.y - top.y) * Math.sin(Math.PI / 3) - 1e-6, label);
  }
});

test("the played tiles lie round LEAD: yours below, the top seat's above, the others two to a side, lower and upper", () => {
  for (const { g } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    const centre = centreOf(g);
    const spot = (place: number): Point => atPlace(g.spots, place);
    assert.ok(spot(0).y > g.lead.y + g.lead.h && Math.abs(spot(0).x - centre.x) < 1e-9, `${label}: yours`);
    assert.ok(spot(3).y < g.lead.y && Math.abs(spot(3).x - centre.x) < 1e-9, `${label}: the top seat's`);
    assert.ok(spot(1).x < g.lead.x && spot(2).x === spot(1).x && spot(1).y > spot(2).y, `${label}: left`);
    assert.ok(spot(5).x > g.lead.x + g.lead.w && spot(4).x === spot(5).x, `${label}: right`);
    assert.ok(spot(5).y > spot(4).y, `${label}: right, lower below upper`);
    const flat = g.spots.map((p) => tileShape(p, 90, g.played));
    assertApart([boxCorners(g.lead), ...flat], `${label}: played tiles`);
  }
});

/** Where a tag's centre is from its row's centre: along the row, and in from it toward the middle. */
function fromRow(row: Row, tag: Point): { readonly along: number; readonly inward: number } {
  const step = Math.hypot(row.dx, row.dy);
  const angle = (row.rot * Math.PI) / 180;
  const offset = { x: tag.x - row.x, y: tag.y - row.y };
  return {
    along: (offset.x * row.dx + offset.y * row.dy) / step,
    inward: offset.x * Math.sin(angle) - offset.y * Math.cos(angle),
  };
}

test("each tag sits inside its row, centred on it unless the middle needs it slid along; yours above your hand", () => {
  for (const { g } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    const centre = centreOf(g);
    for (const place of OTHERS) {
      const row = atPlace(g.rows, place);
      const tag = atPlace(g.tags, place);
      assert.equal(tag.align, "middle", label);
      const { along, inward } = fromRow(row, tag);
      assert.ok(inward > (TILE_H / 2) * row.scale + 6, `${label}: tag ${place} is not inside its row`);
      // Within the row's length, and slid (if at all) away from the middle line, where the side bids are.
      assert.ok(Math.abs(along) <= rowLength(row.scale, 6) / 2, `${label}: tag ${place} past its row`);
      const unslid = tag.y - (along * row.dy) / Math.hypot(row.dx, row.dy);
      const away = Math.abs(tag.y - centre.y) - Math.abs(unslid - centre.y);
      assert.ok(Math.abs(along) < 1e-6 || away > 0, `${label}: tag ${place} slid toward the middle line`);
      if (g.w === 390 || g.w === 430 || g.w >= 820) assert.ok(Math.abs(along) < 1e-6, `${label}: tag ${place} slid`);
    }
    const hand = atPlace(g.rows, 0);
    const yours = atPlace(g.tags, 0);
    const handTop = hand.y - (TILE_H / 2) * hand.scale;
    assert.ok(yours.y + TAG_H / 2 < handTop && yours.y > g.lead.y + g.lead.h, `${label}: your tag`);
  }
});

test("no cutout covers a tag or another cutout; the bid rooms keep clear of them (D3, R-027)", () => {
  for (const { g } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    assertCutoutsClearOfTags(g, label);
    g.cutouts.forEach((a, i) => g.cutouts.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b), `${label}: cutouts`)));
    assert.ok(g.bidRooms.length > 0, `${label}: no bid room`);
    for (const room of g.bidRooms) for (const box of g.cutouts) assert.ok(!overlap(room, box), label);
  }
});

test("every split of six tricks fits the history; upright it takes at most a fifth of the safe height", () => {
  const teams: readonly Team[] = [0, 1];
  for (const { g, safe } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    assert.deepEqual([g.history.slots, g.history.cells, g.history.across], [6, 6, !g.sideways], label);
    if (!g.sideways) assert.ok(g.history.box.h <= 0.2 * safe.h + 1e-9, `${label}: history ${g.history.box.h}px tall`);
    // Sideways its tiles lie flat on a phone (R-015), and stand on a desktop's roomier panel.
    if (g.sideways) assert.equal(g.history.rot, g.h < 500 ? 90 : 0, label);
    for (let first = 0; first <= 6; first += 1) {
      const counts: readonly [number, number] = [first, 6 - first];
      const cells = teams.flatMap((team) =>
        Array.from({ length: counts[team] }, (_, k) =>
          PLACES.map((place) => tileShape(historyCell(g.history, team, k, place), g.history.rot, g.history.scale)),
        ).flat(),
      );
      for (const cell of cells) assert.ok(inside(bounds(cell), g.history.box), `${label}, ${first}: out of the box`);
      assertApart(cells, `${label}, ${first}`);
    }
  }
});

test("played tiles stay readable: as big as the seats' rows, and never under 0.4 while the rows can shrink instead", () => {
  for (const { g } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    const rows = atPlace(g.rows, 1).scale;
    assert.ok(g.played >= 0.4 - 1e-9, `${label}: played tiles at ${g.played}`);
    assert.ok(rows >= 0.15 && (rows === g.played || g.played === 0.4), `${label}: rows ${rows}, played ${g.played}`);
  }
  const phone = GEOMETRIES.find(({ g }) => g.w === 390)?.g;
  const tablet = GEOMETRIES.find(({ g }) => g.w === 820)?.g;
  assert.ok(phone && tablet && tablet.played > 1.5 * phone.played, "a tablet's table is bigger than a phone's");
});

test("on a 320-wide phone, too small for the hexagon, the table is cramped but every part stays on the safe area", () => {
  const g = layout(320, 568, BAR, TN51_BOARD);
  const safe = safeArea(320, 568, BAR);
  for (const part of fixedParts(g)) assert.ok(inside(part, safe), JSON.stringify(part));
  for (const row of g.rows.slice(1)) assert.ok(inside(rowShape(row), safe), JSON.stringify(row));
});
