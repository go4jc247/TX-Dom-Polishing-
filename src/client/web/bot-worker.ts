// The page's bot thread (R-043), bundled on its own and started from the page (bot-thread.ts): answers each seat's view
// it is sent with the bot's move, so a long think never freezes the screen.
//
// TypeScript's worker types can't be loaded beside the page's (both define `self`), so the few parts used are typed
// here.

import type { BotAsk } from "../../host/threads.ts";
import { answerAsk } from "../../host/threads.ts";

interface WorkerScope {
  onmessage: ((event: { readonly data: BotAsk }) => void) | null;
  postMessage(message: unknown): void;
}

const scope = self as unknown as WorkerScope;
scope.onmessage = (event) => scope.postMessage(answerAsk(event.data));
