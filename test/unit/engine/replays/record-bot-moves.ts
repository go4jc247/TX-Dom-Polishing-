// Records the bot moves in t42-bot-moves.json: `node test/unit/engine/replays/record-bot-moves.ts`. Recorded from the
// bots as they were after the engine was generalised, which played every one of 23,106 views of seeded games exactly as
// the bots before it did, and recorded again when R-042 had the bots play Texas 42's trump hands by search and bid by
// expected marks, and again when defenders of a bid of every trick began guarding the bidder's off (off-guard.ts,
// John 2026-12-05), and again when a hand with one off had its chance of every trick played out (sweep-odds.ts), and again when that play-out kept the opponents' high trumps and judged 30 too, and again when the bidder of every trick began leading John's way, and when his partner stopped weighing count, and when a single covered off was judged by the measured charts. Record again only when a change to the bots is meant to change their moves.

import { writeFileSync } from "node:fs";
import type { RecordedBotGame } from "./bot-moves.ts";
import { BOT_GAMES, BOT_MOVES_FILE, playBotGame } from "./bot-moves.ts";

const games: RecordedBotGame[] = [];
for (let g = 0; g < BOT_GAMES; g++) games.push(playBotGame(g).recorded);
// One game a line, with the project's CRLF line ends.
writeFileSync(BOT_MOVES_FILE, `[\r\n${games.map((game) => JSON.stringify(game)).join(",\r\n")}\r\n]\r\n`);
