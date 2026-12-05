// R-054: dragging one of your tiles sideways moves it in your hand and the others slide over; the drag plays nothing,
// even on your turn; the order holds while the hand is played. Texas 42 single player on one phone, with a mouse drag
// (the page's pointer events are the same for a finger).

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { test } from "node:test";
import type { Page } from "playwright";
import type { Phone, TileSpot } from "./phone.ts";
import { readTable, settle, shotsOnFailure } from "./phone.ts";
import { rigFor } from "./rig.ts";
import { playUntil, soloGame, untilFullTurn, yourTiles as hand } from "./solo.ts";

const rig = rigFor([42, 0, 0, 1]);

const ids = (spots: readonly TileSpot[]): number[] => spots.map((s) => s.index);

/** Drags the tile at `from` across to where the tile at `to` lies, with the mouse, and waits for the tiles to settle. */
async function drag(page: Page, from: TileSpot, to: TileSpot): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, from.y, { steps: 14 });
  await page.mouse.up();
  await settle(page);
}

async function checkDrag(phones: Phone[]): Promise<void> {
  const player = await soloGame(rig(), phones);
  const page = player.phone.page;

  await playUntil(player, "your bid", async (table) => table.head?.startsWith("Your bid") ?? false);
  const dealt = await hand(page);
  assert.equal(dealt.length, 7);
  const first = dealt[0];
  const last = dealt.at(-1);
  if (first === undefined || last === undefined) throw new Error("no hand");
  await drag(page, first, last);
  assert.deepEqual(ids(await hand(page)), [...ids(dealt).slice(1), first.index], "the first tile went to the end");

  await untilFullTurn(player);
  const before = await hand(page);
  const end = before.at(-1);
  const start = before[0];
  if (end === undefined || start === undefined) throw new Error("no hand");
  await drag(page, end, start);
  const after = await hand(page);
  assert.equal(after.length, 7, "the drag played nothing");
  assert.deepEqual(ids(after), [end.index, ...ids(before).slice(0, -1)], "the last tile went to the front");

  await player.step();
  // Your row as it was: once the trick has tiles in it, handTiles can't tell your row from them.
  const inRow = (s: TileSpot): boolean => s.face && Math.abs(s.y - end.y) < end.height / 2;
  const left = ids((await readTable(page)).tiles.filter(inRow).sort((a, b) => a.x - b.x));
  assert.equal(left.length, 6, "one tile was played");
  assert.deepEqual(
    left,
    ids(after).filter((id) => left.includes(id)),
    "the tiles left keep the order you chose",
  );
  await page.context().close();
}

test("Texas 42: a tile dragged sideways moves in your hand, plays nothing, and the order holds (R-054)", async (t: TestContext) => {
  const phones: Phone[] = [];
  await shotsOnFailure(
    t.name,
    () => phones,
    () => checkDrag(phones),
  );
});
