// R-055: a long press on one of your tiles lifts it off the table and turns it end for end while still held; raised,
// it can be moved along the hand, and letting go sets it down. It plays nothing, even on your turn. A press that moves
// sideways first is a drag and turns nothing; the tiles it passes slide aside to the shuffle sound (R-056). A right
// click turns a tile where it lies, once a click (R-057). Texas 42 single player on one phone, with the mouse (the
// page's pointer events are the same for a finger).

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { test } from "node:test";
import type { Page } from "playwright";
import type { Phone, TileSpot } from "./phone.ts";
import { settle, shotsOnFailure } from "./phone.ts";
import { rigFor } from "./rig.ts";
import { soloGame, untilFullTurn, yourTiles as hand } from "./solo.ts";
import { noteSounds, takeSounds } from "./sounds.ts";

const rig = rigFor([42, 0, 0, 1]);

/** How far the tile element `index` is turned, in whole degrees from 0 to 359. */
async function turnOf(page: Page, index: number): Promise<number> {
  const transform = await page
    .locator(".tiles .tile")
    .nth(index)
    .evaluate((el: HTMLElement) => el.style.transform);
  const deg = Number(/rotate\((-?[\d.]+)deg\)/.exec(transform)?.[1]);
  assert.ok(Number.isFinite(deg), `a turn in ${transform}`);
  return ((Math.round(deg) % 360) + 360) % 360;
}

/** How far each of your tiles is turned, left to right. */
async function turns(page: Page): Promise<number[]> {
  const rots: number[] = [];
  for (const spot of await hand(page)) rots.push(await turnOf(page, spot.index));
  return rots;
}

const flipped = (r: number): number => (r + 180) % 360;

/** Presses the tile and holds it still long enough to lift it. */
async function longPress(page: Page, spot: TileSpot): Promise<void> {
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.waitForTimeout(700);
}

/**
 * A press that moves sideways straight away is a drag: it turns nothing, however long it is held, and the tiles it
 * passes slide aside to the shuffle sound (R-056).
 */
async function checkDragTurnsNothing(page: Page): Promise<void> {
  const was = await turns(page);
  const [head] = await hand(page);
  const tail = (await hand(page)).at(-1);
  if (head === undefined || tail === undefined) throw new Error("no hand");
  await page.mouse.move(head.x, head.y);
  await page.mouse.down();
  await takeSounds(page);
  await page.mouse.move(tail.x, head.y, { steps: 14 });
  await page.waitForTimeout(700);
  await page.mouse.up();
  await settle(page);
  assert.ok((await takeSounds(page)).includes("sfx-shuffle"), "the tiles slid aside to the shuffle sound");
  assert.deepEqual(await turns(page), [...was.slice(1), was[0]], "the dragged tile moved to the end, unturned");
  assert.equal((await hand(page)).length, 7, "the drag played nothing");
}

/** A right click turns the tile end for end where it lies, without lifting it, and a second turns it back (R-057). */
async function checkRightClick(page: Page): Promise<void> {
  const was = await turns(page);
  const before = await hand(page);
  const target = before[3];
  if (target === undefined) throw new Error("no hand");
  await page.mouse.move(target.x, target.y);
  await page.mouse.down({ button: "right" });
  await page.waitForTimeout(700);
  const top = (await page.locator(".tiles .tile").nth(target.index).boundingBox())?.y ?? -Infinity;
  assert.ok(top >= target.y - target.height / 2 - 2, "a right click does not lift the tile, even held");
  await page.mouse.up({ button: "right" });
  await settle(page);
  assert.deepEqual(
    await turns(page),
    was.map((r, i) => (i === 3 ? flipped(r) : r)),
    "the clicked tile turned end for end once, the others did not",
  );
  const after = await hand(page);
  assert.deepEqual(
    after.map((s) => s.index),
    before.map((s) => s.index),
    "every tile kept its place and nothing was played",
  );
  await page.mouse.click(target.x, target.y, { button: "right" });
  await settle(page);
  assert.deepEqual(await turns(page), was, "a second right click turns it back");
}

async function checkTurn(phones: Phone[]): Promise<void> {
  const player = await soloGame(rig(), phones, noteSounds);
  const page = player.phone.page;
  await untilFullTurn(player);

  // Held still, the tile lifts and turns while it is still held; letting go sets it down in its place.
  const before = await hand(page);
  const was = await turns(page);
  const target = before[2];
  if (target === undefined) throw new Error("no hand");
  await longPress(page, target);
  const lifted = (await page.locator(".tiles .tile").nth(target.index).boundingBox())?.y ?? Infinity;
  const resting = target.y - target.height / 2;
  assert.ok(lifted < resting - 2, `the tile lifts off the table while held (${lifted} vs ${resting})`);
  assert.equal(await turnOf(page, target.index), flipped(was[2] ?? 0), "it turns before it is let go");
  await page.mouse.up();
  await settle(page);
  const after = await hand(page);
  assert.equal(after.length, 7, "the long press played nothing");
  assert.deepEqual(
    after.map((s) => s.index),
    before.map((s) => s.index),
    "every tile kept its place",
  );
  const now = await turns(page);
  assert.deepEqual(
    now,
    was.map((r, i) => (i === 2 ? flipped(r) : r)),
    "the pressed tile turned end for end once, the others did not",
  );

  // Raised, the tile can be moved along the hand; it turns no more.
  const first = after[0];
  const last = after.at(-1);
  if (first === undefined || last === undefined) throw new Error("no hand");
  await longPress(page, first);
  await page.mouse.move(last.x, first.y, { steps: 14 });
  await page.mouse.up();
  await settle(page);
  const moved = await turns(page);
  assert.deepEqual(moved, [...now.slice(1), flipped(now[0] ?? 0)], "it went to the end, turned once");
  assert.equal((await hand(page)).length, 7, "moving it played nothing");

  await checkDragTurnsNothing(page);
  await checkRightClick(page);
  await page.context().close();
}

test("Texas 42: a long press lifts and turns a tile, which may then be moved; a drag turns nothing; a right click turns (R-055, R-057)", async (t: TestContext) => {
  const phones: Phone[] = [];
  await shotsOnFailure(
    t.name,
    () => phones,
    () => checkTurn(phones),
  );
});
