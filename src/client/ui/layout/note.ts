// Where the note the whole table should see lies ("Called for the double", Texas Moon's "Bot is looking at the
// widow"). Your cutout holds the bid that won through the hand (R-027), so the note keeps clear of it rather than sit
// under the LEAD box over it: in the band between your cutout and your tag where that is tall enough (upright), else
// beside your cutout (sideways, where your tag sits right under it), clear of everything else on the table.

import type { Box, Geometry } from "./frame.ts";
import { atPlace, TAG_H, tagBox } from "./frame.ts";
import type { Polygon } from "./polygons.ts";
import { boxCorners, near, rowShape } from "./polygons.ts";

/**
 * The note's width: room for Texas Moon's "Bot is looking at the widow" on a table with a widow, else for "Called for
 * the double", the only note the other games have.
 */
const WIDOW_NOTE_W = 180;
const NOTE_W = 140;
/** A note may be squeezed down to this height between your cutout and your tag, and no more. */
const NOTE_MIN_H = 16;
/** Its gap to whatever it sits beside. */
const NOTE_GAP = 3;

type Table = Pick<Geometry, "cutouts" | "tags" | "rows" | "lead" | "trump" | "widow" | "table" | "history">;

/** Everything on the table the note must keep clear of. */
function obstacles(geo: Table): Polygon[] {
  const widow = geo.widow === null ? [] : [geo.widow.caption];
  return [
    ...[...geo.cutouts, ...geo.tags.map((tag) => tagBox(tag)), geo.lead, geo.trump, ...widow].map(boxCorners),
    ...geo.rows.map((row) => rowShape(row, geo.history.slots)),
  ];
}

function inside(inner: Box, outer: Box): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

/**
 * The note's box: the first of the band under your cutout (as tall as a tag where it has room, at least NOTE_MIN_H),
 * left of your cutout and right of it that lies on the table clear of everything; the band if none does.
 */
export function noteBox(geo: Table): Box {
  const yours = atPlace(geo.cutouts, 0);
  const w = geo.widow === null ? NOTE_W : WIDOW_NOTE_W;
  const top = yours.y + yours.h + NOTE_GAP;
  const room = tagBox(atPlace(geo.tags, 0)).y - NOTE_GAP - top;
  const h = Math.max(NOTE_MIN_H, Math.min(TAG_H, room));
  const band = { x: yours.x + yours.w / 2 - w / 2, y: top + Math.max(0, room - h) / 2, w, h };
  const level = yours.y + yours.h / 2 - TAG_H / 2;
  const clusterTop = Math.min(geo.lead.y, ...geo.cutouts.map((cutout) => cutout.y));
  const beside = [
    { x: yours.x - NOTE_GAP - w, y: level, w, h: TAG_H },
    { x: yours.x + yours.w + NOTE_GAP, y: level, w, h: TAG_H },
    { x: band.x, y: clusterTop - NOTE_GAP - TAG_H, w, h: TAG_H },
  ];
  const taken = obstacles(geo);
  const clear = (box: Box): boolean =>
    inside(box, geo.table) && !taken.some((shape) => near(boxCorners(box), shape, NOTE_GAP - 1));
  return [band, ...beside].find(clear) ?? band;
}
