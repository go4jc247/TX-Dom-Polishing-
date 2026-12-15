// The bot tournament's thread (R-099), bundled on its own and started from the page (tourney-thread.ts): it hands each
// message to the host's tournament player (host/tourney.ts) and sends back what that answers.
//
// TypeScript's worker types can't be loaded beside the page's (both define `self`), so the few parts used are typed
// here.

import type { TourneyAsk, TourneyReply } from "../../host/tourney.ts";
import { TourneyPlayer } from "../../host/tourney.ts";

interface WorkerScope {
  onmessage: ((event: { readonly data: TourneyAsk }) => void) | null;
  postMessage(message: TourneyReply): void;
}

const scope = self as unknown as WorkerScope;
const player = new TourneyPlayer((reply) => scope.postMessage(reply), {
  now: () => Date.now(),
  rest: (ms) => new Promise((done) => setTimeout(done, ms)),
});
scope.onmessage = (event) => player.hear(event.data);
