// Watching a study game on the game's own table (the bot analysis page; John, 2026-12-10). In place of a room host it
// answers the client's create with a room whose seat 0 is "You", the bidder, and then sends what seat 0 would see:
// the deal, the bidding, the trump (or Moon's widow move) and every play, as updates. The game screen animates them
// as it does a real game; moves the client sends are ignored, as the game is already decided.

import type { ClientMessage, ServerMessage, SeatInfo } from "../../protocol/messages.ts";
import type { ReplaySpec } from "../../study/replay.ts";
import { feedOf, REPLAY_OPTIONS } from "../../study/replay.ts";
import type { Transport, TransportEvents } from "./transport.ts";

/** The room code a replay shows. */
export const REPLAY_CODE = "REPLAY";

export class ReplayTransport implements Transport {
  readonly #spec: ReplaySpec;
  #events: TransportEvents | null = null;
  #stopped = false;

  constructor(spec: ReplaySpec) {
    this.#spec = spec;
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
    let n = 0;
    for (const step of feedOf(this.#spec)) {
      sends.push({ t: "update", n, events: step.events as never, view: step.view });
      n += step.events.length;
    }
    for (const message of sends) if (!this.#stopped) this.#events?.message(message);
  }
}
