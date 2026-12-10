// Watching a study game on the game's own table (the bot analysis page; John, 2026-12-10). In place of a room host it
// answers the client's create with a room whose seat 0 is "You", the bidder, and then sends what seat 0 would see:
// the deal, the bidding, the trump (or Moon's widow move) and every play, as updates, paced as single player's bots
// are (a pause before each move, a longer one after a trick). The game screen animates them as it does a real game;
// moves the client sends are ignored, as the game is already decided.

import type { ClientMessage, ServerMessage, SeatInfo } from "../../protocol/messages.ts";
import type { FeedStep, ReplaySpec } from "../../study/replay.ts";
import { feedOf, REPLAY_OPTIONS } from "../../study/replay.ts";
import { PACING } from "../../host/pacing.ts";
import type { Later, Transport, TransportEvents } from "./transport.ts";
import { timerLater } from "./transport.ts";

/** The room code a replay shows. */
export const REPLAY_CODE = "REPLAY";

export class ReplayTransport implements Transport {
  readonly #spec: ReplaySpec;
  readonly #later: Later;
  #events: TransportEvents | null = null;
  #stopped = false;
  #cancel: () => void = () => undefined;

  constructor(spec: ReplaySpec, later: Later = timerLater) {
    this.#spec = spec;
    this.#later = later;
  }

  start(events: TransportEvents): void {
    this.#events = events;
    queueMicrotask(() => {
      if (!this.#stopped) events.open();
    });
  }

  send(message: ClientMessage): void {
    if (message.t === "create" || message.t === "resume") queueMicrotask(() => this.#play());
  }

  reconnect(): void {}

  stop(): void {
    this.#stopped = true;
    this.#cancel();
  }

  /** The room, then every update of the game in turn: the client's playback animates them at the game's pace. */
  #play(): void {
    const game = this.#spec.game;
    const seats = game === "moon" ? 3 : 6;
    const you: SeatInfo = { kind: "human", name: "You", connected: true, covered: false };
    const room = {
      code: REPLAY_CODE,
      game,
      phase: "playing" as const,
      leader: 0 as const,
      options: REPLAY_OPTIONS,
      seats: Array.from({ length: seats }, (_, s): SeatInfo => (s === 0 ? you : { kind: "bot" })),
    };
    const sends: ServerMessage[] = [
      { t: "joined", code: REPLAY_CODE, token: "replay", seat: 0 },
      { t: "room", room: room as never },
    ];
    for (const message of sends) this.#events?.message(message);
    this.#send(feedOf(this.#spec), 0, 0);
  }

  /** Sends the feed's next step, then waits as a bot would before the one after it. */
  #send(feed: readonly FeedStep[], at: number, n: number): void {
    const step = feed[at];
    if (this.#stopped || step === undefined) return;
    this.#events?.message({ t: "update", n, events: step.events as never, view: step.view });
    const trick = step.events.some((e) => e.type === "trickWon");
    const wait = trick ? PACING.afterTrickMs : PACING.botMs;
    this.#cancel = this.#later(wait, () => this.#send(feed, at + 1, n + step.events.length));
  }
}
