// R-043: in single player the bots think on the page's Web Worker, so their longest thinks (the opening leads, R-059)
// never hold up the page: no long task on the page's own thread through the first tricks, and the Hint comes from the
// worker too. Texas 42 single player on one phone.

import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { test } from "node:test";
import type { Page } from "playwright";
import type { Phone } from "./phone.ts";
import { fingerTap, handTiles, shotsOnFailure, waitUntil, WAIT_MS } from "./phone.ts";
import { rigFor } from "./rig.ts";
import { playUntil, soloGame, untilFullTurn } from "./solo.ts";

const rig = rigFor([42, 0, 0, 3]);

/**
 * The longest a task may hold the page's thread. Measured on a desktop (2026-12-03): with the worker no task passed
 * 50 ms; with the bots thinking on the page's thread, three did (158, 98 and 94 ms), and far longer on a phone.
 */
const LONGEST_TASK_MS = 80;

interface Watched {
  __longTasks?: number[];
}

/** Starts noting every long task on the page's thread. */
async function watchLongTasks(page: Page): Promise<void> {
  await page.evaluate(() => {
    const watched = window as Watched;
    watched.__longTasks = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) watched.__longTasks?.push(Math.round(entry.duration));
    }).observe({ type: "longtask" });
  });
}

async function longTasks(page: Page): Promise<number[]> {
  return page.evaluate(() => (window as Watched).__longTasks ?? []);
}

async function checkWorker(phones: Phone[]): Promise<void> {
  const player = await soloGame(rig(), phones, watchLongTasks);
  const page = player.phone.page;
  assert.equal(page.workers().length, 1, "the page started its bot worker");

  await untilFullTurn(player);
  await fingerTap(page, page.locator(".menuBtn:not(.soundBtn)"));
  await fingerTap(page, page.getByRole("button", { name: "Hint" }));
  await waitUntil("the hint's mark", WAIT_MS, async () => (await page.locator(".tile.hint").count()) === 1);

  await playUntil(player, "the third trick of a hand", async (table) => handTiles(table).length <= 4);
  const tasks = await longTasks(page);
  const longest = Math.max(0, ...tasks);
  assert.ok(longest < LONGEST_TASK_MS, `a task held the page for ${longest} ms (long tasks: ${tasks.join(", ")})`);
  assert.deepEqual(player.phone.pageErrors, [], "page errors");
  await page.context().close();
}

test("Texas 42 single player: bots and the Hint think on the page's worker, never holding up the page (R-043)", async (t: TestContext) => {
  const phones: Phone[] = [];
  await shotsOnFailure(
    t.name,
    () => phones,
    () => checkWorker(phones),
  );
});
