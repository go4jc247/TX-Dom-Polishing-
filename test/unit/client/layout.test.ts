// The table's layout on phone, tablet and desktop sizes, upright and sideways, through real games: every tile, tag and
// box is on screen, inside the safe area, and nothing covers anything else. The trick history keeps every split of
// tricks in its box, and the open middle never covers your hand or the boxes round the top. Tags fit their names
// within limits, side tags sit by their column, the trump marker grows with the LEAD box, and the BONES drawer covers
// the history.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Team } from "../../../src/engine/seats.ts";
import { SEATS } from "../../../src/engine/t42/table.ts";
import { view } from "../../../src/engine/t42/view.ts";
import type { Box, Geometry, Place } from "../../../src/client/ui/layout/frame.ts";
import { atPlace, historyCell, layout, tagBox, TILE_W, tileInRow } from "../../../src/client/ui/layout/frame.ts";
import { fromView } from "../../../src/client/ui/table.ts";
import { assertNoOverlaps, inside, overlap, tileBox } from "./boxes.ts";
import { randomGame } from "./games.ts";
import { BAR, NONE, NOTCH, NOTCH_LEFT, NOTCH_RIGHT, NOTCH_SIDEWAYS, SCREENS, T42_BOARD, TN51_BOARD } from "./phone.ts";
import { assertFixedPartsFit, assertCutoutsClearOfTags, assertTableFits, screensFor } from "./table-checks.ts";

const PLACES: readonly Place[] = [0, 1, 2, 3];

const GEOMETRIES = screensFor(T42_BOARD, SCREENS);

test("the fixed parts fit the safe area without covering each other, on every screen", () => {
  for (const { g, safe } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    assertFixedPartsFit({ g, safe });
    for (const t of g.tags) assert.ok(t.maxW >= 44, `${label}: a tag only ${t.maxW}px wide`);
    assert.ok(g.played * TILE_W >= 16, `${label}: played tiles only ${g.played * TILE_W}px wide`);
  }
});

test("the open middle is on the safe area and clear of your full hand, the buttons, the scores and the history", () => {
  for (const { g, safe } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    const hand = atPlace(g.rows, 0);
    const tiles = Array.from({ length: 7 }, (_, i) => tileInRow(hand, i, 7));
    const handBoxes = tiles.map((p) => tileBox(p.x, p.y, hand.rot, hand.scale));
    assert.ok(inside(g.open, safe), `${label}: open is off the safe area`);
    for (const box of [...handBoxes, g.menu, g.bones, g.scores, g.history.box])
      assert.ok(!overlap(g.open, box), `${label}: open covers ${JSON.stringify(box)}`);
  }
});

test("each cutout is the box its seat's played tile lies in (R-027)", () => {
  for (const { g } of GEOMETRIES) {
    for (const place of PLACES) {
      const box = atPlace(g.cutouts, place);
      const spot = atPlace(g.spots, place);
      const tile = tileBox(spot.x, spot.y, 90, g.played);
      for (const key of ["x", "y", "w", "h"] as const)
        assert.ok(Math.abs(box[key] - tile[key]) < 1e-9, `${g.w}x${g.h}: cutout ${place} is not its tile's box`);
    }
  }
});

test("the bid rooms are parts of the open middle clear of every cutout, where the bids lie (D3)", () => {
  for (const { g } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    // Sideways the bid card sits in the middle of the table, over the empty play (John, 2026-12-13, R-084).
    if (g.sideways) {
      assert.deepEqual(g.bidRooms, [g.open], label);
      continue;
    }
    assert.ok(g.bidRooms.length > 1, `${label}: no bid room on the table`);
    // The last room is the history's part of the screen, empty while bidding (R-026); the others are on the table.
    const history = g.bidRooms.at(-1);
    if (history === undefined) return assert.fail(`${label}: no history room`);
    assert.deepEqual(history, g.history.box, `${label}: the history's room is not the history's box`);
    for (const room of g.bidRooms.slice(0, -1)) {
      assert.ok(inside(room, g.open), `${label}: a bid room is off the open middle`);
    }
    for (const room of g.bidRooms) {
      for (const box of g.cutouts) assert.ok(!overlap(room, box), `${label}: a bid room covers a cutout`);
    }
  }
  // Upright, a phone's card has the whole width above the cutouts.
  const tall = GEOMETRIES.map(({ g }) => g).find((g) => g.w === 390);
  assert.ok(tall?.bidRooms.some((room) => room.w === tall.open.w && room.y === tall.open.y));
});

test("every tile of every move is on screen and covers nothing, on every screen and seat", () => {
  for (let n = 1; n <= 12; n += 1) {
    for (const { after } of randomGame(n)) {
      for (const seat of SEATS)
        assertTableFits(fromView(view(after, seat)), GEOMETRIES, `game ${n}, seat ${seat}, ${after.phase}`);
    }
  }
});

/** The cells of `taken[team]` tricks for each team, turned and sized as the history says. */
function cells(g: Geometry, taken: readonly [number, number]): { team: Team; k: number; box: Box }[] {
  const teams: readonly Team[] = [0, 1];
  return teams.flatMap((team) =>
    Array.from({ length: taken[team] }, (_, k) =>
      PLACES.map((place) => {
        const p = historyCell(g.history, team, k, place);
        return { team, k, box: tileBox(p.x, p.y, g.history.rot, g.history.scale) };
      }),
    ).flat(),
  );
}

/** Where a cell sits along the history: across upright, down sideways. */
function along(g: Geometry, box: Box): number {
  return g.history.across ? box.x : box.y;
}

test("every split of seven tricks fits the history; team 1's start at the left or top, team 2's at the far end", () => {
  for (const { g } of GEOMETRIES) {
    for (let first = 0; first <= 7; first += 1) {
      const label = `${g.w}x${g.h}, ${first}-${7 - first}`;
      const all = cells(g, [first, 7 - first]);
      for (const { box } of all) assert.ok(inside(box, g.history.box), `${label}: a cell is out of the box`);
      assertNoOverlaps(
        all.map((c) => c.box),
        label,
      );
      const starts = all.map((c) => along(g, c.box));
      const firstOf = (team: Team): number =>
        along(g, all.find((c) => c.team === team && c.k === 0)?.box ?? g.history.box);
      if (first > 0) assert.equal(firstOf(0), Math.min(...starts), label);
      if (first < 7) assert.equal(firstOf(1), Math.max(...starts), label);
    }
  }
});

test("each tag may shrink to its name, never below its minimum, and grows from its anchor inside its widest box", () => {
  for (const { g } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    for (const t of g.tags) {
      assert.ok(t.minW > 0 && t.minW <= t.maxW, `${label}: tag limits ${t.minW}..${t.maxW}`);
      assert.ok(inside(tagBox(t, t.minW), tagBox(t)), `${label}: a narrow tag leaves its widest box`);
    }
    assert.deepEqual(
      g.tags.map((t) => t.align),
      ["middle", "start", "middle", "end"],
      label,
    );
    const [left, right] = [atPlace(g.rows, 1), atPlace(g.rows, 3)];
    const columnW = 112 * left.scale;
    assert.ok(atPlace(g.tags, 1).x > left.x + columnW / 2, `${label}: the left tag is on its column`);
    assert.ok(atPlace(g.tags, 1).x - (left.x + columnW / 2) <= 6.01, `${label}: the left tag is away from its column`);
    assert.ok(right.x - columnW / 2 - atPlace(g.tags, 3).x <= 6.01, `${label}: the right tag is away from its column`);
  }
});

test("the trump marker grows with the LEAD box, and desktop's is half as big again as a phone's", () => {
  for (const { g } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    assert.ok(Math.abs(g.trumpScale - g.lead.w / 40) < 0.001, label);
    assert.ok(Math.abs(g.trump.w - 34 * g.trumpScale) < 0.01, `${label}: trump ${g.trump.w} vs lead ${g.lead.w}`);
    assert.ok(Math.abs(g.trump.h - 48 * g.trumpScale) < 0.01, label);
    assert.ok(g.trumpScale >= 1, label);
  }
  const desk = layout(1440, 900, NONE, T42_BOARD);
  const phone = layout(390, 844, NOTCH, T42_BOARD);
  assert.ok(desk.trump.w >= 1.5 * phone.trump.w, `desktop trump ${desk.trump.w} vs phone ${phone.trump.w}`);
});

test("held sideways the history's tiles stand, the upright history turned a quarter, on a phone too (R-081, John)", () => {
  assert.equal(layout(1440, 900, NONE, T42_BOARD).history.rot, 0);
  assert.equal(layout(1920, 1080, NONE, T42_BOARD).history.rot, 0);
  for (const insets of [NOTCH_SIDEWAYS, NOTCH_LEFT, NOTCH_RIGHT]) {
    for (const [w, h] of [
      [844, 390],
      [932, 430],
    ] as const) {
      const { history } = layout(w, h, insets, T42_BOARD);
      assert.equal(history.rot, 0, `${w}x${h}: the tiles stand`);
      // The slots run down the panel, one trick to a row: the upright columns turned a quarter.
      assert.equal(history.across, false, `${w}x${h}`);
    }
  }
  // Upright they lie flat across the top, as before.
  assert.equal(layout(390, 844, NOTCH, T42_BOARD).history.rot, 90);
  for (const { g } of GEOMETRIES.filter(({ g }) => !g.history.across))
    assert.ok(g.history.scale <= 0.9 + 1e-9, `${g.w}x${g.h}: history bigger than the seats' tiles`);
});

test("upright the buttons sit 16px under the top safe area, clear of iOS's blur under the clock (I6)", () => {
  for (const [w, h, insets] of SCREENS) {
    const g = layout(w, h, insets, T42_BOARD);
    const below = g.sideways ? 0 : 16;
    assert.equal(g.menu.y, insets.top + below, `${w}x${h} menu`);
    // Sideways BONES is a strip down the side panel's right edge (side-block.ts).
    if (!g.sideways) assert.equal(g.bones.y, insets.top + below, `${w}x${h} BONES`);
  }
});

test("held sideways the score boxes are taller, with room for 'Team 1' and the points on one line (R-010, B7)", () => {
  // A box's border, padding, name, gap and two-digit points, at their CSS sizes (screens.css).
  const oneLine = 4 + 14 + 44 + 6 + 22;
  // Under the two boxes, the high bid's line (John, 2026-12-09): 16px more.
  for (const { g } of GEOMETRIES.filter(({ g }) => !g.sideways)) {
    const label = `${g.w}x${g.h}`;
    assert.equal(g.scores.h, 44 + 16, label);
    assert.ok((g.scores.w - 6) / 2 >= oneLine, `${label}: a score box ${(g.scores.w - 6) / 2}px wide`);
  }
  // Sideways the two boxes stack left of the history (R-084), each with its name over its points: wide enough for
  // 'Team 1' at 14px and its padding; two tall boxes and the bid line high.
  for (const { g } of GEOMETRIES.filter(({ g }) => g.sideways)) {
    const label = `${g.w}x${g.h}`;
    assert.equal(g.scores.h, 2 * 62 + 6 + 16, label);
    assert.ok(g.scores.w >= 4 + 8 + 50, `${label}: the score column ${g.scores.w}px wide`);
  }
});

test("no cutout covers a seat's tag at its widest, and a side seat's has room for a bid", () => {
  for (const { g } of GEOMETRIES) {
    const label = `${g.w}x${g.h}`;
    assertCutoutsClearOfTags(g, label);
    assert.ok(atPlace(g.cutouts, 1).w >= 36, `${label}: a side cutout only ${atPlace(g.cutouts, 1).w}px wide`);
  }
});

test("the trump marker's square is at least as big as John's 34px one on every screen (R-009)", () => {
  for (const { g } of GEOMETRIES) {
    assert.ok(g.trump.w >= 34, `${g.w}x${g.h}: trump ${g.trump.w}px wide`);
    // Its caption goes under the square: the box is the square plus 14px.
    assert.ok(Math.abs(g.trump.h - g.trump.w * (48 / 34)) < 0.01, `${g.w}x${g.h}`);
  }
});

test("upright the history spans the screen's width however tall that makes it (only Tennessee 51's is capped)", () => {
  for (const [w, h] of [
    [768, 1024],
    [800, 900],
    [1024, 1366],
  ] as const) {
    const g = layout(w, h, BAR, T42_BOARD);
    assert.equal(g.history.box.w, g.scores.w, `${w}x${h}`);
    assert.ok(g.history.box.h > 0.2 * (h - BAR.top), `${w}x${h}: a cap would have shrunk it`);
  }
});

test("upright the BONES drawer starts at the history's top and spans it, inside the safe area", () => {
  for (const { g, safe } of GEOMETRIES.filter(({ g }) => !g.sideways)) {
    const label = `${g.w}x${g.h}`;
    const box = g.history.box;
    assert.equal(g.drawer.y, box.y, label);
    assert.ok(g.drawer.x <= box.x + 0.01 && g.drawer.x + g.drawer.w >= box.x + box.w - 0.01, label);
    assert.ok(inside(g.drawer, safe), label);
    assert.ok(Math.abs(g.scores.w - g.drawer.w) < 0.01, `${label}: the scores span the drawer's width`);
  }
});

test("sideways the BONES drawer covers the whole side panel, inside the screen (R-084)", () => {
  for (const { g } of GEOMETRIES.filter(({ g }) => g.sideways)) {
    const label = `${g.w}x${g.h}`;
    const { drawer, history, scores } = g;
    assert.ok(drawer.x >= 0 && drawer.y >= 0 && drawer.x + drawer.w <= g.w && drawer.y + drawer.h <= g.h, label);
    assert.ok(drawer.x <= scores.x + 0.01 && drawer.y <= history.box.y + 0.01, `${label}: the panel shows past it`);
    assert.ok(drawer.x + drawer.w >= history.box.x + history.box.w - 0.01, `${label}: the history shows past it`);
    assert.ok(drawer.y + drawer.h >= history.box.y + history.box.h - 0.01, `${label}: the history shows under it`);
  }
});

test("sideways in Tennessee 51 BONES is a strip on the right edge, and its drawer covers the whole side block (John)", () => {
  for (const { g, safe } of screensFor(TN51_BOARD, SCREENS).filter(({ g }) => g.sideways)) {
    const label = `${g.w}x${g.h}`;
    const { bones, sound, drawer, scores } = g;
    assert.ok(bones.h > bones.w && g.drawerStands, `${label}: BONES is not a strip`);
    assert.ok(sound !== null && sound.x === bones.x, `${label}: the sound button is not with BONES`);
    // In a notch's margin where there is one, else beside the panel.
    const margin = g.w - safe.x - safe.w;
    if (margin >= bones.w + 4) assert.ok(bones.x >= safe.x + safe.w, `${label}: BONES is not in the margin`);
    // The drawer: from the score line's left edge to near the right edge, the screen's height.
    assert.ok(Math.abs(drawer.x - scores.x) < 1e-6 && drawer.x + drawer.w >= bones.x + bones.w, `${label}: drawer`);
    assert.ok(drawer.h >= safe.h - 8 - 1e-6, `${label}: the drawer is not full height`);
  }
});
