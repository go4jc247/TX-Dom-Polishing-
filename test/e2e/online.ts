// An online game on two phones: Ann creates a room for a game, Ben joins it by its code, Ann starts it (bots take the
// open seats), and both play their seats until the test's goal is met. A phone that waits too long with nothing to do
// is stuck, and the game fails.

import assert from "node:assert/strict";
import type { Browser } from "playwright";
import type { Phone, Size } from "./phone.ts";
import type { TestContext } from "node:test";
import { test } from "node:test";
import type { Seed } from "../../src/engine/rng.ts";
import { WAIT_MS, fingerTap, openPhone, pickGame, shotsOnFailure, tapOnHome, waitUntil } from "./phone.ts";
import { rigFor } from "./rig.ts";
import type { Player } from "./player.ts";

/** With nothing to do for this long, a phone is stuck: bots move within seconds, and a person's turn is ours. */
const STALL_MS = 60_000;

async function enterMultiplayer(phone: Phone, url: string, name: string): Promise<void> {
  const page = phone.page;
  await page.goto(url);
  await tapOnHome(page.getByRole("button", { name: "Multiplayer" }));
  await page.locator("input.name").fill(name);
}

/** The seats' labels in the lobby. */
export function lobbySeats(phone: Phone): Promise<string[]> {
  return phone.page.locator(".seats .seat").allTextContents();
}

/** The games by `gameIndex`, as the game choice's logos name them. */
const ONLINE_GAMES = ["t42", "tn51", "moon"] as const;

/**
 * Two phones in one room of the game at `gameIndex` (0 Texas 42, 1 Tennessee 51, 2 Texas Moon),
 * started once Ben's seat shows on Ann's lobby. Each phone joins `opened` as soon as it exists.
 */
export async function startOnline(
  browser: Browser,
  url: string,
  size: Size,
  gameIndex: number,
  opened: Phone[],
): Promise<[Phone, Phone]> {
  const ann = await openPhone(browser, "Ann", size);
  const ben = await openPhone(browser, "Ben", size);
  opened.push(ann, ben);
  await enterMultiplayer(ann, url, "Ann");
  await tapOnHome(ann.page.getByRole("button", { name: "Create Game" }));
  await pickGame(ann.page, "Create", ONLINE_GAMES[gameIndex] ?? assert.fail(`no game at ${gameIndex}`));
  const bigCode = ann.page.locator(".bigCode");
  await waitUntil("the room's join code", WAIT_MS, async () =>
    /^[A-Z]{5}$/.test(((await bigCode.textContent()) ?? "").trim()),
  );
  const code = ((await bigCode.textContent()) ?? "").trim();
  await enterMultiplayer(ben, url, "Ben");
  await ben.page.locator("input.code").fill(code);
  await tapOnHome(ben.page.getByRole("button", { name: "Join" }));
  await waitUntil("Ben's seat in Ann's lobby", WAIT_MS, async () => (await lobbySeats(ann)).includes("Ben"));
  return [ann, ben];
}

/** Ann starts the game. */
export async function startGame(ann: Phone): Promise<void> {
  await fingerTap(ann.page, ann.page.getByRole("button", { name: "Start Game" }));
}

/** Steps both players in turn until `done` holds; fails if a phone has a page error or nobody moves for STALL_MS. */
export async function playUntil(players: readonly Player[], done: () => boolean): Promise<void> {
  let lastMove = Date.now();
  while (!done()) {
    for (const player of players) {
      if ((await player.step()) !== null) lastMove = Date.now();
      assert.deepEqual(player.phone.pageErrors, [], `${player.phone.name} had page errors`);
    }
    const state = players.map((p) => `${p.phone.name}: ${p.handsDone} hands, ${p.plays} plays, over ${p.gameOver}`);
    assert.ok(Date.now() - lastMove < STALL_MS, `stuck: nobody moved for ${STALL_MS / 1000}s (${state.join("; ")})`);
  }
}

/** An online game's test: its seed, the phones' size and the game it is played in (see startOnline). */
export interface OnlineSetup {
  readonly seed: Seed;
  readonly size: Size;
  readonly gameIndex: number;
}

/**
 * Registers a test file's online game: a server on the setup's seed, two phones in one room, and `play` given them in
 * the lobby. A failure leaves both phones' screenshots.
 */
export function testOnline(name: string, setup: OnlineSetup, play: (ann: Phone, ben: Phone) => Promise<void>): void {
  const rig = rigFor(setup.seed);
  test(name, async (t: TestContext) => {
    const phones: Phone[] = [];
    await shotsOnFailure(
      t.name,
      () => phones,
      async () => {
        const { browser, server } = rig();
        const [ann, ben] = await startOnline(browser, server.url, setup.size, setup.gameIndex, phones);
        await play(ann, ben);
      },
    );
  });
}
