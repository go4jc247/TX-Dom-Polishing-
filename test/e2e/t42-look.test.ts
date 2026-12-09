// R-048: the trump choice card, the TRUMP marker and the LEAD box show a suit in the domino style the player picked,
// as the tiles are, and follow a style changed in Game Settings mid-game. Texas 42 single player on one phone: every
// game draws these with the same code, so one game checks them all.

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { test } from "node:test";
import type { Page } from "playwright";
import type { Phone } from "./phone.ts";
import { fingerTap, shotsOnFailure, waitUntil, WAIT_MS } from "./phone.ts";
import { rigFor } from "./rig.ts";
import { playUntil, soloGame } from "./solo.ts";

const rig = rigFor([42, 0, 0, 1]);

/** The bid slider's step the player bids at: eleven above the lowest bid it offers, or its top. */
const HIGH_BID_STEP = 11;

/** Midnight's face (dominoes.ts FACES.black) and Vintage's (FACES.cream), as the browser gives a fill. */
const MIDNIGHT = "rgb(11, 11, 12)";
const VINTAGE = "rgb(253, 230, 167)";

const MIDNIGHT_LOOK = JSON.stringify({
  preset: "midnight",
  pattern: "random",
  custom: {
    face: "ivory",
    mode: "each",
    one: "#141416",
    each: Array.from({ length: 8 }, () => "#141416"),
  },
});

/** The face fill of the first suit picture under `selector`, or null when none is drawn. */
async function suitFace(page: Page, selector: string): Promise<string | null> {
  return page.evaluate((under: string) => {
    const rect = document.querySelector(`${under} svg rect`);
    return rect === null ? null : getComputedStyle(rect).fill;
  }, selector);
}

/** A hand tile's face fill, as every tile in the hand has it. */
async function tileFace(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const rect = document.querySelector(".tiles .tile .front svg.domino rect");
    return rect === null ? null : getComputedStyle(rect).fill;
  });
}

/** Picks a style in Game Settings' domino picker during play, then closes the settings. */
async function pickStyle(page: Page, name: string): Promise<void> {
  await fingerTap(page, page.locator(".menuBtn:not(.soundBtn)"));
  await fingerTap(page, page.getByRole("button", { name: "Game Settings" }));
  await fingerTap(page, page.getByRole("button", { name: "Dominoes" }));
  await fingerTap(page, page.locator(".pkCard", { hasText: name }));
  await fingerTap(page, page.getByRole("button", { name: "Use these" }));
  await page.keyboard.press("Escape");
}

async function checkLook(phones: Phone[]): Promise<void> {
  // A high bid wins the auction, so the trump choice comes however the bots' bidding goes.
  const player = await soloGame(
    rig(),
    phones,
    async (page) => {
      await page.evaluate((look: string) => localStorage.setItem("tx42.dominoes", look), MIDNIGHT_LOOK);
      await page.reload();
    },
    { bidStep: HIGH_BID_STEP },
  );
  const page = player.phone.page;

  await playUntil(player, "the trump choice card", async (table) => table.head === "Choose trump");
  assert.equal(await suitFace(page, ".panel .btn.pip"), MIDNIGHT, "the trump choice card's suits");

  await playUntil(
    player,
    "a turn with trump and a lead shown",
    async (table) => table.head === null && table.myTurn && (await suitFace(page, ".lead .mark")) !== null,
  );
  assert.equal(await suitFace(page, ".trump .mark"), MIDNIGHT, "the TRUMP marker");
  assert.equal(await suitFace(page, ".lead .mark"), MIDNIGHT, "the LEAD box");

  await pickStyle(page, "Vintage");
  await waitUntil("the hand to take Vintage", WAIT_MS, async () => (await tileFace(page)) === VINTAGE);
  assert.equal(await suitFace(page, ".trump .mark"), VINTAGE, "the TRUMP marker after a change mid-game");
  assert.equal(await suitFace(page, ".lead .mark"), VINTAGE, "the LEAD box after a change mid-game");
  await page.context().close();
}

test("Texas 42: the trump choice, TRUMP marker and LEAD box are drawn in the picked domino style (R-048)", async (t: TestContext) => {
  const phones: Phone[] = [];
  await shotsOnFailure(
    t.name,
    () => phones,
    () => checkLook(phones),
  );
});
