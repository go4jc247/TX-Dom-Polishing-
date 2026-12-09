// R-067: Game Settings copies a single-player game's log, or downloads it as a JSON file: the record that replays it,
// its game, rules, players' names and the match (first seed and every move so far), with no seat tokens. Texas 42
// single player on one phone, a few moves in.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { TestContext } from "node:test";
import { test } from "node:test";
import type { Phone } from "./phone.ts";
import { fingerTap, shotsOnFailure, waitUntil, WAIT_MS } from "./phone.ts";
import { rigFor } from "./rig.ts";
import { soloGame, untilFullTurn } from "./solo.ts";

const rig = rigFor([67, 0, 0, 1]);

interface Log {
  readonly version: string;
  readonly game: string;
  readonly players: readonly (string | null)[];
  readonly match: { readonly seed: readonly number[]; readonly moves: readonly unknown[] };
}

async function checkLog(phones: Phone[]): Promise<void> {
  const player = await soloGame(rig(), phones);
  const page = player.phone.page;
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await untilFullTurn(player);

  await fingerTap(page, page.locator(".menuBtn:not(.soundBtn)"));
  await fingerTap(page, page.getByRole("button", { name: "Game Settings" }));
  await fingerTap(page, page.getByRole("button", { name: "Copy", exact: true }));
  await waitUntil("the button to say Copied", WAIT_MS, async () => {
    return (await page.getByRole("button", { name: "Copied" }).count()) === 1;
  });
  const text = await page.evaluate(() => navigator.clipboard.readText());
  const downloading = page.waitForEvent("download");
  await fingerTap(page, page.getByRole("button", { name: "Download JSON" }));
  const download = await downloading;
  assert.match(download.suggestedFilename(), /\.json$/);
  const saved = await download.path();
  // Parsed, since a Windows clipboard turns the copy's line breaks into CRLF.
  const file = JSON.parse(await readFile(saved, "utf8")) as unknown;
  assert.deepEqual(file, JSON.parse(text), "the download is the same log as the copy");
  const stored = await page.evaluate(() => localStorage.getItem("tx42.solo.room") ?? "");
  const log = JSON.parse(text) as Log;
  assert.equal(log.game, "t42");
  assert.equal(log.match.seed.length, 4, "the first seed");
  assert.ok(log.match.moves.length > 0, "the moves so far (the auction at least)");
  assert.deepEqual(log.players.length, 4);
  const tokens = [...stored.matchAll(/"token":"([0-9a-f]{32})"/g)].map((m) => m[1] ?? "");
  assert.ok(tokens.length > 0, "the stored room has seat tokens");
  for (const token of tokens) assert.equal(text.includes(token), false, "no seat token in the log");
  await page.context().close();
}

test("Game Settings copies or downloads a single-player game's log, with no seat tokens (R-067)", async (t: TestContext) => {
  const phones: Phone[] = [];
  await shotsOnFailure(
    t.name,
    () => phones,
    () => checkLog(phones),
  );
});
