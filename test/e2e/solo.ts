// A single-player Texas 42 game on a 390x844 phone, and stepping its scripted player to a moment: what the one-phone
// tests share.

import assert from "node:assert/strict";
import type { Page } from "playwright";
import type { Phone, Table, TileSpot } from "./phone.ts";
import { handTiles, openPhone, readTable, tapOnHome } from "./phone.ts";
import type { Script } from "./player.ts";
import { Player } from "./player.ts";
import type { Rig } from "./rig.ts";

/** How many steps the player gets to reach a moment: a few hands, so the auction can go its way. */
const STEPS = 400;

/**
 * Opens a phone on the rig's server (added to `phones`, for screenshots on failure), runs `prepare` on the page if
 * given, then starts a new single-player game and returns its player, playing by `script`.
 */
export async function soloGame(
  rig: Rig,
  phones: Phone[],
  prepare?: (page: Page) => Promise<void>,
  script: Script = {},
): Promise<Player> {
  const phone = await openPhone(rig.browser, "390x844", {
    width: 390,
    height: 844,
  });
  phones.push(phone);
  const page = phone.page;
  await page.goto(rig.server.url);
  if (prepare !== undefined) await prepare(page);
  await tapOnHome(page.getByRole("button", { name: "New Game" }));
  await tapOnHome(page.locator(".sheet button", { hasText: "Start" }));
  return new Player(phone, script);
}

/**
 * Steps the player until `reached` holds for the table before its next step; fails if it never does. Each step acts on
 * the very look `reached` turned down, so a card that comes up just after is seen, not answered unseen.
 */
export async function playUntil(
  player: Player,
  what: string,
  reached: (table: Table) => Promise<boolean>,
): Promise<void> {
  for (let step = 0; step < STEPS; step++) {
    const table = await readTable(player.phone.page);
    if (await reached(table)) return;
    await player.step(table);
    assert.deepEqual(player.phone.pageErrors, [], "page errors");
  }
  assert.fail(`never reached ${what}`);
}

/** Your face-up tiles, left to right, by element. */
export async function yourTiles(page: Page): Promise<TileSpot[]> {
  return handTiles(await readTable(page)).sort((a, b) => a.x - b.x);
}

/** Steps the player to their turn with all seven tiles still in hand: their first play of a hand. */
export async function untilFullTurn(player: Player): Promise<void> {
  await playUntil(
    player,
    "your turn with a full hand",
    async (table) => table.head === null && table.myTurn && handTiles(table).length === 7,
  );
}
