// Texas 42 single player at six screen sizes, phones upright and sideways and a tablet. At each size the bid card, the
// BONES drawer and two moments of play are checked: every key control on the screen, none overlapping another and
// none covered, and the drawer's trumps marked. At each moment of play the page is reloaded and resumed, and the table must come back the same.

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { test } from "node:test";
import type { Browser } from "playwright";
import { layoutProblems, onScreen } from "./layout.ts";
import type { Phone, Size } from "./phone.ts";
import {
  fingerTap,
  handTiles,
  openPhone,
  pickGame,
  readTable,
  shotsOnFailure,
  tapOnHome,
  waitUntil,
  WAIT_MS,
} from "./phone.ts";
import { Player } from "./player.ts";
import { rigFor } from "./rig.ts";

/** Single player deals in the page, from the page's fixed randomness; the server only serves the client. */
const rig = rigFor([42, 0, 0, 1]);

const SIZES: readonly Size[] = [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 375, height: 667 },
  { width: 430, height: 932 },
  { width: 820, height: 1180 },
  { width: 568, height: 320 },
];

/** The moments of play checked: before your second and your fourth tile. */
const CHECKED_PLAYS: readonly number[] = [2, 4];

async function assertLayout(phone: Phone, moment: string): Promise<void> {
  const hand = handTiles(await readTable(phone.page)).map((tile) => tile.index);
  assert.ok(hand.length > 0, `a hand to check at ${moment}`);
  assert.deepEqual(await layoutProblems(phone.page, hand), [], `layout at ${moment}`);
}

/** The bid card's layout, then the BONES drawer opened (wholly on the screen) and closed again. */
async function checkBidAndBones(phone: Phone): Promise<void> {
  await assertLayout(phone, "the bid card");
  const page = phone.page;
  await fingerTap(page, page.locator(".bones-btn"));
  await waitUntil("the BONES drawer to open", WAIT_MS, () => page.locator(".bones-drawer:not(.off)").isVisible());
  await readTable(page);
  assert.ok(await onScreen(page, ".bones-drawer"), "the BONES drawer lies on the screen");
  await fingerTap(page, page.locator(".bones-btn"));
  await waitUntil(
    "the BONES drawer to close",
    WAIT_MS,
    async () => !(await page.locator(".bones-drawer:not(.off)").isVisible()),
  );
}

/** The layout now, and again after a reload and Resume, with every tile back where it was. */
async function checkPlayAndResume(phone: Phone, moment: string): Promise<void> {
  await assertLayout(phone, moment);
  // This deal's hand is played with a suit as trump: its seven tiles carry the trump mark in the drawer too (R-061).
  const marked = await phone.page.locator(".bones-drawer .bone:has(.dmTrump)").count();
  assert.equal(marked, 7, `the BONES drawer's trumps marked at ${moment}`);
  const before = await readTable(phone.page);
  await phone.page.reload();
  await tapOnHome(phone.page.getByRole("button", { name: "Resume" }));
  const after = await readTable(phone.page);
  // After a reload the tile elements are handed out afresh, so the places are compared as a set, not element by element.
  const places = (tiles: typeof before.tiles): string[] =>
    tiles.map((tile) => `${Math.round(tile.x)},${Math.round(tile.y)},${tile.face}`).sort();
  assert.deepEqual(places(after.tiles), places(before.tiles), `the table after a reload and Resume at ${moment}`);
  await assertLayout(phone, `${moment}, resumed`);
}

/** The game choice: all three logos and its buttons on the screen, sideways too. */
async function checkGamePick(phone: Phone): Promise<void> {
  const page = phone.page;
  await waitUntil("the logos to spread", WAIT_MS, () => page.locator(".gamePick.spread").isVisible());
  for (const game of ["t42", "tn51", "moon"]) {
    assert.ok(await onScreen(page, `.pickLogo[data-game="${game}"]`), `${game}'s logo lies on the screen`);
  }
  assert.ok(
    await onScreen(page, ".home .view:not(.off) .btn:last-child"),
    "the game choice's buttons lie on the screen",
  );
}

async function playAtSize(browser: Browser, size: Size, phones: Phone[]): Promise<void> {
  const phone = await openPhone(browser, `${size.width}x${size.height}`, size);
  phones.push(phone);
  await phone.page.goto(rig().server.url);
  await tapOnHome(phone.page.getByRole("button", { name: "New Game" }));
  await checkGamePick(phone);
  await pickGame(phone.page, "Start");
  const player = new Player(phone);
  const checked = new Set<string>();
  while (player.plays <= Math.max(...CHECKED_PLAYS)) {
    if (await checkMoment(player, checked)) await player.step();
    assert.deepEqual(phone.pageErrors, [], "page errors");
  }
  assert.equal(checked.size, 1 + CHECKED_PLAYS.length, `every moment was checked: ${[...checked].join(", ")}`);
  await phone.page.context().close();
}

/**
 * Checks the table if it shows a moment not yet checked (the bid card, or our turn before a checked play). Gives
 * false while a checked play waits for our turn, so the player steps only on a card and can't play past the moment.
 */
async function checkMoment(player: Player, checked: Set<string>): Promise<boolean> {
  const phone = player.phone;
  const table = await readTable(phone.page);
  const moment = table.head === "Your bid" ? "the bid card" : `play ${player.plays}`;
  if (checked.has(moment)) return true;
  if (moment === "the bid card") {
    checked.add(moment);
    await checkBidAndBones(phone);
    return true;
  }
  if (table.head !== null || !CHECKED_PLAYS.includes(player.plays)) return true;
  if (!table.myTurn) return false;
  checked.add(moment);
  await checkPlayAndResume(phone, moment);
  return true;
}

for (const size of SIZES) {
  test(`Texas 42 at ${size.width}x${size.height}: bid card, BONES and play laid out right, and a reload resumes`, async (t: TestContext) => {
    const phones: Phone[] = [];
    await shotsOnFailure(
      t.name,
      () => phones,
      () => playAtSize(rig().browser, size, phones),
    );
  });
}
