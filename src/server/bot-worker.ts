// A bot thread of the server (R-043; bot-threads.ts starts them): answers each seat's view it is sent with the bot's
// move, one at a time, off the thread that serves the rooms.

import { parentPort } from "node:worker_threads";
import type { BotAsk } from "../host/threads.ts";
import { answerAsk } from "../host/threads.ts";

const port = parentPort;
if (port === null) throw new Error("bot-worker.ts runs only as a worker thread");
port.on("message", (ask: BotAsk) => port.postMessage(answerAsk(ask)));
