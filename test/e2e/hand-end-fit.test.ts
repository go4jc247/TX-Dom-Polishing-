// R-051: the hand-end card shows whole in every game, nothing cut off at its sides. Tennessee 51's six seats leave only
// a narrow strip between the side hands, so there the card goes over them, readable, instead of being squeezed. A
// single-player Tennessee 51 game, played by the engine's own bots to its first hand's end, is stored as the page keeps
// its game and resumed on a few phone sizes.

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { test } from "node:test";
import { DEFAULT_OPTIONS } from "../../src/engine/t42/options.ts";
import { startMatch } from "../../src/host/match.ts";
import type { Phone } from "./phone.ts";
import { WAIT_MS, openPhone, shotsOnFailure, tapOnHome, waitUntil } from "./phone.ts";
import { rigFor } from "./rig.ts";
import type { StoredSolo } from "./stored.ts";
import { botsPlay, openStored } from "./stored.ts";

const rig = rigFor([51, 0, 0, 1]);

const PHONES: readonly (readonly [number, number])[] = [
  [430, 932],
  [390, 844],
  [375, 667],
];

/** The Tennessee 51 match played by bots to the end of its first hand. */
function firstHandOver(): StoredSolo {
  const start = startMatch({
    game: "tn51",
    options: DEFAULT_OPTIONS,
    seed: [5, 1, 5, 1],
    firstEvent: 0,
  }).match;
  const match = botsPlay(start, (game) => game.phase === "handOver");
  return {
    code: "HNDFT",
    game: "tn51",
    options: DEFAULT_OPTIONS,
    token: "e2e1".repeat(8),
    match,
  };
}

/** What the page shows of the hand-end card: whether anything is cut off at its sides, and where it is. */
async function cardFit(phone: Phone) {
  return phone.page.evaluate(() => {
    const card = document.querySelector<HTMLElement>(".panel:not(.off)");
    const body = card?.querySelector<HTMLElement>(":scope > .body");
    const pill = card?.querySelector<HTMLElement>(".result");
    if (!card || !body || !pill) return null;
    const box = card.getBoundingClientRect();
    const whole = body.scrollWidth <= body.clientWidth && pill.scrollWidth <= pill.clientWidth + 1;
    return { whole, left: box.left, right: box.right, width: box.width };
  });
}

/** The hand-end card on a phone of this size: whole, inside the screen, and not squeezed. */
async function checkCard(phones: Phone[], solo: StoredSolo, width: number, height: number): Promise<void> {
  const phone = await openPhone(rig().browser, `${width}x${height}`, {
    width,
    height,
  });
  phones.push(phone);
  await openStored(phone.page, rig().server.url, solo);
  await tapOnHome(phone.page.getByRole("button", { name: "Resume" }));
  const result = phone.page.locator(".panel:not(.off) .result");
  await waitUntil("the hand-end card", WAIT_MS, async () => (await result.count()) === 1);
  const fit = await cardFit(phone);
  if (fit === null) throw new Error("no hand-end card");
  const label = `${width}x${height}`;
  assert.ok(fit.whole, `${label}: nothing cut off (${JSON.stringify(fit)})`);
  assert.ok(fit.left >= 0 && fit.right <= width, `${label}: inside the screen`);
  assert.ok(fit.width >= 220, `${label}: a readable width, not squeezed (${fit.width}px)`);
  await phone.page.context().close();
}

test("Tennessee 51's hand-end card shows whole, at a readable size, on phones of several sizes (R-051)", async (t: TestContext) => {
  const phones: Phone[] = [];
  const solo = firstHandOver();
  await shotsOnFailure(
    t.name,
    () => phones,
    async () => {
      for (const [width, height] of PHONES) await checkCard(phones, solo, width, height);
    },
  );
});
