// A phone in the end-to-end tests: a touch-screen browser page with the page's randomness fixed, its page errors
// recorded, the table read from the DOM, and taps made as a finger makes them. A test that fails leaves a screenshot of
// each phone in test-results/e2e (ignored by git); a test that passes writes no pictures.

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { next, seedRng } from "../../src/engine/rng.ts";
import type { Browser, ConsoleMessage, Locator, Page } from "playwright";

const SHOTS_DIR = fileURLToPath(new URL("../../test-results/e2e/", import.meta.url));
export const WAIT_MS = 15_000;
const POLL_MS = 100;
const STILL_MS = 300;
/** Bots move every second or so, so a table that moves on its own for this long is stuck in a loop. */
const STILL_WAIT_MS = 60_000;

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Phone {
  readonly name: string;
  readonly page: Page;
  /** Uncaught errors in the page: any one fails a test. */
  readonly pageErrors: string[];
  /** console.error lines, shown when a test fails. */
  readonly consoleErrors: string[];
}

/** A hand tile, or any tile on the table: its centre and size, whether its face shows and whether it is dimmed. */
export interface TileSpot {
  /** Its place among the table's tile elements: one per tile of the set, for the whole game. */
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly height: number;
  readonly dim: boolean;
  readonly face: boolean;
}

/** What the table shows, read from the DOM once every animation has ended. */
export interface Table {
  readonly head: string | null;
  readonly buttons: readonly { readonly text: string; readonly enabled: boolean }[];
  /** The card shows but waits on someone else. */
  readonly locked: boolean;
  /** Our own tag has the turn. */
  readonly myTurn: boolean;
  readonly tiles: readonly TileSpot[];
  readonly height: number;
}

/**
 * Replaces the page's randomness (crypto.getRandomValues and Math.random) with a fixed sfc32 stream before any page
 * script runs, so a single-player room deals the same hands every run. The stream is the engine's own sfc32 step,
 * sent to the page as its source (Node has already stripped its types).
 */
const FIXED_RANDOMNESS = `(() => {
  const next = ${next.toString()};
  let state = ${JSON.stringify(seedRng([0x42, 0x51, 0x3d, 1]))};
  const draw = () => {
    const [drawn, after] = next(state);
    state = after;
    return drawn;
  };
  crypto.getRandomValues = (array) => {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    for (let i = 0; i < bytes.length; i++) bytes[i] = draw() & 255;
    return array;
  };
  Math.random = () => draw() / 4294967296;
})();`;

/** A desktop browser window: no mobile viewport, its CSS pixels drawn at the display's scale (Windows runs 125%...). */
export interface Desktop {
  readonly scale: number;
}

/** A phone, or with `desktop` a desktop window of that size (still with a touch screen, so fingerTap works). */
export async function openPhone(browser: Browser, name: string, size: Size, desktop?: Desktop): Promise<Phone> {
  const context = await browser.newContext({
    viewport: size,
    isMobile: desktop === undefined,
    hasTouch: true,
    deviceScaleFactor: desktop?.scale ?? 1,
  });
  await context.addInitScript({ content: FIXED_RANDOMNESS });
  const page = await context.newPage();
  const phone: Phone = { name, page, pageErrors: [], consoleErrors: [] };
  page.on("pageerror", (error: Error) => phone.pageErrors.push(error.stack ?? error.message));
  page.on("console", (message: ConsoleMessage) => {
    if (message.type() === "error") phone.consoleErrors.push(message.text());
  });
  return phone;
}

/** Polls `ready` until it gives true (true), or for `ms` (false). */
export async function within(ms: number, ready: () => Promise<boolean>): Promise<boolean> {
  const end = Date.now() + ms;
  while (!(await ready())) {
    if (Date.now() > end) return false;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return true;
}

/** Polls `ready` until it gives true, or throws `what` after `ms`. */
export async function waitUntil(what: string, ms: number, ready: () => Promise<boolean>): Promise<void> {
  if (!(await within(ms, ready))) throw new Error(`timed out waiting for ${what}`);
}

/** Waits until no finite animation is running in the page. */
export async function settle(page: Page): Promise<void> {
  await waitUntil("the animations to end", WAIT_MS, () =>
    page.evaluate(() =>
      document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity),
    ),
  );
}

/** Runs in the page: the table as the Table type describes it. */
function tableInPage(): Table {
  const panel = document.querySelector(".panel");
  const panelOn = panel !== null && !panel.classList.contains("off") && getComputedStyle(panel).display !== "none";
  const buttons = panelOn ? [...panel.querySelectorAll("button")] : [];
  const tiles = [...document.querySelectorAll(".tiles .tile")].map((tile, index) => {
    const box = tile.getBoundingClientRect();
    const shown = [...tile.querySelectorAll<HTMLElement>(".front .layer")]
      .filter((layer) => layer.style.opacity !== "0")
      .pop();
    const markup = shown?.innerHTML ?? "";
    const spot = { index, x: box.x + box.width / 2, y: box.y + box.height / 2, height: box.height };
    // A face-down tile keeps the last face it showed on its front, hidden by the back (tile-layer.ts), so "down" counts.
    const face = markup.length > 0 && !tile.classList.contains("down");
    return { ...spot, dim: markup.includes('opacity="0.35"'), face };
  });
  return {
    head: panelOn ? (panel.querySelector(".head")?.textContent ?? "") : null,
    buttons: buttons.map((button) => ({
      text: button.textContent ?? "",
      enabled: !button.disabled && !button.classList.contains("off"),
    })),
    locked: panelOn && panel.classList.contains("locked"),
    myTurn: document.querySelector(".tag")?.classList.contains("turn") ?? false,
    tiles,
    height: innerHeight,
  };
}

/**
 * The table once it holds still: no animation running and the same reading twice, STILL_MS apart. Between two frames
 * of the event playback nothing animates, but the table is not yet the one the player can act on.
 */
export async function readTable(page: Page): Promise<Table> {
  let last = "";
  let table: Table | null = null;
  await waitUntil("the table to hold still", STILL_WAIT_MS, async () => {
    await settle(page);
    table = await page.evaluate(tableInPage);
    const reading = JSON.stringify(table);
    const same = reading === last;
    last = reading;
    if (!same) await new Promise((resolve) => setTimeout(resolve, STILL_MS));
    return same;
  });
  if (table === null) throw new Error("the table was never read");
  return table;
}

/** The hand: the largest face-up tiles, in the lower half of the screen. */
export function handTiles(table: Table): TileSpot[] {
  const tallest = Math.max(...table.tiles.map((tile) => tile.height));
  return table.tiles.filter((tile) => tile.face && tile.height > tallest * 0.9 && tile.y > table.height * 0.5);
}

/**
 * Taps the middle of what the locator finds, as a finger would. Not locator.tap(): when its hit check fails Playwright
 * scrolls the element into view, and that scrolls the game layer (overflow: hidden), which no finger can do. It waits
 * for the page's animations to end first, so a screen sliding in has its buttons where they stay.
 */
export async function fingerTap(page: Page, target: Locator): Promise<void> {
  await target.waitFor({ state: "visible", timeout: WAIT_MS });
  await settle(page);
  const box = await target.boundingBox();
  if (box === null) throw new Error("tapped an element with no box");
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

/**
 * Taps a control on the home screen or its sheets, once the loading screen that covers the page as it opens has gone.
 * Their body scrolls when it is taller than the screen (a phone held sideways), so the control is scrolled into view
 * first, as a person scrolls to it.
 */
export async function tapOnHome(target: Locator): Promise<void> {
  await target.page().locator(".splash").waitFor({ state: "detached", timeout: WAIT_MS });
  await target.scrollIntoViewIfNeeded();
  await fingerTap(target.page(), target);
}

/**
 * On the game choice New Game or Create Game opens: taps `game`'s logo (none: the one already chosen), then Start or
 * Create. A single-player Start shows the table's seats and bots first (R-098): Start Game there starts the game.
 */
export async function pickGame(page: Page, go: "Start" | "Create", game?: "t42" | "tn51" | "moon"): Promise<void> {
  await chooseGame(page, go, game);
  if (go === "Start") await tapOnHome(page.getByRole("button", { name: "Start Game", exact: true }));
}

async function chooseGame(page: Page, go: "Start" | "Create", game?: "t42" | "tn51" | "moon"): Promise<void> {
  if (game !== undefined) {
    const logo = page.locator(`.gamePick .pickLogo[data-game="${game}"]`);
    await tapOnHome(logo);
    await waitUntil(`${game}'s logo chosen (a logo off the screen can't be tapped)`, WAIT_MS, async () => {
      return (await logo.getAttribute("aria-pressed")) === "true";
    });
  }
  await tapOnHome(page.locator(".home .view:not(.off)").getByRole("button", { name: go, exact: true }));
}

/** Taps the choice card's first button whose text has `text`. */
export async function tapCard(page: Page, text: string): Promise<void> {
  await fingerTap(page, page.locator(".panel button", { hasText: text }).first());
}

/** A finger's swipe up from (x, y): pointer down, a few moves up, pointer up. */
export async function swipeUp(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 70, { steps: 6 });
  await page.mouse.up();
}

/** Runs `body`; if it throws, screenshots each phone into test-results/e2e as `<test>-<phone>.png` first. */
export async function shotsOnFailure(
  test: string,
  phones: () => readonly Phone[],
  body: () => Promise<void>,
): Promise<void> {
  try {
    await body();
  } catch (error) {
    mkdirSync(SHOTS_DIR, { recursive: true });
    for (const phone of phones()) {
      const path = join(SHOTS_DIR, `${test}-${phone.name}.png`.replace(/[^\w.-]+/g, "_"));
      await phone.page.screenshot({ path }).catch(() => undefined);
      if (phone.consoleErrors.length > 0)
        console.error(`${phone.name} console errors:\n${phone.consoleErrors.join("\n")}`);
    }
    throw error;
  }
}
