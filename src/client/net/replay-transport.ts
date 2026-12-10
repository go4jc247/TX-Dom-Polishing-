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

/** The replay's speeds (John): each scales the waits between moves. */
export const REPLAY_SPEEDS: readonly (readonly [string, number])[] = [
  ["Slow", 2],
  ["Normal", 1],
  ["Fast", 0.5],
];

/** A study game on the table, watched or played yourself: its speed shows on the button beside the sound button. */
export interface PacedTransport extends Transport {
  readonly speedName: string;
  cycleSpeed(): void;
  /** What Next Hand does at a hand's end, as its label ("New Shuffle"), or null where it does nothing (watching). */
  readonly nextLabel: string | null;
  /** The same deal again, once the hand is over (playing it yourself); nothing when watching. */
  replayDeal(): void;
}

/** The room code a replay shows. */
export const REPLAY_CODE = "REPLAY";

export class ReplayTransport implements PacedTransport {
  readonly #spec: ReplaySpec;
  readonly #later: Later;
  #events: TransportEvents | null = null;
  #stopped = false;
  #cancel: () => void = () => undefined;
  #speed = 1;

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

  readonly nextLabel = null;

  replayDeal(): void {}

  /** The speed's name, for the button beside the sound button. */
  get speedName(): string {
    return REPLAY_SPEEDS[this.#speed]?.[0] ?? "Normal";
  }

  /** The next speed, from the next wait on. */
  cycleSpeed(): void {
    this.#speed = (this.#speed + 1) % REPLAY_SPEEDS.length;
  }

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
    const wait = (trick ? PACING.afterTrickMs : PACING.botMs) * (REPLAY_SPEEDS[this.#speed]?.[1] ?? 1);
    this.#cancel = this.#later(wait, () => this.#send(feed, at + 1, n + step.events.length));
  }
}
