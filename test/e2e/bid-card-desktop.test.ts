// The Texas 42 bid card in desktop browser windows: everything above its buttons fits its box, so no scroll bar shows
// that scrolls a few pixels (R-047). Firefox draws the slider's thumb content-box, so its 4px border made it 38px, not
// the 30 the slider leaves room for, and it stuck out under the card's body. Chromium draws it border-box; the test
// gives the thumb a content-box default under the page's own styles (a cascade layer loses to them), as Firefox does.

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { test } from "node:test";
import type { Browser } from "playwright";
import type { Desktop, Phone, Size } from "./phone.ts";
import { openPhone, readTable, shotsOnFailure, tapOnHome, waitUntil, WAIT_MS } from "./phone.ts";
import { rigFor } from "./rig.ts";

const rig = rigFor([42, 0, 0, 1]);

/** Maximised windows on 1080p, 1440p and 4K screens at Windows' usual scales; the 4K one at 200% is Josh's (R-047). */
const WINDOWS: readonly (Size & Desktop)[] = [
  { width: 1920, height: 970, scale: 2 },
  { width: 1536, height: 730, scale: 1.25 },
  { width: 1280, height: 600, scale: 1.5 },
  { width: 2560, height: 1300, scale: 1 },
  { width: 1366, height: 660, scale: 1 },
];

/** Firefox's default for the thumb's box, beneath the page's own styles. */
const CONTENT_BOX_THUMB = "@layer browser { .slider::-webkit-slider-thumb { box-sizing: content-box; } }";

interface BodyFit {
  readonly scrollHeight: number;
  readonly clientHeight: number;
  readonly scrollWidth: number;
  readonly clientWidth: number;
}

async function bidCardBody(browser: Browser, window: Size & Desktop, phones: Phone[]): Promise<BodyFit> {
  const size = { width: window.width, height: window.height };
  const phone = await openPhone(browser, `${window.width}x${window.height}@${window.scale}`, size, window);
  phones.push(phone);
  const page = phone.page;
  await page.goto(rig().server.url);
  await page.addStyleTag({ content: CONTENT_BOX_THUMB });
  await tapOnHome(page.getByRole("button", { name: "New Game" }));
  await tapOnHome(page.locator(".sheet button", { hasText: "Start" }));
  // The bots bid until it is our turn; nothing else asks us anything before that.
  await waitUntil("our bid card", WAIT_MS, async () => (await readTable(page)).head === "Your bid");
  assert.deepEqual(phone.pageErrors, [], "page errors");
  return page.evaluate((): BodyFit => {
    const body = document.querySelector(".panel .body");
    if (body === null) throw new Error("the bid card has no body");
    const { scrollHeight, clientHeight, scrollWidth, clientWidth } = body;
    return { scrollHeight, clientHeight, scrollWidth, clientWidth };
  });
}

for (const window of WINDOWS) {
  const name = `${window.width}x${window.height} at ${window.scale * 100}%`;
  test(`Texas 42 bid card in a ${name} desktop window: its body fits, so it shows no scroll bar`, async (t: TestContext) => {
    const phones: Phone[] = [];
    await shotsOnFailure(
      t.name,
      () => phones,
      async () => {
        const fit = await bidCardBody(rig().browser, window, phones);
        assert.ok(fit.scrollHeight <= fit.clientHeight, `the body's content fits its height: ${JSON.stringify(fit)}`);
        assert.ok(fit.scrollWidth <= fit.clientWidth, `the body's content fits its width: ${JSON.stringify(fit)}`);
        await phones[0]?.page.context().close();
      },
    );
  });
}
