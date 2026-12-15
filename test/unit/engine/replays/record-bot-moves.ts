// Records the bot moves in t42-bot-moves.json: `node test/unit/engine/replays/record-bot-moves.ts`. Recorded from the
// bots as they were after the engine was generalised, which played every one of 23,106 views of seeded games exactly as
// the bots before it did, and recorded again when R-042 had the bots play Texas 42's trump hands by search and bid by
// expected marks, and when R-059 gave the first two tricks of a hand a larger search budget. Record again only when a
// change to the bots is meant to change their moves. Recorded again when R-068 let a player lay down out of turn or
// part way through a trick, which the bots do as soon as they may, and when John's 84 play and bidding came in
// (off-guard.ts, sweep-odds.ts, sweep-tables.ts, 2026-12-05 to 07), and when the partner double signal (R-087) and
// John's run-out (R-088) came to Texas 42's ties (2026-12-14), and when a defender's throw-off began with its deadest
// tile (John, 2026-12-15).

import { writeFileSync } from "node:fs";
import type { RecordedBotGame } from "./bot-moves.ts";
import { BOT_GAMES, BOT_MOVES_FILE, playBotGame } from "./bot-moves.ts";

const games: RecordedBotGame[] = [];
for (let g = 0; g < BOT_GAMES; g++) games.push(playBotGame(g).recorded);
// One game a line, with the project's CRLF line ends.
writeFileSync(BOT_MOVES_FILE, `[\r\n${games.map((game) => JSON.stringify(game)).join(",\r\n")}\r\n]\r\n`);
