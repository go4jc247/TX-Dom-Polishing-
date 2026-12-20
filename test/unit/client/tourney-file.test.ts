// The bot tournament's full record as a file (John, 2026-12-20): a guide that explains every character, a real hand
// decoded step by step, then every kept mini game with who played and the version; zipped so any phone opens it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import type { Result } from "../../../src/engine/ai/tournament.ts";
import { playMiniGame } from "../../../src/engine/ai/tournament.ts";
import type { KeptGame } from "../../../src/client/ui/tourney-file.ts";
import { explainHand, keptGame, tourneyFileName, tourneyFileText } from "../../../src/client/ui/tourney-file.ts";
import { crc32, zipText } from "../../../src/client/net/zip.ts";

function played(game: "tn51" | "moon", i: number, who: number[]): Result {
  const g = playMiniGame({ game, i, who });
  for (;;) {
    const step = g.next();
    if (step.done === true) return step.value;
  }
}

test("the file holds the guide, a hand decoded step by step, and every kept game with its players and version", () => {
  const r = played("tn51", 7000, [0, 20]);
  const kept = keptGame(r, "15.134");
  assert.deepEqual(kept.who, ["Pip", "Walt"]);
  const empty: readonly KeptGame[] = [];
  const text = tourneyFileText({ t42: empty, tn51: [kept], moon: empty }, "15.134", Date.UTC(2026, 11, 20));
  for (const part of ["THE DEAL", "BIDS", "CONTRACT", "PLAYS", "RESULT", "STEP BY STEP", "Trick 1:", "wins the trick"])
    assert.ok(text.includes(part), part);
  assert.ok(text.includes(`#7000 A=Pip B=Walt v15.134\n${kept.lines.join("\n")}`));
  assert.match(text, /0=0-0[\s\S]*w=7-4 {2}x=7-5 {2}y=7-6 {2}z=7-7/);
  assert.equal(tourneyFileName(Date.UTC(2026, 11, 20), "zip"), "tx-dom-tournament-2026-12-20.zip");
});

test("a Texas Moon hand is decoded with its widow, and a line that doesn't read says so", () => {
  const r = played("moon", 7000, [0, 5, 12]);
  const text = explainHand("moon", r.record[0] ?? "", ["Pip", "Rusty", "Hank Jr."]);
  assert.match(text, /the widow is \d-\d/);
  assert.match(text, /Result: [MS]/);
  assert.equal(explainHand("moon", "nonsense", []), "(this line doesn't read)");
});

test("the zip holds the text, deflated, with the checksum a zip reader checks", async () => {
  const text = "hello dominoes\n".repeat(200);
  const zip = await zipText("games.txt", text);
  const view = new DataView(zip.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint16(8, true), 8, "deflated");
  const size = view.getUint32(18, true);
  const nameLength = view.getUint16(26, true);
  assert.equal(new TextDecoder().decode(zip.slice(30, 30 + nameLength)), "games.txt");
  const body = zip.slice(30 + nameLength, 30 + nameLength + size);
  const back = inflateRawSync(body).toString("utf8");
  assert.equal(back, text);
  assert.equal(view.getUint32(14, true), crc32(new TextEncoder().encode(text)));
  assert.equal(view.getUint32(zip.length - 22, true), 0x06054b50, "the end record");
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});
